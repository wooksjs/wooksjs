---
name: wooksjs
description: >-
  Use for wooksjs / any @wooksjs package:
  @wooksjs/event-core (EventContext, key/cached, defineWook,
  defineEventKind, useRouteParams, useLogger, useLocale),
  @wooksjs/event-http (createHttpApp, useRequest, useHeaders, trustProxy,
  useCookies, useAuthorization, useAccept(Language),
  useResponse, onClose, HttpError code/params, transformErrorBody, ETag/304,
  compression, prepareTestHttpContext, app.fetch, SSR,
  withHttpContext), @wooksjs/http-body (useBody, seedBody),
  @wooksjs/http-static (serveFile), @wooksjs/http-proxy (useProxy),
  @wooksjs/event-cli (createCliApp, useCliOptions),
  @wooksjs/event-ws (WooksWs, onMessage, useWsConnection, useWsRooms,
  WsError), @wooksjs/event-wf (createWfApp, useWfState, pause/resume,
  StepRetriableError, attachCleanup,
  outlets, swapStrategy, WF_ error codes, mintWfToken),
  @wooksjs/event-mcp (createMcpApp, MCP tools and prompts),
  @wooksjs/ws-client (createWsClient, RPC), "A second copy of
  @wooksjs/event-core" / "Incompatible versions" warnings. Not for moostjs
  or generic Node servers.
---

# wooksjs

Typed composable framework for Node.js. Every piece of request/event data is accessed through composable functions — no `req`/`res` parameters, no middleware chains. Adapters: HTTP, CLI, WebSocket, Workflows, MCP (tools for AI assistants). Plus a standalone WebSocket client.

## Install

| Package                | Install                                                | Notes                                                                        |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `@wooksjs/event-http`  | `npm i @wooksjs/event-http`                            | —                                                                            |
| `@wooksjs/event-cli`   | `npm i @wooksjs/event-cli`                             | —                                                                            |
| `@wooksjs/event-ws`    | `npm i @wooksjs/event-ws @wooksjs/event-http ws`       | `ws` is a peer                                                               |
| `@wooksjs/event-wf`    | `npm i @wooksjs/event-wf @wooksjs/event-http @wooksjs/http-body` | both are required peers                                            |
| `@wooksjs/event-mcp`   | `npm i @wooksjs/event-mcp @wooksjs/event-http @modelcontextprotocol/server` | both are required peers, `@modelcontextprotocol/server` >= 2.6 |
| `@wooksjs/http-body`   | `npm i @wooksjs/http-body`                             | peers `@wooksjs/event-core`, `@wooksjs/event-http`                           |
| `@wooksjs/http-static` | `npm i @wooksjs/http-static`                           | peer `@wooksjs/event-http`                                                   |
| `@wooksjs/http-proxy`  | `npm i @wooksjs/http-proxy`                            | peer `@wooksjs/event-http`                                                   |
| `@wooksjs/ws-client`   | `npm i @wooksjs/ws-client`                             | native `WebSocket`; Node.js < 22 needs `ws`                                  |

- Add every package you import: `@wooksjs/event-core` for `defineWook` / `key` / `cached` / `current`, `wooks` for `Wooks` / `clearGlobalWooks`. The adapters do not re-export them.
- Keep `wooks` and all `@wooksjs/*` packages at one version, update them in one step.
- ES modules: `"type": "module"`. Node.js 22.18+ runs TypeScript directly; then import own files with `.ts`.

### Dependency map

```
event-core  <-  wooks  <-  adapters: event-http, event-cli, event-ws, event-wf
                           event-http  <-  event-mcp; utilities: http-body, http-static, http-proxy

ws-client: standalone (no event-core dependency)
```

## Architecture

Handlers take no arguments: data comes from composables, cached per `EventContext` — a typed slot container (`key`/`cached`/`cachedBy`/`slot`) propagated via `AsyncLocalStorage`; call `current()` to get it anywhere without parameter passing. A child event (WebSocket message, workflow started with `eventContext: current()`) reads what its parent has. Details: [event-core.md](references/event-core.md).

## Quick start

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()
app.get('/hello/:name', () => `Hello, ${useRouteParams().get('name')}!`)
app.listen(3000)
```

Most reference files end with a Rules & Gotchas table — read it before writing code.

## Key imports

```ts
// event-core — context engine, custom adapters
import { key, cached, cachedBy, slot, defineEventKind, defineWook,
  EventContext, run, current, tryGetCurrent, createEventContext,
  useRouteParams, useEventId, useLogger, useLocale, routeParamsKey, eventTypeKey,
  ContextInjector, getContextInjector, replaceContextInjector, resetContextInjector } from '@wooksjs/event-core'

// event-http — HTTP server + request/response composables
import { createHttpApp, useRequest, useResponse, useHeaders, useCookies,
  useUrlParams, useAuthorization, useAccept, useAcceptLanguage, useLocale,
  HttpError, prerenderJson, checkPreconditions, getDefaultHttpStatus,
  prepareTestHttpContext, DEFAULT_FORWARD_HEADERS } from '@wooksjs/event-http'

// http-body — parsed request bodies (JSON, form-data, urlencoded)
import { useBody, seedBody } from '@wooksjs/http-body'

// http-static — file serving
import { serveFile } from '@wooksjs/http-static'

// http-proxy — reverse proxy
import { useProxy } from '@wooksjs/http-proxy'

// event-cli — command-line apps
import { createCliApp, useCliOptions, useCliOption,
  useCliHelp, useAutoHelp, useCommandLookupHelp } from '@wooksjs/event-cli'

// event-ws — WebSocket server
import { createWsApp, WsError, useWsConnection, useWsMessage, useWsRooms, useWsServer,
  currentConnection, prepareTestWsConnectionContext, prepareTestWsMessageContext } from '@wooksjs/event-ws'

// event-wf — workflows
import { createWfApp, useWfState, StepRetriableError,
  createOutletHandler, createHttpOutlet, createEmailOutlet, HandleStateStrategy,
  outletHttp, outletEmail, useWfFinished, mintWfToken, WF_TRIGGER_ERRORS } from '@wooksjs/event-wf'

// event-mcp — tools for AI assistants (MCP)
import { createMcpApp, useMcpCall, McpToolError, mcpResult, prepareTestMcpContext } from '@wooksjs/event-mcp'

// ws-client — standalone WS client (browser + Node)
import { createWsClient } from '@wooksjs/ws-client'
```

## References

Read the reference file that matches the task. Do not load all files — only what is needed.

| Domain            | File                                              | Load when...                                                        |
| ----------------- | ------------------------------------------------- | -------------------------------------------------------------------- |
| Routing           | [router.md](references/router.md)                 | Route patterns, params, wildcards, regex, path builders, config; two apps in one process / tests sharing the global router ("already registered by another app on the shared router" warning, `clearGlobalWooks()`) |
| Context engine    | [event-core.md](references/event-core.md)         | Working with slots, composables, EventContext, custom adapters       |
| HTTP core/routing | [event-http.md](references/event-http.md)         | Creating HTTP apps, routing, server lifecycle, in-process calls + SSR, CORS, security headers, Express/Fastify/h3 |
| HTTP request      | [http-request.md](references/http-request.md)     | Reading headers, cookies, query params, raw body, authorization, client IP/protocol/host behind proxies (trustProxy), Accept-Language |
| HTTP response     | [http-response.md](references/http-response.md)   | Status, headers, cookies, cache + duration units, conditional GET/304/ETag, response compression, HttpError codes + transformErrorBody, streaming, testing |
| Body parsing      | [http-body.md](references/http-body.md)           | Parsing request bodies (useBody): JSON, form-data, urlencoded types; seeding a child context's body (seedBody) |
| Static files      | [http-static.md](references/http-static.md)       | Serving files/directories (serveFile), ranges, cache headers         |
| HTTP proxy        | [http-proxy.md](references/http-proxy.md)         | Proxying/forwarding requests, header/cookie filtering, allowedHosts  |
| CLI apps          | [event-cli.md](references/event-cli.md)           | Building CLI tools, command routing, options, help system, testing   |
| WebSocket server  | [event-ws.md](references/event-ws.md)             | WS server, login + `Origin`, rooms, broadcasting, several instances (Redis), wire protocol |
| Workflow core     | [event-wf.md](references/event-wf.md)             | Steps, flows, schema syntax, pause/resume, useWfState                |
| Workflow outlets  | [wf-outlets.md](references/wf-outlets.md)         | Forms and email links, state stores + `hashHandles`, tokens (swapStrategy, renewStateToken), trigger handler, WF_ refusal codes, access lists (allow/resumeOnly/startOnly/block), around/beforeResume/beforePersist/renderEnvelope, mintWfToken |
| Workflow advanced | [wf-advanced.md](references/wf-advanced.md)       | Parent context, spies, error handling, testing                       |
| MCP tools         | [event-mcp.md](references/event-mcp.md)           | Offering functions to AI assistants: tools, prompts, input/result, errors for the model, visibility per user, progress, `Origin` |
| WS client         | [ws-client.md](references/ws-client.md)           | Browser/Node WS client, RPC, subscriptions, reconnection             |

## Cross-cutting pointers

- Parent context chains (HTTP → workflow, HTTP → WS): [wf-advanced.md](references/wf-advanced.md#parent-context-sharing)
- Shared router across adapters (`createCliApp({}, http)` etc.): [router.md](references/router.md#shared-router). Two apps of one kind, and every app in a test: `createHttpApp({}, new Wooks())`
- Performance — resolve context once per handler: [event-http.md](references/event-http.md#performance-resolve-context-once)
- Auto-status inference (method × body → status): [event-http.md](references/event-http.md#auto-status-inference)
- Security defaults that are yours to set: `baseDir` of `serveFile` ([http-static.md](references/http-static.md)), `..` in proxied paths ([http-proxy.md](references/http-proxy.md#rules--invariants)), `Origin` with cookie login over WebSocket ([event-ws.md](references/event-ws.md#login-of-a-browser-client)), `allow` + `defaultTtl` + a store created once for workflow triggers ([wf-outlets.md](references/wf-outlets.md#quick-start)), preflight for CORS ([event-http.md](references/event-http.md#cors))
- WS wire protocol (3 message shapes): [event-ws.md](references/event-ws.md#wire-protocol)
- Inside an Express, Fastify or h3 app: [event-http.md](references/event-http.md#inside-express-fastify-h3)

## See also

- Docs site: https://wooks.moost.org
- Source: https://github.com/wooksjs/wooksjs
