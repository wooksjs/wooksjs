# Client

`@wooksjs/ws-client` connects a page or a Node.js program to your server. It has no dependencies.

```bash
npm install @wooksjs/ws-client
```

```ts
import { createWsClient } from '@wooksjs/ws-client'

const room = '/chat/general'
const client = createWsClient('ws://localhost:3000/ws', { reconnect: true })

client.on<{ text: string }>('said', room, ({ data }) => {
  console.log(data.text)
})

client.onOpen(async () => {
  try {
    await client.call('join', room) // after every reconnect too
  } catch (error) {
    console.error('Could not join', error)
  }
})

export function say(text: string) {
  return client.call('say', room, { text })
}
```

The address is the [upgrade route](./connections) of the server. The path in each call is that of the [message handler](./handlers). On a page that is loaded over HTTPS, use `wss://`.

::: details Node.js before version 22
There is no `WebSocket` in these versions. Take the one of the package `ws`:

```ts
import { WebSocket } from 'ws'
import { createWsClient } from '@wooksjs/ws-client'

globalThis.WebSocket ??= WebSocket as never

const client = createWsClient('ws://localhost:3000/ws')
```
:::

## Send and wait

`call(event, path, data?)` sends a message and gives you what the handler returns:

```ts
import { createWsClient, WsClientError } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws')

export async function rename(name: string) {
  try {
    const { saved } = await client.call<{ saved: boolean }>('rename', '/me', { name })
    return saved
  } catch (error) {
    if (error instanceof WsClientError && error.code === 409) return false // the name is taken
    throw error
  }
}
```

It rejects with a `WsClientError`, which has a `code` and a `message`:

| `code` | Reason |
|---|---|
| `503` | there is no connection, or it was lost or closed while waiting |
| `408` | no reply in time: 10 seconds, or `rpcTimeout` in milliseconds. The handler may have run anyway |
| any other | the [error](./handlers#what-the-client-gets) of the handler. `404`: no handler fits |

If `data` cannot be turned into JSON, it rejects with the error of `JSON.stringify()`.

::: warning Wait for `onOpen`
`createWsClient()` returns before the connection is there, and `call()` never waits for it: it fails at once with `503 Not connected`. Make the first call in `onOpen`.
:::

## Send without waiting

`send(event, path, data?)` returns nothing, and you do not learn about an error. Without a connection, the message is lost. With `reconnect` it waits until there is one.

## Listen

`on(event, path, handler)` runs the handler for each push of the server. The handler gets `{ event, path, params, data }`. `params` are the parameters of the path that the server has found, `{}` if there are none.

A path that ends with `*` stands for all paths that begin like this:

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws')

const stop = client.on<{ text: string }>('said', '/chat/*', ({ params, data }) => {
  console.log(`${params.room}: ${data.text}`)
})

// later
stop()
```

All handlers that fit are called, those with `*` and those without.

`on()` only listens. It does not tell the server anything: to get the messages of a room, the client must [join](./rooms) or [subscribe](./reconnect#subscribe).

## Know the state of the connection

| Method | The handler runs |
|---|---|
| `onOpen(() => …)` | when the connection is open, also after each reconnect |
| `onClose((code, reason) => …)` | each time a connection ends or could not be opened |
| `onError((event) => …)` | when the browser reports an error. It does not tell the cause |
| `onReconnect((attempt) => …)` | before each new try. `attempt` begins at 1 |

You can add several handlers. Each method returns a function that removes the handler.

If the server refuses the client, `onClose` gets the code `1006` without a reason. A code such as `1008` comes from the server, see [Accept and close connections](./connections).

## Close

`client.close()` ends the connection for good. Calls that wait are rejected with `503`, and messages that wait to be sent are dropped. To connect again, create a new client.

## Reconnection

With `reconnect: true`, the client connects again by itself after a loss. The waiting times and what you have to do again are on the page [Reconnect and subscribe](./reconnect).

## Next

- [Reconnect and subscribe](./reconnect)
- [Log in users](./login): connect as a logged-in user.
- [All options](./api#createwsclient)
