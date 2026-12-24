# Rooms and Broadcasting

A room is a group of connections. What you send to the room reaches all of them.

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

ws.onMessage('join', '/chat/:room', () => {
  useWsRooms().join()
})

ws.onMessage('say', '/chat/:room', () => {
  const { data } = useWsMessage<{ text: string }>()
  useWsRooms().broadcast('said', data) // not to the sender
})

ws.onMessage('leave', '/chat/:room', () => {
  useWsRooms().leave()
})

http.listen(3000)
```

`useWsRooms()` works in message handlers. The room is the path of the current message, for example `/chat/general`, unless you name another one:

| Method | |
|---|---|
| `join(room?)` | puts the connection into the room. It can be in many rooms, and leaves them all when it closes. If it is closed already, nothing happens |
| `leave(room?)` | takes it out |
| `rooms()` | the rooms of this connection |
| `broadcast(event, data?, options?)` | `room`: another room. `excludeSelf: false`: also to the sender |

A client gets this push and hears it with `client.on('said', '/chat/general', …)`:

```json
{ "event": "said", "path": "/chat/general", "params": { "room": "general" }, "data": { "text": "Hi" } }
```

`path` is the name of the room. `params` are the parameters of the message that caused the broadcast, also if you send to another room.

::: warning Rooms do not check anything
- Whoever can send `join` is in. Check in the handler if this user may read the room.
- `broadcast()` also works for a connection that is not in the room. If only members may send, check `rooms().includes(useWsMessage().path)`.
:::

## Name a room yourself

A room name is any text. Use a name of your own if several paths belong to one room, or if clients write the same path in different ways: `/chat/my%20room` and `/chat/my room` reach the same handler, but they are two rooms.

```ts
import { createWsApp, useRouteParams, useWsMessage, useWsRooms } from '@wooksjs/event-ws'

const ws = createWsApp()

const useRoom = () => `chat:${useRouteParams<{ room: string }>().get('room')}`

ws.onMessage('join', '/chat/:room', () => {
  useWsRooms().join(useRoom())
})

ws.onMessage('say', '/chat/:room', () => {
  useWsRooms().broadcast('said', useWsMessage().data, { room: useRoom() })
})
```

Clients then listen to the name of the room: `client.on('said', 'chat:my room', …)`.

## Send from anywhere {#from-anywhere}

`useWsServer()` knows all connections of the process. It works in every handler, also in an HTTP route, and outside of events:

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import { createWsApp, useWsServer } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)
http.upgrade('/ws', () => ws.upgrade())

http.post('/orders/:id/ship', () => {
  const room = `/orders/${useRouteParams().get('id')}`
  for (const connection of useWsServer().roomConnections(room)) {
    connection.send('shipped', room, { at: new Date() })
  }
  return { shipped: true }
})

setInterval(() => {
  useWsServer().broadcast('time', '/clock', { now: Date.now() }) // to every client
}, 60_000).unref()
```

| Method | |
|---|---|
| `broadcast(event, path, data?, params?)` | sends to every connection, in a room or not, the sender too |
| `roomConnections(room)` | the connections in a room, as a `Set`. Its `size` tells how many |
| `connections()` | all connections, as a `Map` with their ids |
| `getConnection(id)` | one connection, or `undefined` |

A connection has `id`, `rooms`, `send(event, path, data?, params?)` and `close(code?, reason?)`, [and more](./api#wsconnection). Sending to one that is closed does nothing.

If you have more than one WebSocket app in a process, `useWsServer()` belongs to the app of the current connection. Outside of WebSocket handlers it belongs to the app that was created last.

All of this is about one process. If you run more, see [Several instances](./instances).

## Tell a room that somebody left

In `onDisconnect` there is no message, so `useWsRooms()` throws. The connection still knows its rooms:

```ts
import { createWsApp, useWsConnection, useWsServer } from '@wooksjs/event-ws'

const ws = createWsApp()

ws.onDisconnect(() => {
  const { id } = useWsConnection()
  const { getConnection, roomConnections } = useWsServer()
  for (const room of getConnection(id)?.rooms ?? []) {
    for (const member of roomConnections(room)) {
      member.send('left', room, { id }) // the one that left is closed and gets nothing
    }
  }
})
```

Read the rooms before the first `await`: after that they are empty. When the server stops with `ws.close()`, `getConnection()` finds nothing, and nobody is told.

## Next

- [Several instances](./instances)
- [Client](./client): listen to a room, with `*` to many.
- [Reconnect and subscribe](./reconnect): join again after a lost connection.
