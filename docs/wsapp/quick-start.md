# WebSocket Quick Start

You build a chat: a server, and a client for the terminal that you start several times. It takes about five minutes.

You need Node.js 24 or newer. With Node.js 22, take at least 22.18. These versions run TypeScript files directly, so there is nothing to build.

## 1. Create a project

```bash
mkdir my-chat
cd my-chat
npm init -y
npm pkg set type=module
npm install @wooksjs/event-ws @wooksjs/event-http @wooksjs/ws-client ws
```

`event-ws` handles the messages, `event-http` is the web server that takes the connections, and `ws-client` is the client. `ws` is the WebSocket library that `event-ws` uses.

## 2. Write the server

```ts
// server.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms, useWsServer, WsError } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)

http.upgrade('/ws', () => ws.upgrade())

ws.onMessage('join', '/chat/:room', () => {
  useWsRooms().join()
  return { people: useWsServer().roomConnections(useWsMessage().path).size }
})

ws.onMessage('say', '/chat/:room', () => {
  const { data } = useWsMessage<{ from: string; text: string }>()
  if (!data?.text) throw new WsError(400, 'Say something')
  useWsRooms().broadcast('said', { from: data.from, text: data.text })
})

await http.listen(3000)
console.log('Chat server on ws://localhost:3000/ws')
```

- `http.upgrade()` is the address where clients connect.
- `ws.onMessage()` takes the name of the event, a path and the handler. Like an HTTP handler, it has no arguments: `useWsMessage()` knows which message it is called for.
- `join()` puts the connection into a room. The room has the name of the path, for example `/chat/general`.
- `broadcast()` sends to everybody in the room except the sender.
- What the handler returns is the reply. An error that you throw is a reply too.

## 3. Write the client

```ts
// chat.ts
import { createInterface } from 'node:readline'
import { createWsClient } from '@wooksjs/ws-client'

const from = process.argv[2] ?? 'Guest'
const room = '/chat/general'

const client = createWsClient('ws://localhost:3000/ws')

client.on<{ from: string; text: string }>('said', room, ({ data }) => {
  console.log(`${data.from}: ${data.text}`)
})

client.onOpen(async () => {
  const { people } = await client.call<{ people: number }>('join', room)
  console.log(`Connected. People in the room: ${people}`)
})

client.onClose(() => {
  console.log('No connection')
  process.exit()
})

createInterface({ input: process.stdin }).on('line', async (text) => {
  try {
    await client.call('say', room, { from, text })
  } catch (error) {
    console.log((error as Error).message)
  }
})
```

`call()` sends a message and waits for the reply. It works only while there is a connection, so the first one is in `onOpen`.

## 4. Try it

Start the server, and in two more terminals two clients:

```bash
node server.ts
```

```bash
node chat.ts Ada
```

```bash
node chat.ts Bob
```

Type `Hello` and Enter as Ada, and Bob sees it:

```txt
Connected. People in the room: 2
Ada: Hello
```

An empty line is refused with `Say something`. Ctrl+C ends a client.

The same client code works in a browser, only the input is different.

::: warning Before you go online
Everybody can connect to this server, and Bob can say that he is Ada. Check the login and the `Origin` of the page when a client connects: [Log in users](./login).
:::

## Next steps

- [Handle messages](./handlers): replies, errors, data of a connection.
- [Reconnect](./reconnect): what the client does when the connection is lost.
- [Core Concepts](/wooks/): the words the documentation uses, on one page.
