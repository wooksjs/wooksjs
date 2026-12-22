import { HttpError } from '@wooksjs/event-http'
import type { IncomingHttpHeaders } from 'http'

import type { TWooksProxyControls } from './types'

const ALLOWED_PROXY_PROTOCOLS = new Set(['http:', 'https:'])

/**
 * Resolves the upstream URL for a proxy target.
 *
 * The authority (protocol, host, port) is taken solely from `new URL(target)`.
 * The pathname is intentionally NOT re-parsed against the origin: re-parsing a
 * pathname that begins with `//` or `/\` would promote it to a protocol-relative
 * authority, letting request-derived path data hijack the upstream host (SSRF).
 * Only `http:`/`https:` targets are permitted.
 *
 * @param target - The proxy target URL string.
 * @param allowedHosts - Optional allowlist of upstream hostnames. When provided,
 *   the resolved hostname must match one entry (string = case-insensitive exact
 *   match, RegExp = tested against the hostname); otherwise the request is
 *   rejected. An empty array denies every host.
 * @returns A `URL` whose authority is fixed to the parsed target.
 * @throws HttpError(502) if the target is not a valid `http:`/`https:` URL or its
 *   host is not in `allowedHosts`.
 */
export function resolveProxyTarget(target: string, allowedHosts?: Array<string | RegExp>): URL {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    throw new HttpError(502, 'Invalid proxy target URL')
  }
  if (!ALLOWED_PROXY_PROTOCOLS.has(url.protocol)) {
    throw new HttpError(502, `Proxy target protocol "${url.protocol}" is not allowed`)
  }
  if (allowedHosts && !isHostAllowed(url.hostname, allowedHosts)) {
    throw new HttpError(502, `Proxy target host "${url.hostname}" is not allowed`)
  }
  url.hash = ''
  return url
}

function isHostAllowed(hostname: string, allowedHosts: Array<string | RegExp>): boolean {
  const lower = hostname.toLowerCase()
  return allowedHosts.some((entry) =>
    typeof entry === 'string' ? entry.toLowerCase() === lower : entry.test(hostname),
  )
}

class IterableRecords {
  [Symbol.iterator]() {
    return this
  }

  protected index = 0

  next(): IteratorResult<[string, string]> {
    return { value: undefined, done: true }
  }
}

/**
 * The cookies of a request `Cookie` header (`a=1; b=2`). Of a repeated name the first one
 * counts (the most specific path, RFC 6265 §5.4); an entry without a name is dropped.
 */
export function* requestCookies(header: string): IterableIterator<[string, string]> {
  const seen = new Set<string>()
  for (const entry of header.split(';')) {
    const eq = entry.indexOf('=')
    const name = entry.slice(0, Math.max(eq, 0)).trim()
    if (name && !seen.has(name)) {
      seen.add(name)
      yield [name, entry.slice(eq + 1).trim()]
    }
  }
}

export class HeadersIterable extends IterableRecords {
  private readonly entries: Array<[string, string]>

  constructor(headers: Record<string, string> | IncomingHttpHeaders) {
    super()
    this.entries = Object.entries(headers) as Array<[string, string]>
  }

  next(): IteratorResult<[string, string]> {
    return this.index < this.entries.length
      ? { value: this.entries[this.index++], done: false }
      : { value: undefined, done: true }
  }
}

function matches(name: string, list: Array<string | RegExp> | '*'): boolean {
  return (
    list === '*' ||
    list.some((item) =>
      typeof item === 'string' ? name.toLowerCase() === item.toLowerCase() : item.test(name),
    )
  )
}

function isForwarded(name: string, { allow, block }: TWooksProxyControls): boolean {
  return matches(name, allow || '*') && !(block && matches(name, block))
}

function applyOverwrite(
  data: Record<string, string>,
  overwrite: TWooksProxyControls['overwrite'],
): Record<string, string> {
  return typeof overwrite === 'function' ? overwrite(data) : { ...data, ...overwrite }
}

export function applyProxyControls(
  records: Iterable<[string, string]>,
  controls: TWooksProxyControls,
  additionalBlockers?: string[],
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, value] of records) {
    if (!additionalBlockers?.includes(name) && isForwarded(name, controls)) {
      result[name] = value
    }
  }
  return controls.overwrite ? applyOverwrite(result, controls.overwrite) : result
}

/**
 * Filters a response's `Set-Cookie` values one by one: cookies that share a name (other path or
 * domain) all stay. `overwrite` works on a name -> value record; the names it leaves as they were
 * keep all their cookies.
 */
export function applyCookieControls(setCookies: string[], controls: TWooksProxyControls): string[] {
  const cookies = setCookies
    .map((cookie): [string, string] => {
      const eq = cookie.indexOf('=')
      return [cookie.slice(0, Math.max(eq, 0)).trim(), cookie.slice(eq + 1)]
    })
    .filter(([name]) => name && isForwarded(name, controls))
  let result = cookies
  if (controls.overwrite) {
    const before = Object.fromEntries(cookies)
    const after = applyOverwrite({ ...before }, controls.overwrite)
    result = [
      ...cookies.filter(([name]) => after[name] === before[name]),
      ...Object.entries(after).filter(([name, value]) => name && value !== before[name]),
    ]
  }
  return result.map(([name, value]) => `${name}=${value}`)
}
