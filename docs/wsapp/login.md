# Log In Users

A client connects with an HTTP request to an upgrade route. There you decide who may come in: call `ws.upgrade()`, or throw an error. Check two things before you accept a browser:

1. **Who is it?** A page cannot add a header such as `Authorization` to a WebSocket, but the browser sends the cookies of your site.
2. **Which page is it?** Any page on the internet can open a WebSocket to your server, and the browser may add the cookie of your user. The header `Origin` names the page. Accept only your own.

```ts
// server.ts
import { defineWook } from '@wooksjs/event-core'
import { createHttpApp, HttpError, useCookies, useHeaders } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms } from '@wooksjs/event-ws'
import { findUser } from './sessions.ts' // your own: the user of a session id, or undefined

const pages = ['https://chat.example.com'] // while developing also http://localhost:5173

const useUser = defineWook(async () => {
  const user = await findUser(useCookies().getCookie('sid'))
  if (!user) throw new HttpError(401, 'Log in first')
  return user
})

const http = createHttpApp()
const ws = createWsApp(http)

http.upgrade('/ws', async () => {
  const { origin } = useHeaders()
  if (!origin || !pages.includes(origin)) throw new HttpError(403, 'Unknown origin')
  await useUser()
  ws.upgrade()
})

ws.onMessage('say', '/chat/:room', async () => {
  const { name } = await useUser() // from the login, not from the message
  const { data } = useWsMessage<{ text: string }>()
  useWsRooms().broadcast('said', { from: name, text: data?.text })
})

http.listen(3000)
```

`defineWook()` comes from `@wooksjs/event-core`, which you install too. The user is loaded once, in the upgrade route. All messages of the connection [share the result](/wooks/child-events), so a change of the user or of their rights counts only for the next connection.

| Client | Result |
|---|---|
| your page, logged in | connected |
| your page, not logged in | `401` |
| another page, also with the cookie of your user | `403` |
| no `Origin` header | `403` |

Your page needs no extra code: the browser sends cookie and `Origin` by itself.

::: warning Keep both checks
- `SameSite` on the cookie does not replace the check of `Origin`: for `SameSite`, a page on `other.example.com` belongs to the same site.
- `Origin` does not replace the login: a program can send any `Origin` it likes.
:::

## Close connections at logout

The check runs only once. A connection stays open when the user logs out, so close it yourself:

```ts
import { createHttpApp, useCookies } from '@wooksjs/event-http'
import { createWsApp, useWsServer } from '@wooksjs/event-ws'
import { endSession } from './sessions.ts' // your own

const http = createHttpApp()
const ws = createWsApp(http)

http.post('/logout', async () => {
  const sid = useCookies().getCookie('sid')
  if (!sid) return
  await endSession(sid)
  for (const connection of useWsServer().connections().values()) {
    // the cookie that this connection was opened with
    if (useCookies(connection.ctx).getCookie('sid') === sid) connection.close(1008, 'Logged out')
  }
})
```

This finds the connections of its own process. With [several instances](./instances), tell the others too. A session that ends by itself, after some time, needs a check of its own, for example in the handlers that change data.

## Without a cookie: a ticket

If your page is on another site than the server, the browser may not send the cookie. Then the page asks for a ticket first, over HTTP and with its usual login, and puts it into the address:

```ts
import { randomUUID } from 'node:crypto'
import { current, key } from '@wooksjs/event-core'
import { createHttpApp, HttpError, useUrlParams } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'
import { useUser } from './user.ts' // your login over HTTP

const tickets = new Map<string, string>() // the name of the user for each ticket
const userName = key<string>('userName')

const http = createHttpApp()
const ws = createWsApp(http)

http.post('/ticket', async () => {
  const { name } = await useUser()
  const ticket = randomUUID()
  tickets.set(ticket, name)
  setTimeout(() => tickets.delete(ticket), 30_000).unref() // 30 seconds to connect
  return { ticket }
})

http.upgrade('/ws', () => {
  const ticket = useUrlParams().params().get('ticket') ?? ''
  const name = tickets.get(ticket)
  tickets.delete(ticket) // it works once
  if (!name) throw new HttpError(401, 'Ask for a new ticket')
  current().set(userName, name)
  ws.upgrade()
})

ws.onMessage('ask', '/me', () => ({ name: current().get(userName) }))
```

In the page:

```ts
import { createWsClient } from '@wooksjs/ws-client'

const answer = await fetch('https://api.example.com/ticket', {
  method: 'POST',
  headers: { authorization: `Bearer ${localStorage.getItem('token')}` },
})
const { ticket } = await answer.json()

export const client = createWsClient(`wss://api.example.com/ws?ticket=${ticket}`)
```

- The page calls `/ticket` from another origin, so the server must allow that with [CORS](/webapp/headers#cors), the header `authorization` included. A WebSocket needs no CORS.
- The ticket also replaces the check of `Origin`: as long as CORS allows only your own page, no other can get one.
- With [several instances](./instances), keep the tickets in a common store such as Redis: the client may connect to another process than the one that made the ticket.

Addresses end up in logs. So never put a password, a session id or a long-lived token there, only a ticket that works once and for a few seconds. For the same reason `reconnect` is of no use here: make a new client with a new ticket.

## Clients that are not browsers

A program can send the header `Authorization`. Give it an upgrade route of its own that checks `useAuthorization()`, as for [any HTTP route](/webapp/composables/request#authorization).

## Next

- [Accept and close connections](./connections): what a refused client sees, clean up at the end.
- [Testing](./testing#test-a-refused-connection): test the login.
