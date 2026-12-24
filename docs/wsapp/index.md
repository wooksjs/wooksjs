# WebSocket

With `@wooksjs/event-ws` your server keeps a connection to each client open, and both sides can send at any time: a chat, live prices, a page that several people edit. You write a function for each kind of message, as you write one for each HTTP route.

```ts
// server.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)

http.upgrade('/ws', () => ws.upgrade()) // the address for WebSockets

ws.onMessage('join', '/chat/:room', () => {
  useWsRooms().join()
})

ws.onMessage('say', '/chat/:room', () => {
  const { data } = useWsMessage<{ text: string }>()
  useWsRooms().broadcast('said', data) // to the others in the room
})

http.listen(3000)
```

`@wooksjs/ws-client` is the client for the browser and for Node.js:

```ts
import { createWsClient } from '@wooksjs/ws-client'

const client = createWsClient('ws://localhost:3000/ws')

client.on<{ text: string }>('said', '/chat/general', ({ data }) => console.log(data.text))

client.onOpen(async () => {
  await client.call('join', '/chat/general')
  client.send('say', '/chat/general', { text: 'Hello' })
})
```

If only the server has something to send, [server-sent events](/webapp/streaming) are simpler: they are a normal HTTP answer.

## The words

| Word | Meaning |
|---|---|
| **Connection** | one open WebSocket of one client. It begins as an HTTP request, the **upgrade** |
| **Message** | what a client sends. It has an **event**, such as `say`, a **path**, such as `/chat/general`, and data. Both together select the handler |
| **Reply** | the answer to one message, if the client asked for it with `call()` |
| **Push** | a message that the server sends without being asked |
| **Room** | a group of connections that get the same pushes |

There are two addresses: `/ws` is where the client connects, once. `/chat/general` is inside each message.

## Pages

- [Quick Start](./quick-start): a chat in the terminal, from an empty folder.
- [Handle Messages](./handlers): routes, replies, errors, data of a connection.
- [Log In Users](./login): cookie, `Origin`, logout, tickets.
- [Accept and Close Connections](./connections): refuse a client, clean up, dead connections, stop the server.
- [Rooms and Broadcasting](./rooms): send to many clients.
- [Several Instances](./instances): rooms across processes, with Redis.
- [Client](./client): call the server and listen to it.
- [Reconnect and Subscribe](./reconnect): go on after a lost connection.
- [Testing](./testing)
- [Wire Protocol](./protocol): the messages, for clients in other languages.
- [WebSocket API](./api): all options and exports.

If you prefer classes and decorators, use [WebSockets in Moost](https://moost.org/wsapp/).
