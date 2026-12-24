# Proxy Requests

`useProxy()` passes the current request on to another server and gives you its answer. Use it to put an old API behind your own, or to keep a key away from the browser.

```bash
npm install @wooksjs/http-proxy
```

```ts
import { createHttpApp, HttpError, useRequest, useRouteParams } from '@wooksjs/event-http'
import { useProxy } from '@wooksjs/http-proxy'

const app = createHttpApp()

app.all('/api/*', () => {
  const path = useRouteParams<{ '*': string }>().get('*')
  if (path.split(/[/\\]/).includes('..')) throw new HttpError(404)

  const { url, getIp } = useRequest()
  const proxy = useProxy()
  return proxy(`https://api.example.com/v1/${url!.slice('/api/'.length)}`, {
    reqHeaders: {
      allow: ['accept', 'content-type'],
      overwrite: { 'x-forwarded-for': getIp() },
    },
    reqCookies: { allow: ['session'] },
    resHeaders: { allow: ['cache-control', 'etag'] },
  })
})
```

`GET /api/orders/7?full=1` asks for `https://api.example.com/v1/orders/7?full=1`. `app.all()` takes every method, and `HEAD` too.

::: warning Check what the client can choose
- **The path.** `/api/../admin` would leave `/v1/` and reach another part of the other server. The second line of the handler refuses that. Put your own prefix in front of the rest, as above: a client can also write `/api/` as `/%61pi/`, so do not search for it with `replace()`. If you know which paths you need, write a route for each instead.
- **The host.** If a part of the host comes from the request, name the ones that you allow, without a port: `allowedHosts: ['api.example.com']`. Any other is refused with a `502`. Without this, somebody can make your server read addresses inside your network.
:::

## What is passed on

The method, the body and the status are passed on by themselves, everything else only if you ask for it:

| Option | Passes on | Without it |
|---|---|---|
| `reqHeaders` | request headers | none, not even the `Content-Type` of the body |
| `reqCookies` | request cookies | none |
| `resHeaders` | response headers | only `Content-Type`, and `Location` of a redirect |
| `resCookies` | response cookies | none |

All four take the same object:

| Field | |
|---|---|
| `allow` | a list of names or regular expressions to pass on. Default: `'*'`, everything |
| `block` | a list of names or regular expressions to leave out, or `'*'`. It wins over `allow` |
| `overwrite` | values to set, whatever the other two say: an object, or a function that gets the current values and returns the new ones |

So `reqHeaders: {}` passes on every header. For `resCookies`, a value is the value of the cookie with its attributes: `'abc; Path=/'`.

::: danger Do not give away the login of your users
With `allow: '*'`, the `Authorization` header goes to the other server too. Do that only if the server is yours. For cookies, name the ones to pass on.
:::

::: warning The address of the client
Nothing is added to `X-Forwarded-For`. If you pass the header on, the client chooses what is in it. Set it yourself, as in the first example: [`getIp()`](./proxy-trust) gives the address that you can trust.
:::

### Headers that are never copied

- **In both directions**, because they are about one connection: `Connection` and all headers that it names, `Keep-Alive`, `Proxy-Authenticate`, `Proxy-Authorization`, `Proxy-Connection`, `TE`, `Trailer`, `Transfer-Encoding`, `Upgrade`.
- **To the other server:** `Accept-Encoding`, `Content-Length`, `Expect`, `Upgrade-Insecure-Requests`, and `Cookie`, for which there is `reqCookies`.
- **To the client:** `Content-Encoding`, `Content-Length`, and `Set-Cookie`, for which there is `resCookies`.

`Content-Type`, and `Location` of a redirect, reach the client even if your `allow` list does not have them. To leave them out, `block` them.

## Other options

| Option | |
|---|---|
| `method` | the method to use instead of that of the request |
| `allowedHosts` | the hosts that may be asked: names without a port, or regular expressions. An empty list refuses all |
| `debug` | `true` logs the address and all headers that are passed on. Not for production: the log then has cookies and tokens |

## Change the answer

You get a normal `Response` of `fetch`. Return it as it is, or read it and return something else:

```ts
import { createHttpApp, HttpError } from '@wooksjs/event-http'
import { useProxy } from '@wooksjs/http-proxy'

const app = createHttpApp()

app.get('/rates', async () => {
  const proxy = useProxy()
  const response = await proxy('https://api.example.com/v1/rates').catch(() => undefined)
  if (!response?.ok) throw new HttpError(502, 'The rates are not available')
  const rates = (await response.json()) as Record<string, number>
  return { base: 'EUR', rates }
})
```

## What to know

- **If the other server cannot be reached, `proxy()` throws**, and the client gets a `500`. Catch the error, as above, to send a `502`.
- **There is no option for a time limit.** Only the one of Node.js applies: `fetch` gives up when the other server sends no headers for five minutes.
- **Redirects are not followed.** The client gets the `3xx` with its `Location`. If it cannot reach that address, set your own after the call: `if (response.status === 302) useResponse().setHeader('location', '/…')`.
- **Do not read the body before.** It is streamed to the other server. After `parseBody()` or `rawBody()`, `proxy()` throws.
- **If the client leaves**, the request to the other server is stopped.
- An address that is not valid, or not `http:` or `https:`, is a `502`.
- `fetch` decompresses the answer, so the client gets it without `Content-Encoding`, and [compression](./compression) does not apply.

## Next

- [Return a fetch `Response`](./composables/response#return-a-fetch-response): without passing on the request
- [Behind a proxy](./proxy-trust): when your own app is behind one
