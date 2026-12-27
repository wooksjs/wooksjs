---
title: Tools for AI Assistants (MCP)
description: Offer functions of a Node.js app to Claude, ChatGPT or an editor over the Model Context Protocol, on a route of your Wooks HTTP app.
---

# Tools for AI Assistants (MCP)

An AI assistant can call functions of your app: find an order, book an appointment. It learns from your app which functions there are, what they do and which input they take. This is the Model Context Protocol, MCP, and such a function is a **tool**.

With `@wooksjs/event-mcp` you describe a tool and write its handler. The tools are served by a route of your HTTP app, so the assistant needs only its address.

```bash
npm install @wooksjs/event-mcp @wooksjs/event-http @modelcontextprotocol/server
```

`@modelcontextprotocol/server` is the official package for the protocol. The examples need `"type": "module"` in your `package.json`, as in the [Quick Start](/wooks/quick-start).

## The first tool

```ts
// server.ts
import { createHttpApp } from '@wooksjs/event-http'
import { createMcpApp, McpToolError, useMcpCall } from '@wooksjs/event-mcp'

const animals = [
  { id: 1, name: 'Rex', kind: 'dog' },
  { id: 2, name: 'Mia', kind: 'cat' },
]

const http = createHttpApp()
const mcp = createMcpApp({ name: 'Vet practice', instructions: 'Ask before you change data.' }, http)

mcp.tool(
  'find_animals',
  {
    title: 'Find animals',
    description: 'Finds the animals of the practice by name. A part of the name is enough.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'The name or a part of it' } },
      required: ['name'],
    },
    annotations: { readOnlyHint: true },
  },
  () => {
    const { name } = useMcpCall<{ name?: unknown }>().input
    if (typeof name !== 'string') throw new McpToolError('name: expected a text')
    return { found: animals.filter((animal) => animal.name.includes(name)) }
  },
)

http.all('/mcp', () => mcp.handle())

await http.listen(3000)
```

- The assistant chooses a tool by its `description`, so write what it does and when to use it.
- `inputSchema` is plain JSON Schema with an object as its root. Any library that makes JSON Schema can write it.
- Like every handler in Wooks, this one has no arguments: `useMcpCall()` has the input.
- Use `http.all()` and not `http.post()`. Then a program that tries another method gets the status 405, as the protocol wants.

::: warning The input is not checked
The schema only tells the assistant what to send. `input` is always an object, but anything can be in it. Check it in the handler.
:::

## Try it

Start the server with `node server.ts`, and add the address to an assistant, for example to Claude Code:

```bash
claude mcp add --transport http vet http://localhost:3000/mcp
```

Or call the tool from a script, with the official client (`npm install @modelcontextprotocol/client`):

```ts
// call.ts
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client({ name: 'my-script', version: '1.0.0' })
await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp')))

console.log((await client.listTools()).tools.map((tool) => tool.name))
console.log(await client.callTool({ name: 'find_animals', arguments: { name: 'Re' } }))

await client.close()
```

## What a tool returns

| The handler returns | The assistant gets |
|---|---|
| an object | the object as data, and the same as JSON text |
| a string | the text |
| an array, a number, `null` | JSON text |
| nothing | an empty text |
| `mcpResult({ content: [...] })` | exactly this: images, several texts, links |

```ts
import { readFile } from 'node:fs/promises'
import { mcpResult } from '@wooksjs/event-mcp'

mcp.tool('x_ray', { inputSchema: { type: 'object' } }, async () => {
  const data = await readFile('./x-ray.png', 'base64')
  return mcpResult({ content: [{ type: 'image', data, mimeType: 'image/png' }] })
})
```

If you describe the result with `outputSchema`, return an object. This schema is not checked either.

## Errors

Throw an error that the assistant can understand, and it can correct itself or tell the user:

```ts
throw new McpToolError('The day is full', { code: 'DAY_FULL', data: { next: '2027-01-04' } })
```

It reads `DAY_FULL: The day is full` and the data as JSON.

- An `HttpError` with a status below 500 works in the same way. So a function that you share with an HTTP route needs no change.
- Any other error is written to the log. The assistant reads only `Internal error`, because the message of the error may tell secrets.

For error classes of your own there is `errorText`. It is asked first. For `undefined` the rules above apply:

```ts
class OutOfStock extends Error {}

const mcp = createMcpApp({
  name: 'Shop',
  errorText: (error) => (error instanceof OutOfStock ? `Not available: ${error.message}` : undefined),
})
```

### Your own log {#log-error}

An unexpected error is logged as a whole, and its message can quote private data, such as a line of a document. With `logError` you decide what is written:

```ts
const mcp = createMcpApp({
  name: 'Shop',
  logError: (error, message) => {
    // Uncaught error in the tool "save": TypeError
    console.error(`${message}: ${error instanceof Error ? error.name : 'no Error'}`)
  },
})
```

It is called for a tool, a prompt and their `visible`, in the context of the call or of the request. The assistant still reads `Internal error`.

## Who can call what

A call is an event of its own, a child of the HTTP request. All composables that read the request work in a tool: `useAuthorization()`, `useCookies()`, or [your own](/wooks/custom-composables) `useUser()`.

Refuse a request without a login in the route. For a tool that only some users have, use `visible`:

```ts
import { createHttpApp, HttpError, useAuthorization } from '@wooksjs/event-http'
import { createMcpApp } from '@wooksjs/event-mcp'
import { defineWook } from '@wooksjs/event-core'

const users = new Map([
  ['token-1', { name: 'Ada', admin: true }],
  ['token-2', { name: 'Bob', admin: false }],
])

const useUser = defineWook(() => {
  const { is, credentials } = useAuthorization()
  const user = is('bearer') ? users.get(credentials() ?? '') : undefined
  if (!user) throw new HttpError(401)
  return user
})

const http = createHttpApp()
const mcp = createMcpApp({ name: 'Shop', instructions: () => `The user is ${useUser().name}.` }, http)

mcp.tool(
  'delete_order',
  {
    description: 'Deletes an order for good.',
    inputSchema: { type: 'object' },
    annotations: { destructiveHint: true },
    visible: () => useUser().admin,
  },
  () => 'Deleted',
)

http.all('/mcp', () => {
  useUser() // 401 without a login
  return mcp.handle()
})
```

For Bob the tool is not in the list, and a call is answered as if there were no such tool. If `visible` throws, the tool is hidden too.

`annotations` are only hints: an assistant may ask its user before it calls a tool with `destructiveHint`. They protect nothing.

### Ask for one more right

An assistant that signs in with OAuth has a token with certain rights, its scopes. When a tool needs another one, answer the HTTP request itself with 403 and the name of the scope. The assistant then asks its user for it and tries again. The result of a tool cannot do this, so there is `authorize`:

```ts
mcp.tool(
  'save_animal',
  {
    inputSchema: { type: 'object' },
    authorize: () => {
      if (useUser().scopes.includes('animals:write')) return
      useResponse().setHeader(
        'www-authenticate',
        'Bearer error="insufficient_scope", scope="animals:write"',
      )
      throw new HttpError(403)
    },
  },
  () => 'Saved',
)
```

Here `useUser()` also gives the scopes of the token. `authorize` runs before a call of a tool that the user can see, in the context of the HTTP request. An error that it throws is the answer to the request, as in any route. The tool stays in the list.

### Requests from web pages

Assistants call from their servers and send no `Origin` header. A browser always sends it, and `mcp.handle()` answers such a request with 403. This protects an app on `localhost` from web pages. List the pages that may call the tools:

```ts
createMcpApp({ name: 'Shop', allowedOrigins: ['https://chat.example.com'] }, http)
```

`allowedOrigins: '*'` allows every page. Use it only when each call needs a token in the `Authorization` header, because the page of a stranger has no token. Never use it with a sign-in by cookie, or for an app without sign-in on your own computer or network: any page that you open could then call the tools.

A page of another site also needs [CORS](/webapp/headers#cors). The browser asks before the call, on a route of its own, because `http.all('/mcp')` belongs to the tools:

```ts
const page = { 'access-control-allow-origin': 'https://chat.example.com' }

http.options('/mcp', () => {
  useResponse().setHeaders({
    ...page,
    'access-control-allow-methods': 'POST',
    'access-control-allow-headers':
      'content-type, authorization, mcp-protocol-version, mcp-method, mcp-name',
  })
})
http.all('/mcp', () => {
  useResponse().setHeaders(page)
  return mcp.handle()
})
```

## Long work

```ts
mcp.tool('import_animals', { inputSchema: { type: 'object' } }, async () => {
  const { signal, progress } = useMcpCall()
  const pages = 10
  for (let page = 1; page <= pages; page++) {
    await fetch(`https://example.com/animals?page=${page}`, { signal })
    progress(page, pages, `Page ${page}`)
  }
  return `${pages} pages imported`
})
```

- `progress(done, total?, message?)` tells the assistant how far the work is. If it did not ask for this, nothing is sent.
- `signal` is aborted when the client closes the connection before the tool has answered. Give it to `fetch` or to your database, and the work stops.

## Prompts

A **prompt** is a ready-made text that a person picks in the program of the assistant, so nobody has to type it again. The assistant chooses a tool, a person chooses a prompt.

```ts
mcp.prompt(
  'plan_check_up',
  {
    title: 'Plan a check-up',
    description: 'Finds an animal and suggests days for its yearly check-up.',
  },
  () => 'Ask me for the name of my animal. Find it, then suggest three days for its check-up.',
)
```

In Claude Code this is the command `/mcp__vet__plan_check_up`, if you added the server with the name `vet`. The text is sent to the assistant as a message of the user.

- The handler returns a string, and may be async. A prompt has no input.
- It is an event of its own like the call of a tool, so it can read the request, for example with `useAuthorization()`. `useMcpCall().prompt` is its name, and `tool` is then `''`.
- `visible` works [as for a tool](#who-can-call-what). There is no `authorize`: throw in the handler.
- The program of the assistant shows an error to the person. The texts follow [the same rules](#errors) as for tools. If the handler returns anything but a string, that is an unexpected error.
- A tool and a prompt may have the same name.

## The route

- `mcp.handle()` reads the body, and nothing reads it before. So a check in the route can look at the headers first. The [body limits](/webapp/body-limits) of the HTTP app apply: 10 MB if you set nothing.
- `visible`, `authorize` and the tool run after the whole body is in, in this order. For a login that may end during a slow upload, check it again there.
- A request brings one message, so at most one call. A list of messages gets the status 400.
- Headers that the route sets with `useResponse()` are sent. The status belongs to the protocol, so a tool cannot change it.
- Several routes can serve the same tools, for example `/mcp/:tenant`. A tool reads the parameter with `useRouteParams()`.
- Call `createMcpApp()` twice for two sets of tools on two routes.

## Test a tool

`prepareTestMcpContext()` runs a function as if it were called as a tool:

```ts
import { prepareTestMcpContext, useMcpCall } from '@wooksjs/event-mcp'

const greet = () => `Hello, ${useMcpCall<{ name: string }>().input.name}`

const runInCall = prepareTestMcpContext({ tool: 'greet', input: { name: 'Ada' } })
runInCall(() => greet()) // 'Hello, Ada'
```

For a prompt, give `{ prompt: 'plan_check_up' }`. If the function reads the request, give a context of [`prepareTestHttpContext()`](/webapp/testing) as `parentCtx`.

## Options

`createMcpApp(options, wooks?)`. The second argument is the HTTP app: both then use the same logger.

| Option | Meaning |
|---|---|
| `name` | the name of the app, as the assistant sees it |
| `version` | its version, `'1.0.0'` if you leave it out |
| `instructions` | a text about the whole app. A function can depend on the user, and may be async |
| `allowedOrigins` | web pages that may use the tools and prompts, or `'*'` for [every page](#requests-from-web-pages) |
| `errorText` | the text for an error of your own |
| `logError` | [writes an unexpected error](#log-error) in place of the logger |
| `logger` | a logger in place of that of the HTTP app |

`mcp.tool(name, options, handler)`. The name has up to 128 letters, digits, `_`, `-` and `.`

| Option | Meaning |
|---|---|
| `title` | the name for people |
| `description` | what the tool does and when to use it |
| `inputSchema` | JSON Schema of the input. Its root must be an object |
| `outputSchema` | JSON Schema of the result. Its root must be an object |
| `annotations` | hints: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` |
| `visible` | whether the user of this request has the tool |
| `authorize` | throws an `HttpError` to refuse the request before a call, for example with 403 |
| `_meta` | data for the program of the assistant. ChatGPT, for example, hands over files for the fields in `{ 'openai/fileParams': ['file'] }` |

`mcp.prompt(name, options, handler)`. The same rule for the name.

| Option | Meaning |
|---|---|
| `title` | the name for people |
| `description` | what the prompt is for |
| `visible` | whether the user of this request has the prompt |

`useMcpCall<T>()` returns `{ tool, prompt, input, clientInfo, signal, progress }`. `clientInfo` is the name and version of the assistant's program. Clients of the protocol versions before 2026-07-28 do not send it with a call.

`mcp.listTools()` gives the tools that the current request can see.

## What it supports

The protocol version 2026-07-28, and the older ones back to 2024-10-07. Every request stands alone, so any number of instances can serve them, without shared state. Tools and prompts over HTTP are supported: no inputs of prompts, no resources, no programs on the command line (stdio).
