# Testing

You can test whole requests with `app.request()`, and a single composable with `prepareTestHttpContext()`. Neither needs a server or a port. The examples use Vitest:

```bash
npm install wooks
npm install -D vitest
```

## Whole requests

Keep the app and `listen()` in separate files, so that a test can import the app without starting it:

```ts
// app.ts
import { createHttpApp, HttpError, useAuthorization, useRouteParams } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'
import { Wooks } from 'wooks'

export function createApp() {
  const app = createHttpApp({}, new Wooks())

  app.get('/orders/:id', () => {
    const { id } = useRouteParams<{ id: string }>().params
    if (id !== '7') throw new HttpError(404, `Order ${id} not found`)
    return { id, due: new Date(0) }
  })

  app.post('/orders', async () => {
    if (!useAuthorization().is('bearer')) throw new HttpError(401, 'Log in first')
    return useBody().parseBody()
  })
  return app
}
```

```ts
// app.spec.ts
import { expect, it } from 'vitest'
import { createApp } from './app.ts'

const app = createApp()

it('gives an order', async () => {
  const response = await app.request('/orders/7')
  expect(response?.status).toBe(200)
  expect(JSON.parse(await response!.text())).toEqual({ id: '7', due: '1970-01-01T00:00:00.000Z' })
})

it('creates an order', async () => {
  const response = await app.request('/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test' },
    body: JSON.stringify({ product: 'Lamp' }),
  })
  expect(response?.status).toBe(201)
})

it('tells what is missing', async () => {
  const response = await app.request('/orders/8')
  expect(response?.status).toBe(404)
  expect(await response!.json()).toMatchObject({ message: 'Order 8 not found' })
  expect(await app.request('/unknown')).toBeNull() // no route
})
```

- **Compare the text of the answer**, as in the first test, if its format matters. `json()` gives the handler's own object, in which a `Date` is still a `Date`: see [The answer](./fetch#the-answer).
- Cookies are in `response.headers.getSetCookie()`.
- Calls between routes work too: [headers and cookies are passed on](./fetch#ssr-header-forwarding) as in the running app.

### One router per app

::: warning
Apps that you create without a `Wooks` of their own share one router. In a test the route of an earlier app would answer, with only a warning in the log.
:::

`new Wooks()` as the second argument, as above, gives each app its own. It takes the [router options](./routing#router-options); the option `router` of `createHttpApp()` has no effect then. If you cannot change how the app is created, [start fresh before each test](/wooks/shared-router#start-fresh-in-tests).

## One composable

`prepareTestHttpContext()` makes a request without an app and gives you a function that runs your code in it:

```ts
// tenant.spec.ts
import { HttpError, prepareTestHttpContext } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'
import { expect, it } from 'vitest'
import { useTenant } from './tenant.ts'

it('reads the tenant', () => {
  const run = prepareTestHttpContext({ url: '/price', headers: { 'x-tenant': 'test-1' } })
  run(() => expect(useTenant()).toEqual({ id: 'test-1', isTest: true }))
})

it('refuses a request without a tenant', () => {
  const run = prepareTestHttpContext({ url: '/price' })
  expect(() => run(() => useTenant())).toThrow(HttpError)
})

it('reads a body', async () => {
  const run = prepareTestHttpContext({
    url: '/orders',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    rawBody: '{"product":"Lamp"}',
  })
  await run(async () => {
    expect(await useBody().parseBody()).toEqual({ product: 'Lamp' })
  })
})
```

`useTenant()` is the composable of [Write your own composables](/wooks/custom-composables#the-first-one).

::: warning Wait for the result
`run()` returns what your function returns. If that is a promise, write `await run(…)`. Otherwise the test is over before the `expect` runs, and it passes whatever happens.
:::

| Option | Default | |
|---|---|---|
| `url` | required | the path with its query |
| `method` | `'GET'` | |
| `headers` | none | write the names in lower case |
| `params` | none | what `useRouteParams()` gives. Without it, `useRouteParams()` throws |
| `rawBody` | none | the body, a string or a `Buffer` |
| `requestLimits` | the defaults | the [body limits](./body-limits) |
| `defaultHeaders` | none | headers that the response has from the start |

No route runs, nothing is sent, and the options of your app do not apply, for example `trustProxy` or `resolveLocale`. `useResponse()` works, so you can check the status and the headers that your code sets, but [`onClose()`](./streaming#when-the-response-is-over) is never called.

## What needs a real server

In both ways there is no connection. So `getIp()` is `''`, answers are not compressed, and the time limit for bodies does not apply. For these, listen on a free port:

```ts
// server.spec.ts
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { createApp } from './app.ts'

it('answers over the network', async () => {
  const app = createApp()
  await app.listen(0) // 0: any free port
  const { port } = app.getServer()!.address() as AddressInfo
  const response = await fetch(`http://localhost:${port}/orders/7`)
  expect(response.status).toBe(200)
  await app.close()
})
```

## Next

- [Call routes in process](./fetch)
- [Test a workflow](/wf/testing)
