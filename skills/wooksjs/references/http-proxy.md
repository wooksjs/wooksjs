# @wooksjs/http-proxy — Reverse Proxy Composable

Forward the current HTTP request to an upstream target with explicit header/cookie filtering. See [event-http.md](event-http.md) for app setup, [http-request.md](http-request.md) / [http-response.md](http-response.md) for the underlying composables.

## Quick start

```ts
import { HttpError, useRequest, useRouteParams } from '@wooksjs/event-http'
import { useProxy } from '@wooksjs/http-proxy'

// Fixed target — the incoming path is NEVER auto-appended; this always hits /zen
app.get('/zen', () => useProxy()('https://api.github.com/zen'))

// A part of the API of another server: all methods, only below /v1/
app.all('/api/*', () => {
  const path = useRouteParams<{ '*': string }>().get('*')
  if (path.split(/[/\\]/).includes('..')) throw new HttpError(404) // see #4

  const { url, getIp } = useRequest()
  return useProxy()(`https://api.example.com/v1/${url!.slice('/api/'.length)}`, {
    reqHeaders: {
      allow: ['accept', 'content-type'],          // omit reqHeaders → NO headers, not even content-type (#1)
      overwrite: { 'x-forwarded-for': getIp() },  // see #9
    },
    reqCookies: { allow: ['session'] },
    resHeaders: { allow: ['cache-control', 'etag'] },
  })
})
```

`useProxy()` returns `proxy(target, opts?)`, an async function returning the upstream `fetch` `Response`. It also writes the upstream status and the headers/cookies selected by `resHeaders`/`resCookies` back onto the current `HttpResponse`, so the returned `Response` can be returned directly from the handler (or read/modified first).

## `proxy(target, opts?)` options

| Option         | Type                                     | Effect                                                                 |
| -------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| `method`       | `string`                                 | Override the forwarded method (default: incoming request method)       |
| `allowedHosts` | `Array<string \| RegExp>`                | Allowlist of upstream hostnames without a port; no match → `502`. See #5 |
| `reqHeaders`   | `TWooksProxyControls`                    | Filter/transform outgoing request headers                              |
| `reqCookies`   | `TWooksProxyControls`                    | Filter/transform outgoing request cookies (rebuilt into `cookie`)      |
| `resHeaders`   | `TWooksProxyControls`                    | Filter/transform incoming response headers                             |
| `resCookies`   | `TWooksProxyControls`                    | Filter/transform incoming response cookies (re-emitted via Set-Cookie) |
| `debug`        | `boolean`                                | Log forwarded method/URL and headers/cookies: tokens too, never in production |

**`TWooksProxyControls`** (same shape for all four filters): `allow?: Array<string|RegExp> | '*'`, `block?: Array<string|RegExp> | '*'`, `overwrite?: Record<string,string> | (data) => Record<string,string>`. Semantics: `allow` defaults to `'*'` whenever the controls object is given (so `{}`, `{ block }`, `{ overwrite }` all forward everything except hard-blocked); `block` wins over `allow`; `overwrite` runs after filtering — Record form shallow-merges over the filtered result (can re-introduce hard-blocked keys), function form receives the filtered record and its return value replaces it entirely (spread to keep existing keys).

## Rules & invariants

1. **Default-deny on all four channels.** Omit `reqHeaders` → the proxy forwards no incoming request headers upstream (no `authorization`, no `content-type`; Node's fetch still adds its own wire-level defaults such as `accept`/`user-agent`/`host`); omit `reqCookies` → no cookies; omit `resHeaders`/`resCookies` → upstream headers/Set-Cookie are not applied to the outgoing response. Pass `reqHeaders: { allow: '*' }` (etc.) to forward — `'*'` includes `authorization`, so allowlist explicitly to avoid leaking credentials upstream. The upstream status is always copied; when the fetch `Response` is returned from the handler, its `content-type` (and `location` of a `3xx`) goes out too unless listed in `resHeaders.block`, plus `content-length` when fetch did not decode the body (a compressed upstream body is sent decoded, without `content-encoding`/`content-length`).
2. **Host is locked to the parsed target.** Protocol, host and port come solely from `new URL(target)`: request data after a complete origin and `/` cannot change the host, only the path (#4).
3. **The incoming path/query are never auto-appended** — the upstream URL is exactly the `target` you pass. Concatenate `useRequest().url` (or a wildcard route param) yourself.
4. **A path from the client can leave its prefix**: `/api/../admin`, also with `%2e%2e`, `..%2f` or a backslash. Refuse `..` in the decoded wildcard param, as above. Build the target from your own prefix plus `url.slice(…)`, never with `url.replace('/api/', '/v1/')`: `/%61pi/x` matches the route `/api/*`, but `replace()` finds nothing. With few known paths, write a route for each.
5. **Set `allowedHosts` whenever a part of the host comes from the request.** It is the explicit SSRF gate: strings match the hostname case-insensitively, `RegExp` is tested against the hostname (`'localhost:4000'` never matches, write `'localhost'`), non-match → `502`. An empty array denies every host; omitting it applies no restriction.
6. **Only `http:`/`https:` targets are accepted** — any other protocol → `502`. Invalid target URL → `502`. Fragment is stripped; query string is preserved.
7. **Hard-blocked request headers:** the hop-by-hop ones (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `proxy-connection`, `te`, `trailer`, `transfer-encoding`, `upgrade`, plus any header named in `Connection`) and `accept-encoding`, `content-length`, `expect`, `upgrade-insecure-requests`, `cookie` — stripped regardless of `allow` (even `allow: '*'` or naming them explicitly). Only `overwrite` can re-introduce a hard-blocked key; for cookies use `reqCookies` instead.
8. **Hard-blocked response headers:** the same hop-by-hop ones, `content-encoding`, `content-length` (a returned `Response` brings its own while valid), `set-cookie` — same rule; selected response cookies are re-emitted through `response.setCookieRaw()` one by one (same-name cookies all kept; an `overwrite` that changes a name replaces them with one; its record value = value + attributes).
9. **`X-Forwarded-For` is not extended.** Forwarded as it is, the client chooses its content: set it with `overwrite` and `getIp()`. `host` is preset to the target hostname — never forward the incoming Host.
10. `GET`/`HEAD` omit the body; other methods stream the incoming request body through `fetch`. After `rawBody()`/`parseBody()`, `proxy()` throws.
11. **Redirects are NOT followed**: an upstream `3xx` + `location` passes through to the client. To rewrite it, set the header after the call: `if (response.status === 302) useResponse().setHeader('location', '/…')` (`resHeaders.overwrite` would forward all headers and put `location` on a 200 too).
12. **An unreachable upstream makes `proxy()` throw → `500`.** For a 502: `const response = await proxy(url).catch(() => undefined); if (!response?.ok) throw new HttpError(502, '…')`. There is no timeout option (fetch gives up after 5 minutes without headers).
13. Client disconnect before the response is complete → the upstream request is aborted (nothing is logged).
14. The upstream answer is decompressed by `fetch`, and app compression does not apply to it.

## Key imports

```ts
import { useProxy } from '@wooksjs/http-proxy'
import type { TWooksProxyOptions, TWooksProxyControls } from '@wooksjs/http-proxy'
import { HttpError, useRequest, useRouteParams } from '@wooksjs/event-http' // to build request-derived targets
```

## See also

- Docs: https://wooks.moost.org/webapp/proxy
- [http-response.md](http-response.md) — `setCookieRaw`, header/cookie mechanics on the response side
