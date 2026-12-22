import {
  discardBodyAfterResponse,
  hopByHopHeaders,
  HttpError,
  limitFetchHeaders,
  useLogger,
  useRequest,
  useResponse,
} from '@wooksjs/event-http'
import { Readable } from 'stream'

import {
  applyCookieControls,
  applyProxyControls,
  HeadersIterable,
  requestCookies,
  resolveProxyTarget,
} from './proxy-utils'
import type { TWooksProxyControls, TWooksProxyOptions } from './types'

const reqHeadersToBlock = [
  'expect',
  'accept-encoding',
  'content-length',
  'upgrade-insecure-requests',
  'cookie',
]

const SET_COOKIE = 'set-cookie'

// the bytes of a body are described by the returned Response itself (fetch may have decoded them)
const resHeadersToBlock = ['content-length', 'content-encoding', SET_COOKIE]

/** The client left before it was answered. An HttpError is not logged as a failure of the handler. */
function clientClosed(): HttpError {
  return new HttpError(408, 'Client closed the request')
}

/**
 * Upstream headers a returned response is useless without: sent even without `resHeaders`,
 * unless blocked there.
 */
function essentialHeaders(status: number, block: TWooksProxyControls['block']): string[] {
  const names = status >= 300 && status < 400 ? ['content-type', 'location'] : ['content-type']
  const entries = names.map((name): [string, string] => [name, ''])
  return Object.keys(applyProxyControls(entries.values(), { block }))
}

/**
 * Composable that returns a `proxy` function for forwarding HTTP requests to a target URL.
 *
 * @example
 * ```ts
 * app.get('/api/*', async () => {
 *   const proxy = useProxy()
 *   const response = await proxy('https://backend.example.com/api', {
 *     reqHeaders: { allow: '*' },
 *     resHeaders: { allow: '*' },
 *   })
 *   return response
 * })
 * ```
 *
 * @returns An async `proxy(target, opts?)` function that forwards the current request to the given target URL.
 */
export function useProxy() {
  const response = useResponse()
  const { raw } = useRequest()
  const req = raw
  const logger = useLogger()

  return async function proxy(target: string, opts?: TWooksProxyOptions): Promise<Response> {
    // Authority is fixed to the parsed target; the pathname is never re-parsed
    // against the origin, so request-derived path data cannot hijack the host (SSRF).
    const targetUrl = resolveProxyTarget(target, opts?.allowedHosts)
    const url = targetUrl.toString()

    // preparing request headers and cookies
    const modifiedHeaders = { ...req.headers, host: targetUrl.hostname }
    const headers = opts?.reqHeaders
      ? applyProxyControls(new HeadersIterable(modifiedHeaders), opts.reqHeaders, [
          ...reqHeadersToBlock,
          ...hopByHopHeaders(req.headers.connection),
        ])
      : {}
    const cookies =
      opts?.reqCookies && req.headers.cookie
        ? applyProxyControls(requestCookies(req.headers.cookie), opts.reqCookies)
        : null

    const cookieHeader =
      cookies &&
      Object.entries(cookies)
        .map((v) => v.join('='))
        .join('; ')
    if (cookieHeader) {
      headers.cookie = cookieHeader
    }

    const method = opts?.method || req.method

    // actual request
    if (opts?.debug) {
      logger.info(
        `${__DYE_GREEN__}${req.method!} ${req.url!}${__DYE_YELLOW__} → ${__DYE_CYAN__}${method!} ${url}${__DYE_YELLOW__}`,
      )
      logger.info(
        `${__DYE_YELLOW__}headers:`,
        JSON.stringify(headers, null, '  '),
        __DYE_COLOR_OFF__,
      )
    }
    // the client is gone before its answer was sent: nobody waits for the upstream any more
    const clientGone = new AbortController()
    response.onClose(({ finished }) => {
      if (!finished) {
        clientGone.abort()
      }
    })
    const hasBody = !['GET', 'HEAD'].includes(method!)
    if (hasBody && req.destroyed && !req.readableEnded) {
      throw clientClosed()
    }
    if (hasBody && Readable.isDisturbed(req)) {
      throw new Error('The request body was already read, it cannot be proxied')
    }
    const resp = await fetch(url, {
      method,
      // an upstream done with the request must not take the client's connection down
      body: hasBody ? (req.iterator({ destroyOnReturn: false }) as unknown as BodyInit) : undefined,
      // required for a streamed body
      duplex: hasBody ? 'half' : undefined,
      headers: headers as unknown as HeadersInit,
      // a redirect is the client's to follow: the target was checked, the redirect's was not
      redirect: 'manual',
      signal: clientGone.signal,
    } as RequestInit)
      .catch((error: unknown) => {
        throw clientGone.signal.aborted ? clientClosed() : error
      })
      .finally(() => {
        if (hasBody) {
          // the upstream may have answered, or failed, before the upload ended
          discardBodyAfterResponse(req, response)
        }
      })

    // preparing response
    response.status = resp.status

    if (opts?.debug) {
      logger.info(
        `${
          resp.status
        } ${__DYE_GREEN__}${req.method!} ${req.url!}${__DYE_YELLOW__} → ${__DYE_CYAN__}${method!} ${url}${__DYE_YELLOW__}`,
      )
      logger.info(`${__DYE_YELLOW__}response headers:${__DYE_COLOR_OFF__}`)
    }

    // preparing response headers
    const resHeaders = opts?.resHeaders
      ? applyProxyControls(resp.headers.entries(), opts.resHeaders, [
          ...resHeadersToBlock,
          ...hopByHopHeaders(resp.headers.get('connection')),
        ])
      : null
    const resCookies = opts?.resCookies
      ? applyCookieControls(resp.headers.getSetCookie(), opts.resCookies)
      : null

    if (resHeaders) {
      for (const [name, value] of Object.entries(resHeaders)) {
        if (name) {
          response.setHeader(name, value)
          if (opts?.debug) {
            logger.info(`\t${__DYE_YELLOW__}${name}=${__DYE_GREEN__}${value}${__DYE_COLOR_OFF__}`)
          }
        }
      }
    }

    if (resCookies) {
      for (const cookie of resCookies) {
        response.setCookieRaw(cookie)
        if (opts?.debug) {
          logger.info(
            `\t${__DYE_BOLD__}${__DYE_YELLOW__}${SET_COOKIE}=${__DYE_GREEN__}${cookie}${__DYE_RESET__}`,
          )
        }
      }
    }

    // everything else the client gets was picked above
    limitFetchHeaders(resp, essentialHeaders(resp.status, opts?.resHeaders?.block))

    return resp
  }
}
