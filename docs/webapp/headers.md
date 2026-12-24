# CORS and Security Headers

Headers that every answer should have go into the app. Wooks has a set of recommended security headers:

```ts
import { createHttpApp, securityHeaders } from '@wooksjs/event-http'

const app = createHttpApp({
  defaultHeaders: { ...securityHeaders(), 'x-app': 'orders' },
})
```

They are sent with errors too, and with the `404` for an unknown route. They are read once, when the app is created: changing the object later has no effect.

A handler changes them like any other header, with [`setHeader()`, `setHeaders()` or `removeHeader()`](./composables/response#headers). An answer that you write to the [raw response](./streaming#raw-response) does not have them.

## Security headers

| Header | Default | Option |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'` | `contentSecurityPolicy` |
| `Cross-Origin-Opener-Policy` | `same-origin` | `crossOriginOpenerPolicy` |
| `Cross-Origin-Resource-Policy` | `same-origin` | `crossOriginResourcePolicy` |
| `Referrer-Policy` | `no-referrer` | `referrerPolicy` |
| `X-Content-Type-Options` | `nosniff` | `xContentTypeOptions` |
| `X-Frame-Options` | `SAMEORIGIN` | `xFrameOptions` |
| `Strict-Transport-Security` | not sent | `strictTransportSecurity` |

An option takes the value of the header, or `false` to leave the header out:

```ts
import { createHttpApp, securityHeaders, useResponse } from '@wooksjs/event-http'

const app = createHttpApp({
  defaultHeaders: securityHeaders({
    contentSecurityPolicy: false,
    referrerPolicy: 'strict-origin-when-cross-origin',
  }),
})

// one page with rules of its own
app.get('/report', () => {
  useResponse()
    .setHeader('content-security-policy', "default-src 'self' cdn.example.com")
    .setContentType('text/html; charset=utf-8')
  return '<script src="https://cdn.example.com/chart.js"></script>'
})
```

::: warning HTTPS only
`Strict-Transport-Security` tells browsers to use nothing but HTTPS for your site, for as long as `max-age` says. If a part of the site has no HTTPS, visitors cannot open it any more. When you are sure, turn it on:

```ts
import { securityHeaders } from '@wooksjs/event-http'

securityHeaders({ strictTransportSecurity: 'max-age=31536000; includeSubDomains' })
```
:::

## CORS

A page on another origin may read your answers only if they have `Access-Control-Allow-Origin`. Before a request that is not a simple one, for example with a JSON body or an `Authorization` header, the browser also asks with `OPTIONS`. Nothing answers this for you, so add a route:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp({
  defaultHeaders: { 'access-control-allow-origin': 'https://shop.example.com' },
})

app.options('/*?', () => {
  useResponse().setHeaders({
    'access-control-allow-methods': 'GET, POST, PUT, DELETE',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '600', // the browser asks again after 10 minutes
  })
})

app.put('/orders/:id', () => ({ saved: true }))
```

With the origin in `defaultHeaders`, the page can read error answers too.

For a single route that anybody may read, `enableCors()` sets the header to `*`, or to the origin that you pass. It sets only this one header.

### Several origins

The header can name only one origin. Compare the `Origin` of the request with your list:

```ts
import { createHttpApp, useHeaders, useResponse } from '@wooksjs/event-http'

const allowed = new Set(['https://shop.example.com', 'https://admin.example.com'])

function cors() {
  const { origin } = useHeaders()
  const response = useResponse().vary('Origin')
  if (origin && allowed.has(origin)) {
    response.enableCors(origin).setHeader('access-control-allow-credentials', 'true')
  }
  return response
}

const app = createHttpApp()

app.options('/*?', () => {
  cors().setHeaders({
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type',
  })
})

app.get('/account', () => {
  cors()
  return { name: 'Ada' }
})
```

`Access-Control-Allow-Credentials` lets the page send cookies. Browsers accept it only together with one named origin, not with `*`.

::: danger
Never send back every `Origin` that comes in together with `Access-Control-Allow-Credentials`: any site could then read the data of your logged-in users.
:::

## Next

- [Cookies](./cookies): `sameSite` decides whether other sites can send them
- [Caching and `Vary`](./caching#vary)
