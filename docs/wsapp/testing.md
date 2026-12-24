# Testing

Start the app on a free port and talk to it with a client. This tests everything together: the upgrade route, handlers, rooms and errors. The examples use [Vitest](https://vitest.dev) and need Node.js 22 or newer.

```bash
npm install -D vitest
npm install wooks @wooksjs/ws-client
```

## Test the app

Create the app in a function, and start the server in another file:

```ts
// app.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createWsApp, useWsMessage, useWsRooms, WsError } from '@wooksjs/event-ws'
import { Wooks } from 'wooks'

export function createApp() {
  const http = createHttpApp({}, new Wooks()) // a router of its own
  const ws = createWsApp(http)
  http.upgrade('/ws', () => ws.upgrade())
  ws.onMessage('join', '/chat/:room', () => useWsRooms().join())
  ws.onMessage('say', '/chat/:room', () => {
    const { data } = useWsMessage<{ text: string }>()
    if (!data?.text) throw new WsError(400, 'Say something')
    useWsRooms().broadcast('said', data)
  })
  return { http, ws }
}
```

```ts
// app.spec.ts
import type { AddressInfo } from 'node:net'
import { createWsClient, type WsClient } from '@wooksjs/ws-client'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from './app.ts'

const { http, ws } = createApp()
const clients: WsClient[] = []
let url = ''

beforeAll(async () => {
  await http.listen(0) // 0: any free port
  url = `ws://localhost:${(http.getServer()!.address() as AddressInfo).port}/ws`
})

afterAll(async () => {
  clients.forEach((client) => client.close())
  ws.close()
  await http.close()
})

async function connect() {
  const client = createWsClient(url)
  clients.push(client)
  await new Promise<void>((resolve) => client.onOpen(resolve))
  return client
}

it('sends a message to the others in the room', async () => {
  const [ada, bob] = [await connect(), await connect()]
  await ada.call('join', '/chat/general')
  await bob.call('join', '/chat/general')
  const heard = new Promise((resolve) => ada.on('said', '/chat/general', (m) => resolve(m.data)))

  await bob.call('say', '/chat/general', { text: 'Hi' })
  expect(await heard).toEqual({ text: 'Hi' })
})

it('refuses an empty message', async () => {
  const ada = await connect()
  await expect(ada.call('say', '/chat/general')).rejects.toMatchObject({ code: 400 })
})
```

- Close the clients and the server at the end. Vitest stops without that, but other test runners, such as `node --test`, wait as long as something is open.
- Begin to listen (`ada.on`) before the other client sends.

## Test a refused connection

A browser adds the cookie and the `Origin` by itself. In a test you add them: unlike the one of a browser, the `WebSocket` of Node.js takes headers. This tests the [login](./login) of an upgrade route:

```ts
// login.spec.ts
import type { AddressInfo } from 'node:net'
import { createHttpApp, HttpError, useCookies, useHeaders } from '@wooksjs/event-http'
import { createWsApp } from '@wooksjs/event-ws'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { Wooks } from 'wooks'

const http = createHttpApp({}, new Wooks())
const ws = createWsApp(http)
http.upgrade('/ws', () => {
  if (useHeaders().origin !== 'https://chat.example.com') throw new HttpError(403)
  if (useCookies().getCookie('sid') !== 's-ada') throw new HttpError(401)
  ws.upgrade()
})

beforeAll(() => http.listen(0))
afterAll(async () => {
  ws.close()
  await http.close()
})

function tryToConnect(headers: Record<string, string>) {
  const { port } = http.getServer()!.address() as AddressInfo
  return new Promise<string>((resolve) => {
    const socket = new WebSocket(`ws://localhost:${port}/ws`, { headers } as never)
    socket.onopen = () => {
      socket.close()
      resolve('connected')
    }
    socket.onerror = () => resolve('refused')
  })
}

it('takes only our own page with a login', async () => {
  const origin = 'https://chat.example.com'
  const cookie = 'sid=s-ada'
  expect(await tryToConnect({ origin, cookie })).toBe('connected')
  expect(await tryToConnect({ origin })).toBe('refused')
  expect(await tryToConnect({ origin: 'https://evil.example', cookie })).toBe('refused')
})
```

To use `createWsClient()` with such headers, replace the global `WebSocket` in the test: the client takes the one that it finds there.

```ts
import { vi } from 'vitest'

const headers = { origin: 'https://chat.example.com', cookie: 'sid=s-ada' }

vi.stubGlobal(
  'WebSocket',
  class extends WebSocket {
    constructor(url: string) {
      super(url, { headers } as never)
    }
  },
)
```

## Test a function without a server

A function that uses `useWsMessage()` or `useWsConnection()` needs a message around it. `prepareTestWsMessageContext()` makes one:

```ts
// read-message.spec.ts
import { prepareTestWsMessageContext, useRouteParams, useWsMessage } from '@wooksjs/event-ws'
import { expect, it } from 'vitest'

function readMessage() {
  const { data } = useWsMessage<{ text: string }>()
  return { room: useRouteParams<{ room: string }>().get('room'), text: data.text.trim() }
}

it('reads the room and the text', () => {
  const run = prepareTestWsMessageContext({
    event: 'say',
    path: '/chat/general',
    params: { room: 'general' },
    data: { text: ' Hi ' },
  })
  expect(run(readMessage)).toEqual({ room: 'general', text: 'Hi' })
})
```

`prepareTestWsConnectionContext()` does the same for code of `onConnect` and `onDisconnect`. All options are in the [API](./api#tests).

- Nothing is sent: `send()` and `close()` of the connection do nothing.
- `useWsRooms()` and `useWsServer()` throw `No active WooksWs adapter`, unless you have called `createWsApp()` before.

If the function also reads the HTTP request, create that first and pass it as the parent:

```ts
// whoami.spec.ts
import { current } from '@wooksjs/event-core'
import { prepareTestHttpContext, useCookies } from '@wooksjs/event-http'
import { prepareTestWsMessageContext } from '@wooksjs/event-ws'
import { expect, it } from 'vitest'

const whoami = () => useCookies().getCookie('sid')

it('reads the cookie of the connection', () => {
  const request = prepareTestHttpContext({ url: '/ws', headers: { cookie: 'sid=s-ada' } })
  const parentCtx = request(() => current())
  const run = prepareTestWsMessageContext({ event: 'ask', path: '/me', parentCtx })
  expect(run(whoami)).toBe('s-ada')
})
```

## Next

- [Log in users](./login): the check that is tested above.
- [Client](./client)
