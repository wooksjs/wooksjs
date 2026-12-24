# Handle Messages

`ws.onMessage(event, path, handler)` adds a handler for one kind of message. The client gives the event and the path with each message, and Wooks finds the handler.

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useRouteParams, useWsMessage, WsError } from '@wooksjs/event-ws'

const notes = new Map<string, string>()

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

ws.onMessage('write', '/notes/:id', () => {
  const { id } = useRouteParams<{ id: string }>().params
  const { data } = useWsMessage<{ text: string }>()
  if (typeof data?.text !== 'string') throw new WsError(400, 'text is missing')
  notes.set(id, data.text)
  return { saved: true }
})

ws.onMessage('read', '/notes/:id', () => notes.get(useRouteParams<{ id: string }>().get('id')))

http.listen(3000)
```

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws')

client.onOpen(async () => {
  console.log(await client.call('write', '/notes/7', { text: 'Buy milk' })) // { saved: true }
  console.log(await client.call('read', '/notes/7')) // Buy milk
})
```

The event is any word you like. Paths have the same patterns as [HTTP routes](/webapp/routing). A client reaches only what you have added with `onMessage()`: a message `GET /users` does not arrive at the HTTP route of this name.

::: warning Check the data
The type in `useWsMessage<T>()` is not checked at run time, and `data` is `undefined` if the client sent none. Check what matters before you use it.
:::

## What the client gets

| The handler | The client that used `call()` gets |
|---|---|
| returns a value | the value, sent as JSON |
| returns nothing | `null` |
| throws `new WsError(409, 'Name is taken')` | an error with this code and message |
| throws any other error | `500 Internal Error`. The real error is only in your log |
| does not exist | `404 Not found` |

`WsError` takes a number and a text. Use the numbers of HTTP: 400, 403, 404, 409. Throw it: a `WsError` that you return is sent as an ordinary value.

A client that used `send()` did not ask for a reply. It gets nothing, not even an error, and a `WsError` is not logged either.

Handlers may be `async`. The next message does not wait for them, so replies can arrive in another order than the messages. If several handlers have the same event and path, the next one runs only if the one before it throws. Only the error of the last one is reported and logged.

## Send more than one answer

`useWsConnection().send()` sends a push to the client of the current message, as often as you like:

```ts
import { setTimeout as sleep } from 'node:timers/promises'
import { createWsApp, useWsConnection } from '@wooksjs/event-ws'

const ws = createWsApp()

ws.onMessage('import', '/orders', async () => {
  const { send } = useWsConnection()
  for (const percent of [25, 50, 75]) {
    await sleep(100) // the real work
    send('progress', '/orders', { percent })
  }
  return { done: true }
})
```

The client listens with `client.on('progress', '/orders', …)`. If it has left, `send()` does nothing.

## Use the HTTP request

A connection begins as an HTTP request, and its data stays available. In every message you can call `useHeaders()`, `useCookies()`, `useAuthorization()`, `useUrlParams()` and `useRequest()` of `@wooksjs/event-http`:

```ts
import { createHttpApp, useCookies, useUrlParams } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

// ws://localhost:3000/ws?lang=de
ws.onMessage('ask', '/me', () => ({
  session: useCookies().getCookie('sid'),
  language: useUrlParams().params().get('lang'),
}))
```

They show the request as it was when the client connected. A cookie that is set later is not in it. There is no HTTP answer any more, so `useResponse()` is `undefined`.

They need a connection that came through `http.upgrade()`. In an app [without an HTTP app](./connections#without-an-http-app) they throw.

## Keep data for a connection {#currentconnection}

A message is a [child event](/wooks/child-events) of its connection. `currentConnection()` is the context of the connection, a place for data that all its messages share:

```ts
import { key } from '@wooksjs/event-core'
import { createWsApp, currentConnection, useWsMessage, WsError } from '@wooksjs/event-ws'

const nickname = key<string>('nickname')

const ws = createWsApp()

ws.onMessage('rename', '/me', () => {
  const { data } = useWsMessage<{ name: string }>()
  currentConnection().set(nickname, String(data?.name))
})

ws.onMessage('whoami', '/me', () => {
  if (!currentConnection().has(nickname)) throw new WsError(409, 'Choose a name first')
  return currentConnection().get(nickname)
})
```

This needs `npm install @wooksjs/event-core`. The data is gone when the connection is closed.

[Your own composables](/wooks/custom-composables) share their results in the same way: one that you have called in the upgrade route or in `onConnect` is not calculated again for each message.

To read the parameters of the upgrade route, such as `http.upgrade('/teams/:team', …)`, ask for those of the connection: `useRouteParams(currentConnection())`.

## Next

- [Rooms and broadcasting](./rooms): send to other clients.
- [Log in users](./login): who may connect, and from which page.
- [Wire protocol](./protocol): what is sent, byte limits, other formats.
