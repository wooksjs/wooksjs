# Call Routes in Process

`app.request()` calls a route of your app without the network: from another handler, while a page is rendered on the server, or in a test. The request goes through the router, the composables and the error handling like any other.

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.get('/orders/:id', () => ({ id: useRouteParams<{ id: string }>().get('id') }))
app.post('/orders', async () => useBody().parseBody())

const found = await app.request('/orders/7')
console.log(found?.status, await found?.json()) // 200 { id: '7' }

const created = await app.request('/orders', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ product: 'Lamp' }),
})
console.log(created?.status) // 201
```

It takes what `fetch` takes, and a path is enough as the address. The app does not have to listen.

If you already have a `Request`, use `app.fetch(request)`. It also connects Wooks to [Bun and Deno](./custom-server#bun-and-deno).

## No route: `null` {#unmatched-routes}

Both return `null` when no route matches. So you can tell a missing route from a route that answers `404`:

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()

const response = await app.request('/unknown')
if (!response) console.log('There is no such route')
else if (response.status === 404) console.log('The route found nothing')
```

Nothing has run then: no event starts, `onNotFound` is not called, and the body of a `Request` is still unread, so you can send it elsewhere.

## Inside a handler: the same user {#ssr-header-forwarding}

Called while another request is handled, the inner request acts for the same user:

```ts
import { createHttpApp, useAuthorization, useResponse } from '@wooksjs/event-http'
import { findUserByToken } from './orders.ts'

const app = createHttpApp()

app.get('/api/me', async () => {
  const user = await findUserByToken(useAuthorization().credentials() ?? '')
  return { name: user?.name ?? 'guest' }
})

app.get('/dashboard', async () => {
  const response = await app.request('/api/me') // has the Authorization header of the page request
  const { name } = (await response!.json()) as { name: string }
  useResponse().setContentType('text/html; charset=utf-8')
  return `<h1>Hello ${name}</h1>`
})
```

It takes over:

- the headers `authorization`, `cookie`, `accept-language`, `x-forwarded-for` and `x-request-id`. A header that you set in the call wins;
- the client: `getIp()`, `protocol()` and `host()` give the same as outside;
- the [locale](./locale).

Everything else is its own: route parameters, address, body, status, headers. A `404` inside does not change the outer answer. What your composables have found out is not shared either: `useUser()` runs again in the inner request.

### Cookies go to the browser {#cookie-propagation}

Cookies that the inner route sets are added to the outer answer. So a call that renews a session works while a page is rendered.

### Choose the headers

```ts
import { createHttpApp, DEFAULT_FORWARD_HEADERS } from '@wooksjs/event-http'

const app = createHttpApp({
  forwardHeaders: [...DEFAULT_FORWARD_HEADERS, 'x-tenant'],
})
```

::: warning Your list replaces the default one
With `forwardHeaders: ['x-tenant']` alone, the inner request has no login any more. `false` takes over no headers at all.
:::

## The answer

You get a normal `Response`. This differs from an answer that came over the network:

::: warning `json()` gives the object of the handler
If the handler returned an object, `json()` gives you this same object, not a copy.

- What JSON would change is unchanged: a `Date` is still a `Date`, a field with `undefined` is there, `toJSON()` was not applied. A real client gets something else.
- If you change the object, you change it for everybody who has it, for example a cache.

`JSON.parse(await response.text())` gives what a real client gets.
:::

- An answer that cannot be sent makes the call **reject**, for example an object with a `BigInt` or a header with an invalid value. Over the network this is a `500`.
- Redirects are not followed: you get the `3xx` with its `Location`.
- The body is never [compressed](./compression).
- What a handler writes to the [raw response](./streaming#raw-response) is in the answer too.
- For `onClose()`, see [When the response is over](./streaming#when-the-response-is-over). If you do not want a streamed body, cancel it with `response.body?.cancel()`, or the stream stays open.

## Large bodies

The body of the request is read into memory before the handler runs. `file()`, `parts()` and `bodyStream()` work, but they save no memory here. The [body limits](./body-limits) apply, except the one for time.

## Pages outside of Wooks

<a id="getservercb-onnomatch"></a><a id="ssr-without-dispatch-withhttpcontext"></a>If another server renders the page, for example the one of Vite, there is no outer request to take the user from. [`withHttpContext()`](./custom-server#render-pages) makes one. [`getServerCb(onNoMatch)`](./custom-server#getservercb-onnomatch) passes requests without a route on to that server.

## Next

- [Testing](./testing)
- [Your own server, Vite and SSR](./custom-server)
- [Give a child event its own body](./child-body): run a handler without a new request
