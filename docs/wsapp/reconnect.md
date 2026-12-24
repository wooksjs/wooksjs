# Reconnect and Subscribe

With `reconnect` the [client](./client) connects again when the connection is lost, or could not be opened at all:

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws', {
  reconnect: { enabled: true, maxRetries: 20, maxDelay: 10_000 },
})

client.onClose(() => console.log('Offline'))
client.onReconnect((attempt) => console.log(`Try ${attempt}`))
client.onOpen(() => console.log('Online'))
```

`reconnect: true` uses the defaults:

| Option | Default | Meaning |
|---|---|---|
| `enabled` | required | `false`: no reconnect |
| `baseDelay` | `1000` | milliseconds before the first try |
| `backoff` | `'exponential'` | the wait doubles with each try: 1, 2, 4, 8 seconds. `'linear'`: 1, 2, 3, 4 seconds |
| `maxDelay` | `30000` | the longest wait, in milliseconds |
| `maxRetries` | no limit | tries without success, then the client gives up without an event, and messages of `send()` are never sent. To try again, create a new one |

After a successful connection, counting begins again.

## What to do again

The server knows nothing of the old connection: a new one is in no room and has none of its [data](./handlers#currentconnection). When the new connection is open, the client does this, in this order:

1. It sends the messages that you have given to `send()` in the meantime.
2. It repeats every `subscribe()`.
3. It runs your `onOpen` handlers.

So join rooms in `onOpen`, or use `subscribe()`. A message that waited is sent **before** you have joined again. If the server accepts it only from members, use `call()` after `onOpen` instead of `send()`.

What others sent to a room in the meantime is lost for this client. Load it over HTTP if it matters.

A `call()` never waits for a connection. One that was waiting for its reply when the connection broke is rejected with `503`. You cannot know whether the handler ran.

The client does not check whether the server is still there. If the network disappears without a sign, the connection can seem open for minutes. In this time `call()` fails with `408`, and what you give to `send()` is lost. For a message that must arrive, use `call()`.

::: warning Errors in `onOpen`
A `call()` in `onOpen` can fail, for example when the connection breaks again. Catch the error: in Node.js an unhandled rejection ends the program.
:::

## Subscribe

`subscribe(path, data?)` is a `call()` that the client repeats after each reconnect. It sends the event `subscribe`, and later `unsubscribe`. The server needs a handler for both:

```ts
// server.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsRooms } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

ws.onMessage('subscribe', '/orders/:id', () => {
  useWsRooms().join()
})

ws.onMessage('unsubscribe', '/orders/:id', () => {
  useWsRooms().leave()
})

http.listen(3000)
```

```ts
// client.ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws', { reconnect: true })
await new Promise<void>((resolve) => client.onOpen(resolve))

client.on('shipped', '/orders/7', () => console.log('It is on its way'))
const unsubscribe = await client.subscribe('/orders/7')

// later
unsubscribe()
```

- `subscribe()` rejects like `call()`: with `503` without a connection, with `404` if the server has no handler. A subscription that failed is not repeated.
- Several parts of a page can subscribe to the same path. Each gets its own function to unsubscribe, and the server hears `unsubscribe` only after the last one.
- After a reconnect, the client sends the `data` of the last successful `subscribe()` for this path.
- You do not learn when a repeated subscription is refused, for example because a right was taken away. It is tried again at the next reconnect.

## When the server says no

The client also tries again when the server refuses or closes the connection on purpose. After a logout that makes no sense. Look at the code:

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('wss://chat.example.com/ws', { reconnect: true })

client.onClose((code) => {
  if (code === 1008) client.close() // for example "Logged out": do not try again
})
```

A connection that is refused in the [upgrade route](./connections#refuse-a-connection) has the code `1006`, the same as a lost network. To tell them apart, ask your server over HTTP whether the user is still logged in.

## Next

- [Client](./client)
- [Close connections at logout](./login#close-connections-at-logout)
