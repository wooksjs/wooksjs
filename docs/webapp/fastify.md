# Fastify

Add Wooks routes to a [Fastify](https://fastify.dev) app. This page has only what is special for Fastify. Read [Inside Express, Fastify or h3](./integrations/) first: options, WebSockets and tests are explained there.

```bash
npm install @wooksjs/fastify-adapter @wooksjs/event-core @wooksjs/event-http wooks fastify @fastify/cors
```

```ts
import cors from '@fastify/cors'
import Fastify from 'fastify'
import { WooksFastify } from '@wooksjs/fastify-adapter'

const app = Fastify()
await app.register(cors, { origin: true }) // for the routes of Wooks too

const wooks = new WooksFastify(app)
wooks.get('/api/orders', () => [{ id: 7, product: 'Lamp' }])

app.post('/legacy', (request) => ({ received: request.body }))

await wooks.listen({ port: 3000 })
```

## How they work together

`new WooksFastify(app)` adds an `onRequest` hook. If both have a route for a path, Wooks answers.

- **Plugins that set headers**, for example for CORS, come before `new WooksFastify(app)`, with `await`. Only then are their headers part of the answers of Wooks.
- **Hooks after that do not run** for Wooks routes: other `onRequest` hooks that are added later, `preHandler`, `onSend` and so on. Only `onResponse` does. So a login that is checked in a `preHandler` hook does not protect a Wooks route.
- **Routes of Fastify keep everything**: body parsers, validation, hooks.
- **Use the app itself**, not the instance inside a plugin. In a plugin, the hook sees only the routes of that plugin, and the routes of Wooks are never found.

With `raise404: true` or `onNotFound`, Wooks answers when neither has a route. Routes of Fastify still work.

## Start and stop

`wooks.listen()` takes the options of `app.listen()`. You can also call `app.listen()` and `app.close()` yourself: WebSockets work with both.

`app.inject('/api/orders')` reaches Wooks routes too. So tests that use it go on working.

## Next

- [Read the request](./composables/request)
- [Source code and issues](https://github.com/wooksjs/fastify-adapter)
