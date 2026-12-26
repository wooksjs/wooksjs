# @wooksjs/event-mcp

Offers functions of the app to AI assistants as tools (Model Context Protocol) on a route of `@wooksjs/event-http`. The wire protocol comes from the peer `@modelcontextprotocol/server` (2.x): never write JSON-RPC by hand.

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createMcpApp, McpToolError, useMcpCall } from '@wooksjs/event-mcp'

const http = createHttpApp()
const mcp = createMcpApp({ name: 'Vet practice' }, http) // the options first, then the HTTP app

mcp.tool(
  'find_animals',
  {
    description: 'Finds animals by name.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    annotations: { readOnlyHint: true },
  },
  () => {
    const { input } = useMcpCall<{ name?: unknown }>()
    if (typeof input.name !== 'string') throw new McpToolError('name: expected a text')
    return { found: findAnimals(input.name) }
  },
)

http.all('/mcp', () => mcp.handle())
```

## API

| Symbol | Use |
|---|---|
| `createMcpApp({ name, version?, instructions?, allowedOrigins?, errorText?, logger? }, http?)` | `instructions`: text or (async) function in the request's context, called only when a client connects |
| `mcp.tool(name, { title?, description?, inputSchema, outputSchema?, annotations?, _meta?, visible?, authorize? }, handler)` | throws for a duplicate name, a name outside `A-Z a-z 0-9 _ - .` (max 128) and a schema whose root is not `type: 'object'` |
| `mcp.handle()` | inside an HTTP handler; return its result |
| `mcp.listTools()` | the tools the current request can see |
| `useMcpCall<T>()` | `{ tool, input, clientInfo?, signal, progress(done, total?, message?) }` |
| `mcpResult({ content: [...] })` | a result sent as is: images, several texts, links |
| `new McpToolError(message, { code?, data? })` | error for the assistant: `CODE: message`, then `data` as JSON |
| `prepareTestMcpContext({ tool, input?, parentCtx?, ... })` | runner for tests |
| `mcpKind`, `createMcpContext` | event kind `'mcp'` (slot `call`), for adapters on top |

## Results

Object → `structuredContent` plus the same JSON as text. String → text. Array, number, `null` → JSON text. `undefined` → empty text. With `outputSchema` return an object.

## Errors

| Thrown or returned | The assistant reads | Log |
|---|---|---|
| anything `errorText(error)` gives a string for | that string | no |
| `McpToolError` | code, message, data | no |
| `HttpError` below 500 | code and message | no |
| anything else, also `HttpError` >= 500 | `Internal error` | error |

A failed tool is a normal answer with `isError: true` and HTTP status 200. To refuse the whole request (no login), throw `HttpError(401)` in the route before `mcp.handle()`. To refuse one tool with an HTTP status (a missing OAuth scope: 403 with `WWW-Authenticate: Bearer error="insufficient_scope", scope="x"`), set the header and throw in the tool's `authorize`.

## Rules & Gotchas

| # | Rule |
|---|---|
| 1 | The adapter checks neither input nor result against the schemas. `input` is always an object, its fields are untrusted. |
| 2 | Route with `http.all()`, not `http.post()`: other methods must get 405, not 404. |
| 3 | A call is a child event of the HTTP request: `useAuthorization()`, `useCookies()`, `useRouteParams()` and own composables read the request. `useBody()` / `rawBody()` give the protocol message, not the input: use `useMcpCall().input`. |
| 4 | `visible: () => boolean` runs in the request's context, for the list and before each call. Hidden (or throwing) = the call is answered like an unknown tool. |
| 5 | `authorize: () => void` runs in the request's context before a call of a visible tool. What it throws answers the HTTP request; the tool stays in the list. |
| 6 | `annotations` are hints for the assistant, no protection. Check rights in `visible`, `authorize` or the handler. |
| 7 | A request with an `Origin` header is refused (403) unless listed in `allowedOrigins`. `'*'` allows every page: only when each call needs an `Authorization` token, never with cookies or for a local app without sign-in. Assistants send none, browsers do; browsers also need CORS on the route. |
| 8 | `signal` is aborted only when the connection closes. The cancel message of clients before protocol 2026-07-28 has no effect. |
| 9 | `clientInfo` is undefined for clients before protocol 2026-07-28 (they work back to 2024-10-07). |
| 10 | Body limits are those of the HTTP request (`requestLimits`, `useRequest().setMaxInflated()` before `mcp.handle()`). |
| 11 | A status set in a tool is ignored; headers and cookies set in the route are sent. |
| 12 | No sessions, prompts, resources, stdio or list-changed messages. Register all tools at start. |
| 13 | One message per request: a batch gets 400. `visible`, then `authorize`, then the tool run after the whole body is in. |
| 14 | Browsers: `allowedOrigins`, plus `http.options('/mcp')` with `mcp-protocol-version, mcp-method, mcp-name` in `access-control-allow-headers`. |

## See Also

- [event-http.md](event-http.md) — the HTTP app, routes, CORS
- [event-core.md](event-core.md#parent-chain-behavior) — child events and shared composables
- Docs: https://wooks.moost.org/mcp/
