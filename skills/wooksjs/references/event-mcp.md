# @wooksjs/event-mcp

Offers functions of the app to AI assistants as tools, and ready-made texts as prompts (Model Context Protocol), on a route of `@wooksjs/event-http`. The wire protocol comes from the peer `@modelcontextprotocol/server` (2.x): never write JSON-RPC by hand.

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

// a text that a person picks in the client (a slash command in Claude Code)
mcp.prompt('plan_check_up', { description: 'Plans a yearly check-up.' }, () =>
  'Ask me for the name of my animal. Find it, then suggest three days for its check-up.',
)

http.all('/mcp', () => mcp.handle())
```

## API

| Symbol | Use |
|---|---|
| `createMcpApp({ name, version?, instructions?, allowedOrigins?, errorText?, logError?, logger? }, http?)` | `instructions`: text or (async) function in the request's context, called only when a client connects |
| `mcp.tool(name, { title?, description?, inputSchema, outputSchema?, annotations?, _meta?, visible?, authorize? }, handler)` | throws for a duplicate name, a name outside `A-Z a-z 0-9 _ - .` (max 128) and a schema whose root is not `type: 'object'` |
| `mcp.prompt(name, { title?, description?, visible? }, handler)` | the handler returns a string (or a promise of one) = one user message. No inputs. Same name rule as a tool; a tool and a prompt may share a name |
| `mcp.handle()` | inside an HTTP handler; return its result |
| `mcp.listTools()` | the tools the current request can see |
| `useMcpCall<T>()` | `{ tool, prompt?, input, clientInfo?, signal, progress(done, total?, message?) }`. In a prompt: `prompt` = its name, `tool` = `''`, `input` = `{}` |
| `mcpResult({ content: [...] })` | a result sent as is: images, several texts, links |
| `new McpToolError(message, { code?, data? })` | error for the assistant: `CODE: message`, then `data` as JSON |
| `prepareTestMcpContext({ tool, input?, parentCtx?, ... })` | runner for tests; `{ prompt: 'name' }` for a prompt |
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

`logError(error, message)` replaces the log line of an unexpected error (whole error by default: its message can quote private data). `message`: `Uncaught error in the tool "save"`.

A failed tool is a normal answer with `isError: true` and HTTP status 200. To refuse the whole request (no login), throw `HttpError(401)` in the route before `mcp.handle()`. To refuse one tool with an HTTP status (a missing OAuth scope: 403 with `WWW-Authenticate: Bearer error="insufficient_scope", scope="x"`), set the header and throw in the tool's `authorize`.

A failed prompt is a JSON-RPC error with the same texts (joined by line breaks): code `-32602` for an expected error, `-32603` with `Internal error` for any other. A result that is no string counts as an unexpected error.

## Rules & Gotchas

| # | Rule |
|---|---|
| 1 | The adapter checks neither input nor result against the schemas. `input` is always an object, its fields are untrusted. |
| 2 | Route with `http.all()`, not `http.post()`: other methods must get 405, not 404. |
| 3 | A call is a child event of the HTTP request: `useAuthorization()`, `useCookies()`, `useRouteParams()` and own composables read the request. `useBody()` / `rawBody()` give the protocol message, not the input: use `useMcpCall().input`. |
| 4 | `visible: () => boolean` runs in the request's context, for the list and before each call. Hidden (or throwing) = the call is answered like an unknown tool. The same for prompts. |
| 5 | `authorize: () => void` runs in the request's context before a call of a visible tool. What it throws answers the HTTP request; the tool stays in the list. |
| 6 | `annotations` are hints for the assistant, no protection. Check rights in `visible`, `authorize` or the handler. |
| 7 | A request with an `Origin` header is refused (403) unless listed in `allowedOrigins`. `'*'` allows every page: only when each call needs an `Authorization` token, never with cookies or for a local app without sign-in. Assistants send none, browsers do; browsers also need CORS on the route. |
| 8 | `signal` is aborted only when the connection closes. The cancel message of clients before protocol 2026-07-28 has no effect. |
| 9 | `clientInfo` is undefined for clients before protocol 2026-07-28 (they work back to 2024-10-07). |
| 10 | Body limits are those of the HTTP request (`requestLimits`, `useRequest().setMaxInflated()` before `mcp.handle()`). |
| 11 | A status set in a tool is ignored; headers and cookies set in the route are sent. |
| 12 | No sessions, inputs of prompts, resources, stdio or list-changed messages. Register all tools and prompts at start. |
| 13 | One message per request: a batch gets 400. `visible`, then `authorize`, then the tool run after the whole body is in. |
| 14 | Tool and prompt are both events of kind `'mcp'`. Tell them apart by `useMcpCall().prompt`; the route in traces is `find_animals` or `prompt:plan_check_up`. |
| 15 | Browsers: `allowedOrigins`, plus `http.options('/mcp')` with `mcp-protocol-version, mcp-method, mcp-name` in `access-control-allow-headers`. |

## See Also

- [event-http.md](event-http.md) — the HTTP app, routes, CORS
- [event-core.md](event-core.md#parent-chain-behavior) — child events and shared composables
- Docs: https://wooks.moost.org/mcp/
