# Quick Start

You create an HTTP server that reads and adds orders, and you write your first composable, which refuses requests without a login. It takes about five minutes.

You need Node.js 24 or newer. With Node.js 22, take at least 22.18. These versions run TypeScript files directly, so there is nothing to build.

## 1. Create a project

```bash
mkdir my-app
cd my-app
npm init -y
npm pkg set type=module
npm install @wooksjs/event-http @wooksjs/http-body @wooksjs/event-core
```

`event-http` is the server, `http-body` reads request bodies, and with `event-core` you write your own composables.

## 2. Answer a request

Create the file `app.ts` in the folder `my-app`:

```ts
// app.ts
import { createHttpApp, HttpError, useRouteParams } from '@wooksjs/event-http'

const orders = [{ id: 1, product: 'Keyboard', quantity: 2 }]

const app = createHttpApp()

app.get('/orders/:id', () => {
  const { id } = useRouteParams<{ id: string }>().params
  const order = orders.find((order) => order.id === Number(id))
  if (!order) throw new HttpError(404, `Order ${id} not found`)
  return order
})

await app.listen(3000)
console.log('Listening on http://localhost:3000')
```

Start it:

```bash
node --watch app.ts
```

Open [http://localhost:3000/orders/1](http://localhost:3000/orders/1). You see the order:

```json
{"id":1,"product":"Keyboard","quantity":2}
```

- What the handler returns is the answer. An object is sent as JSON.
- The handler has no arguments. `useRouteParams()` knows which request it is called for. A function like this is a **composable**.
- An error that you throw is an answer too: `/orders/9` answers with status 404.

Leave the server running: it restarts each time you save a file. If it stops with `EADDRINUSE`, port 3000 is taken by another program: change the number in `app.ts`.

## 3. Write a composable

New orders should come only from users who are logged in. Create a second file next to `app.ts`:

```ts
// user.ts
import { defineWook } from '@wooksjs/event-core'
import { HttpError, useAuthorization } from '@wooksjs/event-http'

// in a real app: your database
const tokens = new Map([['secret-of-ada', 'Ada']])

export const useUser = defineWook(() => {
  const { is, credentials } = useAuthorization()
  const token = is('bearer') ? credentials() : null
  const name = token && tokens.get(token)
  if (!name) throw new HttpError(401, 'Log in first')
  return { name }
})
```

`useAuthorization()` reads the header `Authorization: Bearer <token>`. `defineWook()` makes a composable of your function: it runs once per request, however often you call `useUser()`.

## 4. Read a body

Add two imports at the top of `app.ts`:

```ts
import { useBody } from '@wooksjs/http-body'
import { useUser } from './user.ts'
```

And this, above the line with `app.listen`:

```ts
interface NewOrder {
  product: string
  quantity: number
}

app.post('/orders', async () => {
  const { name } = useUser()
  const { product, quantity } = await useBody().parseBody<NewOrder>()
  if (!(quantity > 0)) throw new HttpError(400, 'Order at least 1')
  const order = { id: orders.length + 1, product, quantity, by: name }
  orders.push(order)
  return order
})
```

`useUser()` comes first, so the body of a request without a login is not even read. `parseBody()` does not check the content against your type: check what matters yourself.

## 5. Try it

Open a second terminal (on Windows, Git Bash). First without a login:

```bash
curl localhost:3000/orders \
  -H "content-type: application/json" \
  -d '{"product":"Mouse","quantity":3}'
```

```json
{"statusCode":401,"message":"Log in first","error":"Unauthorized"}
```

Now with the token:

```bash
curl localhost:3000/orders \
  -H "authorization: Bearer secret-of-ada" \
  -H "content-type: application/json" \
  -d '{"product":"Mouse","quantity":3}'
```

```json
{"id":2,"product":"Mouse","quantity":3,"by":"Ada"}
```

The orders are kept in memory, so they are gone when the server restarts.

## Next steps

- [Core Concepts](/wooks/): the words the documentation uses, on one page.
- [Write your own composables](/wooks/custom-composables): load a user once per request, share values.
- [HTTP overview](/webapp/): routes, request data, answers, files.
- Something other than HTTP? Start with a [command-line app](/cliapp/quick-start), a [WebSocket server](/wsapp/quick-start) or a [workflow](/wf/quick-start).
