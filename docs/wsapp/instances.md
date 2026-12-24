# Several Instances

Rooms and connections live in the memory of one process. If you run the server more than once, behind a load balancer or as a cluster, a client is connected to only one of the processes. A broadcast misses everybody who is connected to another one.

A **transport** passes the broadcasts of rooms on to the other processes. This one uses Redis:

```bash
npm install redis
```

```ts
// redis-transport.ts
import { randomUUID } from 'node:crypto'
import type { WsBroadcastTransport } from '@wooksjs/event-ws'
import { createClient } from 'redis'

export async function redisTransport(url: string): Promise<WsBroadcastTransport> {
  const me = randomUUID() // names this process
  const pub = createClient({ url })
  const sub = pub.duplicate() // a client that listens cannot publish
  for (const client of [pub, sub]) client.on('error', console.error)
  await Promise.all([pub.connect(), sub.connect()])

  return {
    async publish(channel, payload) {
      await pub.publish(channel, `${me} ${payload}`)
    },
    async subscribe(channel, handler) {
      await sub.subscribe(channel, (message) => {
        const end = message.indexOf(' ')
        if (message.slice(0, end) !== me) handler(message.slice(end + 1)) // not our own
      })
    },
    async unsubscribe(channel) {
      await sub.unsubscribe(channel)
    },
  }
}
```

```ts
// server.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms } from '@wooksjs/event-ws'
import { redisTransport } from './redis-transport.ts'

const http = createHttpApp()
const ws = createWsApp(http, {
  broadcastTransport: await redisTransport('redis://localhost:6379'),
})

http.upgrade('/ws', () => ws.upgrade())
ws.onMessage('join', '/chat/:room', () => useWsRooms().join())
ws.onMessage('say', '/chat/:room', () => {
  useWsRooms().broadcast('said', useWsMessage().data)
})

http.listen(Number(process.env.PORT ?? 3000))
```

The handlers are the same as without it.

::: warning Skip your own messages
The members in the same process already have the message. Redis sends it back to the process that published it, too. Without the comparison with `me`, they would all see it twice.
:::

## What reaches the other processes

| Call | Reaches |
|---|---|
| `useWsRooms().broadcast()` | the room in all processes |
| `useWsServer().broadcast()` | the clients of this process |
| `connections()`, `roomConnections()`, `getConnection()` | the clients of this process |

To reach everybody, let each client join one common room, for example `/all`, and broadcast to it from a message handler.

To send from an HTTP route or from `onDisconnect`, publish to a Redis channel of your own. Each process listens to it and sends to its own clients with [`roomConnections()`](./rooms#from-anywhere).

## Good to know

- A transport of your own, for another message system, needs the same three methods. The names of the channels are `ws:room:` and the room. A process listens to a channel as long as it has a client in the room.
- If a method of the transport fails, the error is logged and the call is not repeated. The clients of the own process get the message anyway.
- Nothing is stored. A client that is not connected at this moment misses the message.
- The load balancer must allow WebSocket upgrades. It need not send a client to the same process each time.

## Next

- [Rooms and broadcasting](./rooms)
- [Stop the server](./connections#stop-the-server): what clients see at a restart.
