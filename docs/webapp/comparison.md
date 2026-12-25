# Comparison

How Wooks differs from Express, Fastify and h3 in daily work, and where they are better. What it says about their behavior was run, or it has a link to the documentation of the project. [Why Wooks](/wooks/why) is about the idea behind it.

## At a glance

| | Express | Fastify | h3 | Wooks |
|---|---|---|---|---|
| A handler gets | `req`, `res` | `request`, `reply` | `event` | nothing: it calls composables |
| The answer is | what you send with `res` | the return value | the return value | the return value |
| The body is parsed | by a middleware | before the handler, after the `onRequest` hooks | when you call `readBody()` | when you call `parseBody()` |
| Validates with a schema | no | [built in](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) | [with a library](https://h3.dev/examples/validate-data) | no |
| Code before every handler | middleware | hooks | middleware | no |
| WebSockets | not included | [a plugin](https://github.com/fastify/fastify-websocket) | [crossws](https://h3.dev/guide/advanced/websocket) | [a package](/wsapp/) with the same composables |
| Commands and workflows | no | no | no | [commands](/cliapp/), [workflows](/wf/) |

## A function deep in the app

This is the main difference. In h3, a function that needs something from the request gets the `event` as an argument, and so does every function between it and the handler:

```ts
import { getCookie, H3, type H3Event } from 'h3'

const app = new H3()

const tenantOf = (event: H3Event) => getCookie(event, 'tenant') ?? 'default'
const priceOf = (event: H3Event, price: number) => (tenantOf(event) === 'test' ? 0 : price)

app.get('/price', (event) => ({ price: priceOf(event, 100) }))
```

In Wooks it asks for itself:

```ts
import { createHttpApp, useCookies } from '@wooksjs/event-http'

const app = createHttpApp()

const tenant = () => useCookies().getCookie('tenant') ?? 'default'
const priceOf = (price: number) => (tenant() === 'test' ? 0 : price)

app.get('/price', () => ({ price: priceOf(100) }))
```

With Express and Fastify it is the same as with h3, with `req` or `request`. For Fastify there is a plugin, [`@fastify/request-context`](https://github.com/fastify/fastify-request-context), that stores values so that they can be read without an argument. In Express and h3 you can build this yourself with `AsyncLocalStorage` of Node.js, which Wooks uses too.

The other side of it: from the outside you cannot see what a function of Wooks needs. It fails when you call it outside a request, and a test has to [create one](./testing#one-composable).

## When the body is parsed

It matters for requests that you refuse: a body that nobody reads costs nothing, and a broken one cannot fail before your login check.

- **Express**: `app.use(express.json())` parses every body before your route runs. A body that is not valid JSON fails before the route can check the login. You avoid it when you put the parser on single routes, after the check.
- **Fastify** parses between the hooks `onRequest` and `preHandler`. If you check the login in `onRequest`, a refused request is not parsed.
- **h3** and **Wooks** parse when the handler asks. In h3, a second `readBody()` in the same request throws, so you pass the result on. In Wooks, a second `parseBody()` gives the same result.

## Routing

| | Express | Fastify | h3 | Wooks |
|---|---|---|---|---|
| Two routes match | the first one registered | the more specific one | the more specific one | the more specific one |
| A regular expression for one parameter | no, only for a whole path | yes | yes | yes |
| Several wildcards in one path | yes | no | no | yes |
| `HEAD` for a `GET` route | yes | yes | yes | **no**, you [add it](./routing) |
| `OPTIONS` for a route that exists | yes | no | no | no |

## Where the others are better

- **Validation.** Fastify checks bodies, queries and parameters by a JSON schema, and [derives the types](https://fastify.dev/docs/latest/Reference/Type-Providers/) of the handler from it. With Wooks you call a validation library yourself. [Moost](https://moost.org/validation/) adds it on top of Wooks.
- **Plugins.** [Fastify](https://fastify.dev/ecosystem/) and [Express](https://expressjs.com/en/resources/middleware.html) have ready-made ones for logins, sessions, rate limits, API descriptions and more. For Wooks there are only the packages on this site.
- **A guard for the whole app.** In all three, one hook or middleware can protect every route. In Wooks, each handler calls the check, and one that forgets it is open. With Moost, you can [protect the whole app](https://moost.org/webapp/guards#protect-the-whole-app-with-public-routes).
- **Runtimes.** h3 [runs](https://h3.dev/guide) on Deno, Bun, Cloudflare Workers and others. Wooks needs the modules of Node.js. It [runs in Bun and Deno](./custom-server#bun-and-deno), but not where these modules are missing.
- **Speed.** In our [benchmark](/benchmarks/wooks-http), Fastify is the fastest, with Wooks close behind it, then Hono, h3 and Express. When every handler behind a login also makes a simulated Redis call, the distance to Fastify grows. The [router](/benchmarks/router) of h3 is faster than ours for short paths, and slower for long ones.
- **Size of the community.** Wooks is a small project. You will find few answers and few colleagues who know it already.

## Use both

You do not have to decide for the whole app: Wooks runs [inside Express, Fastify and h3](./integrations/), next to the routes that you have.
