# Logging

`useLogger()` gives you the logger of the current event. You can call it in a handler and in every function the handler calls. The text you pass is the topic: it tells where a message comes from.

```ts
import { createHttpApp, useLogger } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders/:id', () => {
  useLogger('orders').info('Reading an order')
  return { id: 1 }
})

app.listen(3000, () => app.getLogger('app').info('Server is up'))
```

```text
2026-12-24 19:23:15 app › Server is up
2026-12-24 19:23:20 orders › Reading an order
```

Outside of events, use `app.getLogger('topic')`. All adapters have it.

## Levels

A logger has a method for each level, from the most to the least important:

| Method | `fatal` | `error` | `warn` | `log` | `info` | `debug` | `trace` |
|---|---|---|---|---|---|---|---|
| Level | 0 | 1 | 2 | 3 | 4 | 5 | 6 |

The setting `level` is the last one that is written. The default logger has level `4`, so you see everything except `debug` and `trace`.

The type of `useLogger()` has only `error`, `warn`, `info` and `debug`, because every logger has these.

## Change the level or the output

```bash
npm install @prostojs/logger
```

```ts
import { stripVTControlCharacters } from 'node:util'
import { ProstoLogger } from '@prostojs/logger'
import { createHttpApp } from '@wooksjs/event-http'

const plain = (_key: string, value: unknown) =>
  typeof value === 'string' ? stripVTControlCharacters(value) : value

const logger = new ProstoLogger(
  {
    level: 2, // only fatal, error and warn
    transports: [(message) => console.log(JSON.stringify(message, plain))],
  },
  'shop', // the topic of messages that have none
)

const app = createHttpApp({ logger })
```

A transport is a function that gets each message and writes it somewhere. This one writes a line of JSON, as most log services expect. `plain` removes the colours that Wooks uses in its own messages.

```json
{"topic":"orders","level":2,"type":"warn","messages":["Stock is low"],"timestamp":"2026-12-24T19:23:15.128Z"}
```

If you log an `Error` with a stack, its lines are in the field `stack`.

For the usual coloured output with another level, use the transport `createConsoleTransort({ format: coloredConsole })` from the same package. The name really is spelled like this. A `ProstoLogger` without a transport writes nothing.

### Use another logger

`logger` can be any object with the methods `error`, `warn`, `log`, `info`, `debug` and `trace`, such as `console`. Topics are lost. Only `useLogger('topic')` keeps them, if the object has a method `createTopic(name)` that returns a logger.

## More than one app

The logger of `useLogger()` belongs to the [router](/wooks/shared-router), which several apps may share. The option `logger` of an app sets it only if this app is the first one. So with several apps, or with a `Wooks` of your own, set the logger there:

```ts
import { ProstoLogger } from '@prostojs/logger'
import { createHttpApp } from '@wooksjs/event-http'
import { createWfApp } from '@wooksjs/event-wf'
import { Wooks } from 'wooks'

const logger = new ProstoLogger({ level: 4, transports: [(m) => console.log(m.type, ...m.messages)] })

const wooks = new Wooks({ logger })
const http = createHttpApp({}, wooks)
const workflows = createWfApp({}, wooks)
```

Now everything goes to `logger`: `useLogger()`, `app.getLogger()` and the messages of all apps.

::: warning The option of the app is not enough here
With `createHttpApp({ logger }, new Wooks())`, only the messages of the HTTP app itself go to your logger. `useLogger()` still writes to the console.
:::

## Messages of Wooks

The ones you are most likely to see:

| Level | Message | When |
|---|---|---|
| `error` | `Uncaught route handler exception: GET /orders` | a handler threw something that is not an `HttpError`. The error is the second argument |
| `error` | `Stream error` | a [stream](/webapp/streaming) that a handler returned has failed |
| `error` | `Failed to send the response` | an answer has an [invalid header or cookie](/webapp/errors#unexpected-errors) |
| `error` | `Upgrade handler error: GET /ws` | the same in a route for WebSocket connections |
| `error` | `Uncaught WS handler error:` | the same in a WebSocket handler |
| `error` | `Workflow cleanup failed` | a [cleanup of a workflow](/wf/observe) threw |
| `warn` | `Route "…" is already registered by another app …` | see [Several apps in one process](/wooks/shared-router#the-warning) |
| `warn` | `WF step "…" registered more than once …` | see [Steps](/wf/steps) |
| `debug` | `404 Not found: GET /nope` | no route matched |

The messages about requests contain the path without the query, because a query may hold tokens. The path itself is written as it came, so do not put secrets into it.

A command-line app writes results and errors of commands directly to the terminal, not to the logger.
