# Your Own Server, Vite and SSR

`app.listen(3000)` starts a plain HTTP server of Node.js. If you need another one, take the request handler of the app and put it where you like:

```ts
import { createServer } from 'node:http'
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()
app.get('/health', () => 'ok')

const server = createServer(app.getServerCb())
app.attachServer(server) // now app.close() can stop it
server.listen(3000)
```

`getServerCb()` gives a normal `(req, res)` function. It also fits into anything else that takes one, such as a test library or a serverless platform for Node.js.

| Method | |
|---|---|
| `attachServer(server)` | tells the app about your server. `listen()` does it for you |
| `getServer()` | the server, or `undefined` if there is none yet |
| `close()` | takes no more connections and resolves when the running requests are answered |

To use Wooks in an Express, Fastify or h3 app, take the [adapter](./integrations/) for it.

## HTTPS

```ts
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()

const server = createServer(
  { key: readFileSync('key.pem'), cert: readFileSync('cert.pem') },
  app.getServerCb(),
)
app.attachServer(server)
server.listen(443)
```

Usually a proxy in front of the app does this for you: see [Behind a proxy](./proxy-trust).

## WebSockets

`listen()` connects WebSockets by itself. With a server of your own you do it, after `createWsApp()`:

```ts
import { createServer } from 'node:http'
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'

const app = createHttpApp()
const ws = createWsApp(app)
app.upgrade('/ws', () => ws.upgrade())

const server = createServer(app.getServerCb())
server.on('upgrade', app.getUpgradeCb())
app.attachServer(server)
server.listen(3000)
```

To stop, call `ws.close()` before `await app.close()`: an open WebSocket keeps the server running.

`app.hasUpgradeHandler()` tells whether the app has WebSockets at all. More: [WebSocket](/wsapp/).

## Pass on what has no route {#getservercb-onnomatch}

Pass a function to `getServerCb()`, and it gets every request that no route matches. With it you put Wooks in front of another server. This is the development server of [Vite](https://vite.dev), in the folder with your `index.html`:

```ts
import { createServer } from 'node:http'
import { createHttpApp } from '@wooksjs/event-http'
import { createServer as createVite } from 'vite'

const app = createHttpApp()
app.get('/api/orders', () => [{ id: 1 }])

const vite = await createVite({ server: { middlewareMode: true } })

const server = createServer(
  app.getServerCb((req, res) => vite.middlewares(req, res)),
)
app.attachServer(server)
server.listen(3000)
```

`/api/orders` is answered by Wooks, the page and its scripts by Vite. In production, send the files that `vite build` has made with [`serveFile()`](./static#a-site-with-a-start-page).

- `onNotFound` is not called: your function takes its place.
- To stop, call `await vite.close()` too, or the process goes on running.
- A request that is passed on never becomes an event of Wooks. In your function, use `req` and `res`: composables throw there, no `404` is made, and [tracing](/wooks/observability) does not see it.

## Render pages on the server {#render-pages}

A page that is rendered on the server often calls your own routes with [`app.request()`](./fetch). These calls should act for the visitor, but in the function for unmatched requests there is no event to take the login from. `withHttpContext()` makes one of `req` and `res`, without calling a route:

```ts
import { createServer } from 'node:http'
import { createHttpApp, useCookies } from '@wooksjs/event-http'

const app = createHttpApp()
app.get('/api/me', () => ({ session: useCookies().getCookie('session') }))

async function render(url: string) {
  const me = await app.request('/api/me') // has the cookies of the visitor
  return `<p>${url}: ${JSON.stringify(await me!.json())}</p>` // your renderer
}

const server = createServer(
  app.getServerCb(async (req, res) => {
    try {
      const { result, response } = await app.withHttpContext(req, res, () => render(req.url!))
      for (const cookie of response.getSetCookieStrings()) res.appendHeader('set-cookie', cookie)
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(result)
    } catch (error) {
      console.error(error)
      res.writeHead(500).end('Something went wrong')
    }
  }),
)
app.attachServer(server)
server.listen(3000)
```

- Inside, composables read the real request. `useRouteParams()` is empty.
- **You send the answer.** Wooks writes nothing to `res`. The status, headers and cookies that were set inside are in `response`, and you copy what you need. `getSetCookieStrings()` gives the cookies, also those of the routes that were called. `headers()` gives the headers, with the [default and security headers](./headers) of the app: without copying them, your page has none.
- **Catch errors**, as above. Wooks does not answer an error in this function, and an error that nobody catches stops the process.
- To use it together with Vite, create Vite with `appType: 'custom'`, let `vite.middlewares(req, res, next)` answer the files, and render in `next`.

In an app with Moost, its [Vite plugin](https://moost.org/webapp/vite) does all of this: the development server, the build, and [pages rendered on the server](https://moost.org/webapp/ssr).

## Bun and Deno

`app.listen()` works in both. If you want to use the server of the runtime instead, it gives you a `Request` and takes a `Response`. That is [`app.fetch()`](./fetch):

::: code-group

```ts [Bun]
Bun.serve({
  port: 3000,
  fetch: async (request, server) =>
    (await app.fetch(request, { remoteAddress: server.requestIP(request)?.address })) ??
    new Response('Not found', { status: 404 }),
})
```

```ts [Deno]
Deno.serve(
  { port: 3000 },
  async (request, info) =>
    (await app.fetch(request, { remoteAddress: info.remoteAddr.hostname })) ??
    new Response('Not found', { status: 404 }),
)
```

:::

- `fetch()` gives `null` when no route matches.
- A `Request` does not say who sent it, so pass the address on. Without it `getIp()` is `''`: see [Requests without a connection](./proxy-trust#programmatic-fetch).
- Whether the connection is HTTPS is taken from the address of the request. If that is wrong, add `encrypted: true`.
- The body is read into memory before the handler runs, so this is not the way for large uploads.
- WebSockets do not go through `fetch()`.

## Next

- [Call routes in process](./fetch)
- [Inside Express, Fastify or h3](./integrations/)
