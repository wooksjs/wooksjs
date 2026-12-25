# Why Wooks

Every handler needs facts about its request: who is the user, which tenant, what is in the body. This page says how Wooks gets them to your code, and when another tool is the better choice.

## The problem

Usually code that runs before the handler finds these facts and stores them on an object that travels through the app.

- In **Express**, a middleware [adds a property to `req`](https://expressjs.com/en/guide/writing-middleware.html). You declare its type separately, and as optional, because the middleware may not have run.
- **Fastify** lets you [declare such properties](https://fastify.dev/docs/latest/Reference/Decorators/) and read them with a function that throws when the name was never declared. A hook still has to fill them for each request.
- **h3** has [`event.context`](https://h3.dev/guide/api/h3event) for your own properties. You pass `event` to each function that needs it.
- **Hono** has typed variables, and a [middleware](https://hono.dev/docs/middleware/builtin/context-storage) that makes them available without passing the context.

So the handler depends on something that ran earlier, and a function deep in the app needs the object as an argument.

## What is different

### The code that needs a fact asks for it

`useUser()` finds the user the first time somebody calls it, and gives the same result to all later callers of that request. There is no order to keep: a composable that needs another one calls it. Its type is what the function returns, so there is nothing to declare.

### Nothing runs that nobody asked for

Cookies are parsed when you read one, the body when you call `parseBody()`. A request that you refuse first costs no parsing.

### One way for four kinds of events

HTTP, WebSocket messages, commands and workflows work the same way. A composable that uses only common data, such as the logger, works in all of them. In a WebSocket message, `useCookies()` reads the cookies of the request that opened the connection.

## Speed

In our [benchmark](/benchmarks/wooks-http) with a mix of typical requests, Wooks is second, close behind Fastify and ahead of Hono, h3 and Express. It is the fastest of the five at reading data for a user with a session cookie, but not when each handler also makes a simulated Redis call: then Fastify is ahead there too. Fastify is also faster with small JSON bodies, refused logins and unknown paths. So do not choose Wooks for speed alone.

## When to choose Wooks

- Your handlers and services share many facts about a request, and you are tired of passing them on.
- Your app has more than one entrance: an API and a command-line tool, or an API and WebSockets.
- Your processes wait for people and go on later ([workflows](/wf/)).
- You want to add this style to an app you have: Wooks runs [inside Express, Fastify and h3](/webapp/integrations/).

## When not to

- **You need code that runs before every handler.** Wooks has no middleware. A handler that forgets to call `useUser()` is open to everybody. Moost has [interceptors](https://moost.org/moost/interceptors) for whole controllers and apps.
- **You need ready-made plugins.** Express and Fastify have many, for logins, sessions, API descriptions and more. With Wooks you connect libraries yourself.
- **You want requests checked by a schema** as part of the framework: [Fastify does this](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/), and [Moost](https://moost.org/validation/) does it on top of Wooks.
- **You deploy to a runtime without Node's modules.** Wooks needs `node:http`, `node:async_hooks` and others. Hono and h3 are made for many runtimes.
- **You want a big community.** Wooks is a small project. You will find few answers and few colleagues who know it already.
