# Express

Add Wooks routes to an [Express](https://expressjs.com) app. This page has only what is special for Express. Read [Inside Express, Fastify or h3](./integrations/) first: options, WebSockets and tests are explained there.

```bash
npm install @wooksjs/express-adapter @wooksjs/event-core @wooksjs/event-http wooks express cors
```

```ts
import cors from 'cors'
import express from 'express'
import { WooksExpress } from '@wooksjs/express-adapter'

const app = express()
app.use(cors()) // for the routes of Wooks too

const wooks = new WooksExpress(app)
wooks.get('/api/orders', () => [{ id: 7, product: 'Lamp' }])

app.post('/legacy', express.json(), (req, res) => {
  res.json({ received: req.body })
})

await wooks.listen(3000)
```

## The order matters

`new WooksExpress(app)` adds Wooks as a middleware at this place:

- Middleware and routes of Express **before** it come first. If both have a route for a path, the first one answers.
- Middleware **after** it runs only for requests that Wooks passes on.

::: warning Create it before `express.json()`
A body parser that runs first reads the body, and `useBody()` and `rawBody()` find nothing. A warning in the log tells you when that happens. Put `app.use(express.json())` after `new WooksExpress(app)`, or give the parser to single routes, as above.
:::

With `raise404: true` or `onNotFound`, Wooks passes nothing on: routes of Express after it are never reached.

## Start the app yourself

`wooks.listen()` takes the arguments of `app.listen()`. If you call `app.listen()` yourself, connect WebSockets and stop the server yourself too:

```ts
import express from 'express'
import { WooksExpress } from '@wooksjs/express-adapter'

const app = express()
const wooks = new WooksExpress(app)

const server = app.listen(3000)
server.on('upgrade', wooks.getUpgradeCb()) // only with WebSockets, after createWsApp()
process.on('SIGTERM', () => server.close())
```

## Next

- [Read the request](./composables/request)
- [Source code and issues](https://github.com/wooksjs/express-adapter)
