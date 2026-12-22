import { cached, defineWook, key, useEventId } from '@wooksjs/event-core'
import type { EventContext } from '@wooksjs/event-core'
import { Buffer } from 'buffer'
import type { IncomingMessage } from 'http'
import { Readable } from 'stream'

import {
  compressors,
  encodingSupportsStream,
  uncompressBody,
  uncompressBodyStream,
} from '../compressor'
import { HttpError } from '../errors'
import { getHttpAppConfig } from '../http-config'
import { httpKind } from '../http-kind'
import type { HttpResponse } from '../response/http-response'
import { normalizeAddress, resolveForwarded } from '../utils/proxy'
import type { TForwardedInfo, TForwardedIssue, TTrustProxyFn } from '../utils/proxy'

const xForwardedFor = 'x-forwarded-for'

/** Default safety limits for request body reading (size, ratio, timeout). */
export const DEFAULT_LIMITS = {
  maxCompressed: 1 * 1024 * 1024, // 1 MB
  maxInflated: 10 * 1024 * 1024, // 10 MB
  maxRatio: 100, // 100× expansion
  readTimeoutMs: 10_000, // 10 s
} as const

/** More stacked `Content-Encoding`s than this are refused: each one costs a decompressor. */
const MAX_ENCODINGS = 2

/** How long the rest of a refused body is awaited, after the answer, before the socket is closed. */
const REFUSED_BODY_LINGER_MS = 5000

const NO_ENCODINGS: readonly string[] = Object.freeze([])

const contentEncodingsSlot = cached((ctx: EventContext): readonly string[] => {
  const contentEncoding = ctx.get(httpKind.keys.req).headers['content-encoding']
  if (!contentEncoding) {
    return NO_ENCODINGS
  }
  return contentEncoding
    .split(',')
    .map((p) => p.trim())
    .filter((p) => !!p)
})

const isCompressedSlot = cached((ctx: EventContext) => {
  for (const p of ctx.get(contentEncodingsSlot)) {
    if (p === 'deflate' || p === 'gzip' || p === 'br') {
      return true
    }
  }
  return false
})

/**
 * Reads the whole request body with plain stream events (one listener set, one timer).
 * More than `limit` bytes is a 413. A stall longer than `timeoutMs`, a premature close or
 * a stream error becomes 408. The request is destroyed once read; on a failure it is left to
 * the caller (see {@link refuseBody}).
 */
function readRawBody(req: IncomingMessage, limit: number, timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let bytes = 0
    if (req.readableEnded) {
      req.destroy()
      resolve(Buffer.alloc(0))
      return
    }
    if (req.destroyed) {
      reject(new HttpError(408, 'Request body timeout'))
      return
    }
    let done = false
    const timer = timeoutMs === 0 ? null : setTimeout(() => onAbort(), timeoutMs)
    const finish = (error?: HttpError) => {
      if (done) {
        return
      }
      done = true
      if (timer) {
        clearTimeout(timer)
      }
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onAbort)
      req.off('close', onAbort)
      if (error) {
        reject(error)
      } else {
        req.destroy()
        resolve(chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, bytes))
      }
    }
    const onData = (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > limit) {
        finish(new HttpError(413, 'Payload Too Large'))
        return
      }
      timer?.refresh()
      chunks.push(chunk)
    }
    const onEnd = () => finish()
    const onAbort = () => finish(new HttpError(408, 'Request body timeout'))
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onAbort)
    req.on('close', onAbort)
    req.resume()
  })
}

function ignoreChunk(): void {}

/** Reads what still arrives of the body and drops it, whoever was reading it before. */
function discardRest(req: IncomingMessage): void {
  // an abandoned async iterator would keep the stream from flowing
  req.removeAllListeners('readable')
  req.on('data', ignoreChunk)
  req.resume()
}

/**
 * @internal For a request that may be answered before its body was read to the end: once the
 * response is over the rest is discarded, so the answer reaches a client that is busy sending and
 * the connection stays usable. A client that has not finished shortly after is disconnected, and
 * so is one that asked for `Connection: close`, once it has finished.
 */
export function discardBodyAfterResponse(req: IncomingMessage, response: HttpResponse): void {
  if (req.readableEnded || req.destroyed) {
    return
  }
  let closeWhenDone = false
  if (!req.complete) {
    // closing right after the answer resets a client still sending, before it reads the answer:
    // the connection is kept for now and closed here, when the request has ended
    const res = response.getRawRes(true)
    closeWhenDone = !res.shouldKeepAlive
    res.shouldKeepAlive = true
  }
  response.onClose(() => {
    const timer = setTimeout(() => req.destroy(), REFUSED_BODY_LINGER_MS).unref()
    const { socket } = req
    const done = () => {
      clearTimeout(timer)
      req.off('close', done)
      socket.off('close', done)
      if (closeWhenDone && !socket.destroyed) {
        socket.end(() => socket.destroy())
      }
    }
    if (req.destroyed) {
      done()
      return
    }
    req.once('close', done)
    // an answered request is not closed along with its socket
    socket.once('close', done)
    discardRest(req)
  })
}

/** The rest of a body `rawBody()` refused is not wanted: discarded from now on. */
function refuseBody(ctx: EventContext, req: IncomingMessage): void {
  const response = ctx.get(httpKind.keys.response)
  if (!response) {
    req.destroy()
    return
  }
  discardBodyAfterResponse(req, response)
  if (!req.destroyed) {
    discardRest(req)
  }
}

/** @internal The body as sent, already in memory (an in-process `fetch()`): read instead of `req`. */
export const receivedBodyKey = key<Buffer>('http.receivedBody')

/** @internal Exported for test pre-seeding — use {@link seedRawBody} instead. */
export const rawBodySlot = cached(async (ctx: EventContext): Promise<Buffer> => {
  const req = ctx.get(httpKind.keys.req)
  try {
    return await readBody(ctx, req)
  } catch (error) {
    refuseBody(ctx, req)
    throw error
  }
})

async function readBody(ctx: EventContext, req: IncomingMessage): Promise<Buffer> {
  const encs = ctx.get(contentEncodingsSlot)
  const isZip = ctx.get(isCompressedSlot)

  const limits = ctx.get(httpKind.keys.requestLimits)
  const maxCompressed = limits?.maxCompressed ?? DEFAULT_LIMITS.maxCompressed
  const maxInflated = limits?.maxInflated ?? DEFAULT_LIMITS.maxInflated
  const maxRatio = limits?.maxRatio ?? DEFAULT_LIMITS.maxRatio
  const timeoutMs = limits?.readTimeoutMs ?? DEFAULT_LIMITS.readTimeoutMs

  /* fast-fail by Content-Length, if header present */
  const cl = Number(req.headers['content-length'] ?? 0)
  const upfrontLimit = isZip ? maxCompressed : maxInflated
  if (cl && cl > upfrontLimit) {
    throw new HttpError(413, 'Payload Too Large')
  }

  /* fast-fail if any encoding is not supported, or too many are stacked */
  if (encs.length > MAX_ENCODINGS) {
    throw new HttpError(415, 'Too many Content-Encodings')
  }
  for (const enc of encs) {
    if (!compressors[enc]) {
      throw new HttpError(415, `Unsupported Content-Encoding "${enc}"`)
    }
  }

  const received = ctx.has(receivedBodyKey) ? ctx.get(receivedBodyKey) : undefined
  if (received && received.byteLength > upfrontLimit) {
    throw new HttpError(413, 'Payload Too Large')
  }
  const raw = received ?? (await readRawBody(req, upfrontLimit, timeoutMs))
  if (!isZip) {
    return raw
  }

  const body = await inflate(encs, raw, maxInflated)
  /* compression ratio check (zip-bomb mitigation) */
  if (raw.byteLength > 0 && body.byteLength / raw.byteLength > maxRatio) {
    throw new HttpError(413, 'Compression ratio too high')
  }
  return body
}

/** Decompresses `raw`, stopping once the output exceeds `maxInflated` (when the codecs stream). */
async function inflate(encs: readonly string[], raw: Buffer, maxInflated: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let bytes = 0
  try {
    const output = encodingSupportsStream(encs)
      ? await uncompressBodyStream(encs, Readable.from([raw]))
      : [await uncompressBody(encs, raw)]
    for await (const chunk of output) {
      bytes += chunk.byteLength
      if (bytes > maxInflated) {
        throw new HttpError(413, 'Inflated body too large')
      }
      chunks.push(chunk)
    }
  } catch (error) {
    throw error instanceof HttpError ? error : new HttpError(400, 'Malformed compressed body')
  }
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, bytes)
}

/** @internal The client as resolved through the app's `trustProxy` (see `resolveForwarded`). */
export const forwardedSlot = cached((ctx: EventContext): TForwardedInfo => {
  const { trustProxy, proxyHeaders } = getHttpAppConfig(ctx)
  // issues arise only while walking a trusted chain
  const onIssue = trustProxy ? (issue: TForwardedIssue) => reportIssue(ctx, issue) : undefined
  return resolveForwarded(ctx.get(httpKind.keys.req), trustProxy, proxyHeaders, onIssue)
})

/** Diagnostics (and the deprecation notice) are logged once per kind per process. */
const warnedIssues = new Set<string>()

function reportIssue(ctx: EventContext, issue: TForwardedIssue): void {
  if (warnedIssues.has(issue.kind)) {
    return
  }
  warnedIssues.add(issue.kind)
  if (issue.kind === 'trust-error') {
    ctx.logger.error('trustProxy predicate threw — no proxy trusted for this request', issue.error)
  } else {
    ctx.logger.warn(
      `The ${issue.header} entry your own proxy (the socket peer) wrote is malformed, so clients ` +
        `resolve to an unknown address (''): ${JSON.stringify(issue.value.slice(0, 200))}. ` +
        'Check the proxy configuration (e.g. quote IPv6 in Forwarded: for="[2001:db8::1]").',
    )
  }
}

const trustOneHop: TTrustProxyFn = (_addr, i) => i < 1

/** Deprecated `getIp({ trustProxy: true })`: trust exactly one hop. */
const oneHopIpSlot = cached(
  (ctx: EventContext) =>
    resolveForwarded(ctx.get(httpKind.keys.req), trustOneHop, getHttpAppConfig(ctx).proxyHeaders)
      .ip,
)

/** `useRequest().getIp` */
interface TGetIp {
  /**
   * Client IP. It follows the app's `trustProxy` setting: the socket peer when no proxy is
   * trusted (the default), otherwise the right-most hop that is not a trusted proxy.
   */
  (): string
  /**
   * @deprecated Set `trustProxy` on the HTTP app (e.g. `createHttpApp({ trustProxy: 1 })`) and
   * call `getIp()` without arguments. Either value logs a deprecation warning once:
   * `{ trustProxy: true }` trusts exactly one proxy hop (the right-most forwarded address — not
   * the left-most, which any client can forge); `{ trustProxy: false }` returns the socket peer.
   */
  (options?: { trustProxy: boolean }): string
}

const ipListSlot = cached((ctx: EventContext) => {
  const req = ctx.get(httpKind.keys.req)
  return {
    remoteIp: req.socket.remoteAddress || req.connection.remoteAddress || '',
    forwarded: ((req.headers[xForwardedFor] as string) || '').split(',').map((s) => s.trim()),
  }
})

/**
 * Provides access to the incoming HTTP request (method, url, headers, body, client IP,
 * protocol and host — the last three through the app's `trustProxy` setting).
 * @example
 * ```ts
 * const { method, url, raw, rawBody, getIp, protocol, host } = useRequest()
 * const body = await rawBody()
 * ```
 */
export const useRequest = defineWook((ctx: EventContext) => {
  const req = ctx.get(httpKind.keys.req)

  const limits = () => ctx.get(httpKind.keys.requestLimits)
  const setLimit = (limitKey: keyof typeof DEFAULT_LIMITS, value: number) => {
    let obj = limits()
    if (!obj?.perRequest) {
      obj = { ...obj, perRequest: true }
      ctx.set(httpKind.keys.requestLimits, obj)
    }
    obj[limitKey] = value
  }

  const getMaxCompressed = () => limits()?.maxCompressed ?? DEFAULT_LIMITS.maxCompressed
  const setMaxCompressed = (limit: number) => setLimit('maxCompressed', limit)
  const getMaxInflated = () => limits()?.maxInflated ?? DEFAULT_LIMITS.maxInflated
  const setMaxInflated = (limit: number) => setLimit('maxInflated', limit)
  const getMaxRatio = () => limits()?.maxRatio ?? DEFAULT_LIMITS.maxRatio
  const setMaxRatio = (limit: number) => setLimit('maxRatio', limit)
  const getReadTimeoutMs = () => limits()?.readTimeoutMs ?? DEFAULT_LIMITS.readTimeoutMs
  const setReadTimeoutMs = (limit: number) => setLimit('readTimeoutMs', limit)

  /** The socket peer, normalised — the client when no proxy is trusted (computed once). */
  let peerIp: string | undefined
  const socketPeer = () => (peerIp ??= normalizeAddress(req.socket?.remoteAddress ?? ''))

  const getIp: TGetIp = (options?: { trustProxy: boolean }): string => {
    if (options) {
      if (!warnedIssues.has('legacy-get-ip')) {
        warnedIssues.add('legacy-get-ip')
        ctx.logger.warn(
          'useRequest().getIp({ trustProxy }) is deprecated: set `trustProxy` on the HTTP app ' +
            '(e.g. createHttpApp({ trustProxy: 1 })) and call getIp() without arguments.',
        )
      }
      return options.trustProxy ? ctx.get(oneHopIpSlot) : socketPeer()
    }
    // No proxy trusted and no client handed down (an in-process fetch seeds the caller's):
    // the socket peer, without reading any header
    if (!getHttpAppConfig(ctx).trustProxy && !ctx.has(forwardedSlot)) {
      return socketPeer()
    }
    return ctx.get(forwardedSlot).ip
  }

  return {
    raw: req,
    url: req.url,
    method: req.method,
    headers: req.headers,
    rawBody: () => ctx.get(rawBodySlot),
    reqId: useEventId(ctx).getId,
    /** Client IP, through the app's `trustProxy` setting (the socket peer by default). */
    getIp,
    /**
     * `'https'` or `'http'` as the client used it: from the trusted proxy chain
     * (`X-Forwarded-Proto` / `Forwarded: proto=`) when the app trusts proxies, else the socket's.
     */
    protocol: () => ctx.get(forwardedSlot).protocol,
    /**
     * The host (with port, if any) the client asked for: from the trusted proxy chain
     * (`X-Forwarded-Host` / `Forwarded: host=`) when the app trusts proxies, else the `Host` header.
     */
    host: () => ctx.get(forwardedSlot).host,
    /** Raw addresses: socket peer and every `X-Forwarded-For` entry, unvalidated (client-forgeable). */
    getIpList: () => ctx.get(ipListSlot),
    isCompressed: () => ctx.get(isCompressedSlot),

    // limits
    getMaxCompressed,
    setMaxCompressed,
    getReadTimeoutMs,
    setReadTimeoutMs,
    getMaxInflated,
    setMaxInflated,
    getMaxRatio,
    setMaxRatio,
  }
})

/**
 * Seeds the raw request body of `ctx`: `useRequest(ctx).rawBody()` resolves to `raw` instead of
 * reading the incoming request stream. To seed what `useBody()` (`@wooksjs/http-body`) parses,
 * use its `seedBody()` — a parent's already parsed body is otherwise read through.
 *
 * Use it for a child event context (`new EventContext({ logger, parent })`) that runs a handler
 * with its own payload: the child still reads everything else (request, headers, auth) through
 * its parent, but never the parent's body. Call it before anything in the child reads the body.
 *
 * @param ctx - The context to seed — usually a child of the current HTTP event
 * @param raw - The body bytes (a string is encoded as UTF-8)
 *
 * @example
 * ```ts
 * const child = new EventContext({ logger: parent.logger, parent })
 * seedRawBody(child, JSON.stringify({ ids: [1, 2] }))
 * await run(child, () => useRequest().rawBody()) // Buffer of '{"ids":[1,2]}'
 * ```
 */
export function seedRawBody(ctx: EventContext, raw: Buffer | string): void {
  ctx.setOwn(rawBodySlot, Promise.resolve(Buffer.isBuffer(raw) ? raw : Buffer.from(raw)))
  if (ctx.parent) {
    // A `useRequest()` the parent already built is bound to the parent's body —
    // give the child its own instance so `rawBody()` resolves the seeded one.
    ctx.getOwn(useRequest._slot)
  }
}
