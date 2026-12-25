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
      reject(bodyTimeout())
      return
    }
    let done = false
    const timer = hasTimeout(timeoutMs) ? setTimeout(() => onAbort(), timeoutMs) : null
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
    const onAbort = () => finish(bodyTimeout())
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onAbort)
    req.on('close', onAbort)
    req.resume()
  })
}

function bodyTimeout(): HttpError {
  return new HttpError(408, 'Request body timeout')
}

/** `0` and `Infinity` turn a timeout off (Node would fire a timer of `Infinity` at once). */
function hasTimeout(ms: number): boolean {
  return ms > 0 && Number.isFinite(ms)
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
    if (closeWhenDone) {
      req.once('end', () => {
        // all of it arrived before the answer: that can close the connection as usual
        res.shouldKeepAlive = res.headersSent
      })
    }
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

/** Set once the body was handed out as a stream: it cannot be read again. */
const bodyStreamedKey = key<boolean>('http.bodyStreamed')
const BODY_STREAMED = 'The request body was already handed out as a stream'
const isBodyStreamed = (ctx: EventContext) => ctx.has(bodyStreamedKey) && ctx.get(bodyStreamedKey)

/** @internal The body as sent, already in memory (an in-process `fetch()`): read instead of `req`. */
export const receivedBodyKey = key<Buffer>('http.receivedBody')

/** What {@link useRequest}`().onLateBody()` was given, in that order. */
const lateBodyChecksKey = key<Array<() => unknown>>('http.lateBodyChecks')

/** @internal Exported for test pre-seeding — use {@link seedRawBody} instead. */
export const rawBodySlot = cached(async (ctx: EventContext): Promise<Buffer> => {
  const req = ctx.get(httpKind.keys.req)
  if (isBodyStreamed(ctx)) {
    throw new Error(BODY_STREAMED)
  }
  let body: Buffer
  try {
    body = await readBody(ctx, req)
  } catch (error) {
    refuseBody(ctx, req)
    throw error
  }
  if (ctx.has(lateBodyChecksKey)) {
    for (const check of ctx.get(lateBodyChecksKey)) {
      await check()
    }
  }
  return body
})

/** Refuses a body whose `Content-Encoding`s cannot be undone, or too many of them. */
function checkEncodings(encs: readonly string[]): void {
  if (encs.length > MAX_ENCODINGS) {
    throw new HttpError(415, 'Too many Content-Encodings')
  }
  for (const enc of encs) {
    if (!compressors[enc]) {
      throw new HttpError(415, `Unsupported Content-Encoding "${enc}"`)
    }
  }
}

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

  checkEncodings(encs)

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

/** Options of `useRequest().bodyStream()`. */
export interface TBodyStreamOptions {
  /** More bytes than this is a 413, as sent and as decompressed. Default: `maxInflated`. */
  maxSize?: number
  /**
   * No bytes from the client for this long is a 408 (`0`: no timeout); time the reader takes does
   * not count. Default: `readTimeoutMs`.
   */
  readTimeoutMs?: number
}

/**
 * The bytes of `req` as they arrive, paused while nobody reads. Refused (too many bytes, a stall, a
 * premature close) or abandoned by its reader, the rest of the request goes to `discard`.
 */
class RequestBodyStream extends Readable {
  private bytes = 0

  private timer?: NodeJS.Timeout

  private finished = false

  constructor(
    private readonly req: IncomingMessage,
    private readonly opts: Required<TBodyStreamOptions>,
    private readonly discard: () => void,
  ) {
    super()
    req.pause()
    req.on('data', this.onData)
    req.on('end', this.onEnd)
    req.on('error', this.onAbort)
    req.on('close', this.onAbort)
  }

  private readonly onData = (chunk: Buffer) => {
    this.bytes += chunk.length
    if (this.bytes > this.opts.maxSize) {
      this.destroy(new HttpError(413, 'Payload Too Large'))
      return
    }
    if (this.push(chunk)) {
      this.timer?.refresh()
    } else {
      this.req.pause()
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }

  private readonly onEnd = () => {
    this.finished = true
    this.release()
    this.push(null)
  }

  private readonly onAbort = () => {
    this.destroy(bodyTimeout())
  }

  private release() {
    clearTimeout(this.timer)
    this.req.off('data', this.onData)
    this.req.off('end', this.onEnd)
    this.req.off('error', this.onAbort)
    this.req.off('close', this.onAbort)
  }

  override _read() {
    if (this.finished) {
      return
    }
    if (this.req.readableEnded) {
      this.onEnd()
      return
    }
    if (this.req.destroyed) {
      this.onAbort()
      return
    }
    if (!this.timer && hasTimeout(this.opts.readTimeoutMs)) {
      this.timer = setTimeout(this.onAbort, this.opts.readTimeoutMs)
    }
    this.req.resume()
  }

  override _destroy(error: Error | null, done: (error?: Error | null) => void) {
    if (!this.finished) {
      this.finished = true
      this.release()
      this.discard()
    }
    done(error)
  }
}

/** Decompresses `source`, at most `maxSize` bytes. */
async function* inflateStream(
  encs: readonly string[],
  source: Readable,
  maxSize: number,
): AsyncGenerator<Buffer> {
  let bytes = 0
  try {
    for await (const chunk of await uncompressBodyStream(encs, source)) {
      bytes += chunk.byteLength
      if (bytes > maxSize) {
        throw new HttpError(413, 'Inflated body too large')
      }
      yield chunk
    }
  } catch (error) {
    throw error instanceof HttpError ? error : new HttpError(400, 'Malformed compressed body')
  } finally {
    source.destroy()
  }
}

function openBodyStream(ctx: EventContext, opts?: TBodyStreamOptions): Readable {
  if (isBodyStreamed(ctx)) {
    throw new Error(BODY_STREAMED)
  }
  const limits = ctx.has(httpKind.keys.requestLimits)
    ? ctx.get(httpKind.keys.requestLimits)
    : undefined
  const maxSize = opts?.maxSize ?? limits?.maxInflated ?? DEFAULT_LIMITS.maxInflated
  const readTimeoutMs = opts?.readTimeoutMs ?? limits?.readTimeoutMs ?? DEFAULT_LIMITS.readTimeoutMs

  if (ctx.has(rawBodySlot)) {
    // read before, or seeded
    return withoutCrash(Readable.from(checkedBody(ctx, maxSize), { objectMode: false }))
  }
  ctx.set(bodyStreamedKey, true)
  const req = ctx.get(httpKind.keys.req)
  const encs = ctx.get(contentEncodingsSlot)
  const received = ctx.has(receivedBodyKey) ? ctx.get(receivedBodyKey) : undefined
  try {
    if ((received?.byteLength ?? Number(req.headers['content-length'] ?? 0)) > maxSize) {
      throw new HttpError(413, 'Payload Too Large')
    }
    checkEncodings(encs)
    if (!encodingSupportsStream(encs)) {
      throw new HttpError(415, 'Content-Encoding cannot be streamed')
    }
  } catch (error) {
    refuseBody(ctx, req)
    throw error
  }
  const source = received
    ? Readable.from(received.byteLength > 0 ? [received] : [], { objectMode: false })
    : streamRequest(ctx, req, { maxSize, readTimeoutMs })
  return withoutCrash(
    ctx.get(isCompressedSlot)
      ? Readable.from(inflateStream(encs, source, maxSize), { objectMode: false })
      : source,
  )
}

function streamRequest(
  ctx: EventContext,
  req: IncomingMessage,
  opts: Required<TBodyStreamOptions>,
): Readable {
  const response = ctx.get(httpKind.keys.response)
  const source = new RequestBodyStream(req, opts, () => {
    if (!response) {
      req.destroy()
    } else if (!req.destroyed) {
      discardRest(req)
    }
  })
  if (response) {
    // answered before all of it was read: nobody reads on, and the rest is discarded
    response.onClose(({ finished }) => source.destroy(finished ? undefined : bodyTimeout()))
    discardBodyAfterResponse(req, response)
  }
  // (when decompressed, it is read only once the reader starts)
  return withoutCrash(source)
}

/**
 * A stream that fails while nobody listens (a client gone before the handler reads) must not end
 * the process; whoever reads it later still gets the error.
 */
function withoutCrash(stream: Readable): Readable {
  return stream.on('error', () => undefined)
}

async function* checkedBody(ctx: EventContext, maxSize: number): AsyncGenerator<Buffer> {
  const body = await ctx.get(rawBodySlot)
  if (body.byteLength > maxSize) {
    throw new HttpError(413, 'Payload Too Large')
  }
  if (body.byteLength > 0) {
    yield body
  }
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
    forwarded: ((req.headers[xForwardedFor] as string) || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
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
    /**
     * For a guard: runs `check` when the body, still on its way now, is in and before anybody gets it
     * from `rawBody()` or `parseBody()`. A client can hold its body back for minutes, and the user may
     * lose a right meanwhile. When `check` throws, reading the body fails with that error.
     *
     * It does not run when the body is in already, is never read, or is read as a stream.
     *
     * @example
     * ```ts
     * await requireAdmin()
     * onLateBody(requireAdmin)
     * ```
     */
    onLateBody: (check: () => unknown): void => {
      if (req.complete || ctx.has(receivedBodyKey)) {
        return
      }
      if (ctx.has(lateBodyChecksKey)) {
        ctx.get(lateBodyChecksKey).push(check)
      } else {
        ctx.set(lateBodyChecksKey, [check])
      }
    },
    /**
     * The request body as a Node `Readable`, for uploads too large to keep in memory. It is read
     * from the client only as fast as the stream is consumed, and decompressed on the way.
     *
     * More than `maxSize` bytes is a 413 and a client that stops sending a 408: thrown here when the
     * headers already tell, else as the stream's error. The client gets that answer although it is
     * still sending. A body can be streamed once, and not read with `rawBody()` afterwards.
     *
     * @example
     * ```ts
     * await pipeline(bodyStream({ maxSize: 50_000_000 }), createWriteStream(path))
     * ```
     */
    bodyStream: (opts?: TBodyStreamOptions) => openBodyStream(ctx, opts),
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
  ctx.setOwn(bodyStreamedKey, false)
  // the checks of a child are about its own body
  ctx.setOwn(lateBodyChecksKey, [])
  if (ctx.parent) {
    // A `useRequest()` the parent already built is bound to the parent's body —
    // give the child its own instance so `rawBody()` resolves the seeded one.
    ctx.getOwn(useRequest._slot)
  }
}
