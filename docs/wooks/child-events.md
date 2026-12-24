# Child Events

An event can start another event. The new one is the **child**, and it can read what its **parent** knows. So a composable for HTTP works in a WebSocket message:

```ts
import { createHttpApp, HttpError, useCookies, useHeaders } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'

const http = createHttpApp()
const ws = createWsApp(http)

http.upgrade('/ws', () => {
  if (useHeaders().origin !== 'https://shop.example.com') throw new HttpError(403) // only your own page
  ws.upgrade()
})
ws.onMessage('ask', '/me', () => ({ session: useCookies().getCookie('sid') }))

http.listen(3000)
```

The cookie was sent with the request that opened the connection. The message is a child of the connection, and the connection is a child of that request. Why the example checks `Origin`: see [Log in users](/wsapp/login).

| Child | Parent | |
|---|---|---|
| WebSocket message | its connection | always |
| WebSocket connection | the HTTP request that opened it | when the server runs [with an HTTP app](/wsapp/) |
| workflow | the event you start it from | only if you [pass that event](/wf/http-integration) |
| an event of your own | the event you start it from | only if you [pass it as `parent`](/wooks/advanced/wooks-adapter#start-a-job-from-a-request) |

## What a child sees

| In the child | |
|---|---|
| a composable or cached value | If the parent has it already, the child gets **the same object**. Otherwise it is calculated for the child, and neither the parent nor other children see it |
| `ctx.get(key)`, `ctx.has(key)` | the nearest value: its own, then that of the parent, then that of the parent's parent |
| `ctx.set(key, value)` | writes **to the parent** if the parent has a value for this key, otherwise to the child |
| `useRouteParams()` | the parameters of its own route |
| `useEventId()` | an id of its own |
| `useLocale()` | the language of the parent until the child sets one, for itself only |

A workflow keeps its own state to itself: a run inside another run never reads or changes the outer one.

## State of one message

A composable that was called in `onConnect` belongs to the connection. All messages of the connection then share it, also those that are handled at the same time. For the user this is what you want: it is loaded once. For something that belongs to one message, it is a mistake that is hard to see.

`setOwn()`, `getOwn()` and `hasOwn()` look only at the event itself:

```ts
import { current, key } from '@wooksjs/event-core'

const startedAt = key<number>('startedAt')

export function startTimer() {
  current().setOwn(startedAt, Date.now())
}

export function elapsed() {
  return Date.now() - current().getOwn(startedAt)
}
```

With `set()`, a message would overwrite the start time of the connection, if that has one, and with it the time of all other messages.

## Ask the parent

Pass a context to a composable to ask about that event. In a message, [`currentConnection()`](/wsapp/api) is the context of the connection:

```ts
import { currentConnection, useRouteParams } from '@wooksjs/event-ws'

export function roomOfConnection() {
  // the parameters of http.upgrade('/rooms/:room', …), not those of the message
  return useRouteParams<{ room: string }>(currentConnection()).params.room
}
```

`current().parent` is the parent of any event, or `undefined`.
