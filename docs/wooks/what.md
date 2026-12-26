# What is Wooks

Wooks is a TypeScript library for server-side apps. You write a function for each HTTP request, WebSocket message, command in the terminal or step of a workflow. Inside, and in everything it calls, you get the data of that event by calling a function.

## A complete app

```ts
// app.ts
import { defineWook } from '@wooksjs/event-core'
import { createHttpApp, HttpError, useCookies } from '@wooksjs/event-http'

const sessions = new Map([['s1', 'ada']])
const orders = [{ id: 1, owner: 'ada', product: 'Keyboard' }]

// your own function for the current user
const useUser = defineWook(() => {
  const name = sessions.get(useCookies().getCookie('sid') ?? '')
  if (!name) throw new HttpError(401)
  return { name }
})

function myOrders() {
  return orders.filter((order) => order.owner === useUser().name)
}

const app = createHttpApp()
app.get('/orders', () => myOrders())
app.listen(3000)
```

`GET /orders` with the cookie `sid=s1` answers with Ada's orders, without it with status 401.

Nobody passes the request to `myOrders()`. It calls `useUser()`, which knows which request is running, also when many run at the same time. The cookie is read once per request, however many orders there are, and in a route that never asks for the user it is not read at all.

Functions like `useCookies()` and `useUser()` are called **composables**. If you know the composables of Vue, this is the same idea for events on a server. `defineWook()` has the project's own word for them: a *wook*, from "web" and "hook".

To build an app step by step, follow the [Quick Start](/wooks/quick-start).

## What it does for you

- **Finds your function** by the path of the request, message or command ([routing](/webapp/routing)).
- **Gives you the data of the event** when you ask for it: headers, cookies, body, options of a command.
- **Sends the answer**: what you return, or the error you throw.
- **Remembers results** for one event, in [composables of your own](/wooks/custom-composables) too.

## What it is not

- **No controllers and no dependency injection.** [Moost](https://moost.org/moost/what) adds them on top of Wooks.
- **No check of your data.** The type you give to `parseBody<T>()` is not verified at run time.
- **Not a database layer and not a UI framework.** Use any library you like.

## Packages

| Package | What it does |
|---|---|
| [`@wooksjs/event-http`](/webapp/) | HTTP server |
| [`@wooksjs/http-body`](/webapp/body) | reads request bodies and uploaded files |
| [`@wooksjs/http-static`](/webapp/static) | sends files |
| [`@wooksjs/http-proxy`](/webapp/proxy) | passes requests on to another server |
| [`@wooksjs/event-ws`](/wsapp/) | WebSocket server |
| [`@wooksjs/ws-client`](/wsapp/client) | WebSocket client for the browser and Node.js |
| [`@wooksjs/event-cli`](/cliapp/) | command-line apps |
| [`@wooksjs/event-wf`](/wf/) | workflows that can pause and continue later |
| [`@wooksjs/event-mcp`](/mcp/) | tools for AI assistants |
| [`@wooksjs/event-core`](/wooks/custom-composables) | composables and [event kinds](/wooks/advanced/wooks-adapter) of your own |
| `wooks` | the [router](/wooks/shared-router) that several apps can share |

Install each package that you import. With pnpm, an import of a package that only came along with another one fails.
