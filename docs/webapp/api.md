# HTTP API

What the four packages for HTTP export. How to use it is explained on the linked pages. Exports that are marked `@internal` in the types and are missing here are for our own packages: do not use them.

| Package | |
|---|---|
| [`@wooksjs/event-http`](#createhttpapp) | the app, the composables, the response, errors |
| [`@wooksjs/http-body`](#http-body) | parses bodies |
| [`@wooksjs/http-static`](#http-static) | sends files |
| [`@wooksjs/http-proxy`](#http-proxy) | passes requests on to another server |

## `createHttpApp()`

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { Wooks } from 'wooks'

const app = createHttpApp({ trustProxy: 1, compression: true }, new Wooks())
```

Both arguments are optional. The second one is the router: a `Wooks`, or another app to share its router. Without it, the app uses the router that [all such apps in the process share](/wooks/shared-router). The result is a `WooksHttp`; `new WooksHttp(options, wooks)` is the same.

### Options

| Option | Default | Meaning |
|---|---|---|
| `requestLimits` | `DEFAULT_LIMITS` | [Body limits](./body-limits): `maxInflated`, `maxCompressed`, `maxRatio`, `readTimeoutMs` |
| `defaultHeaders` | none | [Headers for every answer](./headers). Read once, when the app is created |
| `compression` | `false` | `true`, or [options for compression](./compression#options) |
| `trustProxy` | `false` | The [proxies to trust](./proxy-trust#which-proxies): a number, addresses, `{ addresses, hops }`, or a function |
| `proxyHeaders` | `'x-forwarded'` | Or `'forwarded'`: [which headers](./proxy-trust#which-headers) these proxies send |
| `transformErrorBody` | none | `(body, error, ctx) => body`: changes [every error body](./errors#transforming-every-error-body). Not `async` |
| `exposeErrors` | `false` | `true` sends the text of [unexpected errors](./errors#unexpected-errors) to the client |
| `resolveLocale` | none | `() => string \| undefined`: the [language](./locale) of a request |
| `onNotFound` | none | The handler for requests [without a route](./routing#nothing-matches). It sets the status itself |
| `forwardHeaders` | `DEFAULT_FORWARD_HEADERS` | Headers that a [call in process](./fetch#ssr-header-forwarding) takes over. `false`: none |
| `responseClass` | `WooksHttpResponse` | Your subclass, for another [format of errors](./errors#content-negotiation) |
| `router` | | [Options of the router](./routing#router-options). Only for the shared router, and only for the app that creates it |
| `logger` | the logger of Wooks | The [logger](/wooks/advanced/logging) for the HTTP events |

### Routes

| Method | |
|---|---|
| `get`, `post`, `put`, `patch`, `delete`, `head`, `options` `(path, handler)` | add a [route](./routing). Returns a handle with [`getPath()`](./routing#build-a-path) |
| `all(path, handler)` | a route for all these methods |
| `on(method, path, handler)` | the same, with the method as text |
| `upgrade(path, handler)` | a route for [WebSocket](/wsapp/) connections |

A handler has no arguments. What it can return: [Send a response](./composables/response).

### Server

| Method | |
|---|---|
| `listen(port?, hostname?, backlog?, callback?)` | starts a server. Takes everything that `server.listen()` of Node.js takes. The promise resolves when it listens and rejects when it cannot |
| `close(server?)` | stops the server when the running requests are answered. Without a server it does nothing |
| `getServer()` | the `http.Server`, or `undefined` before `listen()` |
| `attachServer(server)` | tells the app about a [server of your own](./custom-server) |
| `getServerCb(onNoMatch?)` | the `(req, res)` function for it. [`onNoMatch(req, res)`](./custom-server#getservercb-onnomatch) gets the requests without a route |
| `getUpgradeCb()` | the function for the event `upgrade` of the server. Call it after `createWsApp()` |
| `hasUpgradeHandler()` | whether the app has a WebSocket adapter |
| `ws(adapter)` | connects a WebSocket adapter of your own. `createWsApp(app)` does it by itself |

### Calls in process

| Method | |
|---|---|
| `request(input, init?)` | [calls a route](./fetch). Takes a path, an address or a `Request`. Gives a `Response`, or `null` without a route |
| `fetch(request, peer?)` | the same for a `Request`. `peer` is `{ remoteAddress?, encrypted? }`: [who sent it](./custom-server#bun-and-deno) |
| `withHttpContext(req, res, fn)` | runs `fn` in an event for this request, without a route. Gives [`{ result, response }`](./custom-server#render-pages) |

`getWooks()` and `getLogger(topic)` come from [`WooksAdapterBase`](/wooks/api#wooksadapterbase).

## Composables

Each one also takes the [event context](/wooks/advanced/wooks-context) as its last argument.

| Composable | Gives |
|---|---|
| [`useRequest()`](./composables/request#method-address-and-headers) | `raw`, `method`, `url`, `headers`, `reqId()`, `rawBody()`, `bodyStream(options?)`, `onLateBody(check)`, `isCompressed()`, `getIp()`, `protocol()`, `host()`, `getIpList()`, and a `get…()` and `set…()` for each [body limit](./body-limits#one-route) |
| [`useHeaders()`](./composables/request#method-address-and-headers) | the request headers, with names in lower case |
| [`useUrlParams()`](./composables/request#query-parameters) | `params()`, `toJson()`, `raw()` |
| [`useCookies()`](./cookies#read) | `getCookie(name)`, `raw` |
| [`useAuthorization()`](./composables/request#authorization) | `authorization`, `type()`, `credentials()`, `is(type)`, `basicCredentials()` |
| [`useAccept()`](./composables/request#accept-header) | `accept`, `has(type)` |
| [`useAcceptLanguage()`](./locale#choose-from-your-languages) | `acceptLanguage`, `languages()`, `negotiate(available, fallback?)` |
| [`useResponse()`](#httpresponse) | the `HttpResponse` of the request |
| `useHttpContext()` | the event context, the same as `current()` |
| [`useRouteParams<T>()`](./routing) | `{ params: T, get(name) }`. `get()` has the type of this parameter. Without `T`, each value is `string \| string[]` |
| [`useLogger(topic?)`](/wooks/generic-wooks#uselogger), [`useLocale()`](./locale#read-and-change-it) | the logger and the language, from `@wooksjs/event-core` |

## `HttpResponse`

What `useResponse()` gives. The methods that set something return the response, so they can be chained.

| Status and body | |
|---|---|
| `setStatus(code)`, `status` | the [status](./composables/response#status) |
| `setBody(value)`, `body` | the body. It is sent when the handler returns nothing, or [the response itself](./composables/response#return-the-response-object) |

| Headers | |
|---|---|
| `setHeader(name, value)`, `setHeaders(headers)`, `getHeader(name)`, `headers()`, `removeHeader(name)` | [headers](./composables/response#headers) |
| `setContentType(value)`, `getContentType()` | `Content-Type` |
| `vary(...names)` | adds to [`Vary`](./caching#vary) |
| `enableCors(origin = '*')` | sets [`Access-Control-Allow-Origin`](./headers#cors) |
| `setCacheControl(directives)`, `setExpires(value)`, `setAge(value)`, `setPragmaNoCache(value = true)` | [headers for caches](./caching#cache-control) |

| Cookies | |
|---|---|
| `setCookie(name, value, attributes?)`, `setCookieRaw(line)` | [set a cookie](./cookies#set) |
| `getCookie(name)`, `removeCookie(name)` | read or take back a cookie of `setCookie()`. They do not find those of `setCookieRaw()`, nor cookies that came from a [call in process](./fetch#cookie-propagation) |
| `clearCookies()` | takes back all of them |
| `getSetCookieStrings()` | these cookies as lines for `Set-Cookie`. For [answers that you send yourself](./custom-server#render-pages) |

| Sending | |
|---|---|
| `setCompression(value)`, `compression` | [compression of this answer](./compression#one-answer) |
| `onClose(callback)` | runs [when the answer is over](./streaming#when-the-response-is-over), with `{ finished, error? }` |
| `getRawRes(passthrough = false)` | the [`ServerResponse` of Node.js](./streaming#raw-response) |
| `responded` | whether the answer was sent or taken over |

These methods are for adapters. In a handler, return or throw instead:

| | |
|---|---|
| `send()` | sends the answer. A second call throws |
| `sendError(error, ctx)` | sends an `HttpError` |
| `toWebResponse()` | gives a `Response` of `fetch` instead of sending |

### `WooksHttpResponse`

The subclass that apps use. It sends errors as [JSON, HTML or text](./errors#content-negotiation). Extend it and override `renderError(body, ctx)` for a format of your own. `WooksHttpResponse.registerFramework({ version, poweredBy, link, image })` changes the name on the HTML error page.

## `HttpError`

```ts
import { HttpError } from '@wooksjs/event-http'

new HttpError() // 500
new HttpError(404, 'Order not found')
new HttpError(422, { message: 'Too short', code: 'MIN_LENGTH', params: { min: 3 } })
```

The type allows the standard 4xx and 5xx codes. `error.body` is [what the client gets](./errors), with `statusCode`, `message` and `error`. `HttpError<T>` describes additional fields of the body.

## Functions

| Function | |
|---|---|
| `securityHeaders(options?)` | the recommended [security headers](./headers#security-headers) as an object |
| `prerenderJson(object, { etag? })` | [serializes a large object once](./prerendered-json) and returns it |
| `checkPreconditions(method, headers, { etag?, lastModified?, exists? })` | `304`, `412` or `undefined`, for [caching](./caching#skip-the-work) and [writes](./lost-updates) |
| `parseHttpDate(text)` | a date from a header in milliseconds, or `undefined` |
| `renderCacheControl(directives)` | the text of a [`Cache-Control`](./caching#cache-control) header |
| `isCompressibleType(contentType)` | the default `filter` of the [compression](./compression#options) |
| `negotiateEncoding(header, supported)` | the [encoding](./compression#which-encoding-a-client-gets) for an `Accept-Encoding` header |
| `getDefaultHttpStatus(method, hasBody)` | the [status](./composables/response#status) that an answer gets by itself |
| `compileTrustProxy(value)` | a `trustProxy` value as a function `(address, hop) => boolean`, or `undefined` for one that trusts nobody |
| `resolveForwarded(req, trust, proxyHeaders?, onIssue?)` | `{ ip, protocol, host }` of the client, [outside a handler](./proxy-trust#outside-a-handler). `onIssue` is told about headers that do not parse and about errors of `trust` |
| `recordToWebHeaders(headers)` | an object of headers as a `Headers` of `fetch`. A list becomes several headers |
| `seedRawBody(ctx, raw)` | sets what [`rawBody()`](./child-body#options) gives in this event |

### Create a request yourself

| Function | |
|---|---|
| `prepareTestHttpContext(options)` | for [tests](./testing#one-composable): gives a function that runs your code in a request |
| `createHttpContext(options, values, fn)` | for adapters: runs `fn` in a new HTTP event. The options of an app do not apply to it |

`options` of `createHttpContext()` are the [`EventContextOptions`](/wooks/advanced/wooks-context#create-an-event) with the logger, `values` are the ones of `httpKind`:

```ts
import { createServer } from 'node:http'
import { createHttpContext, HttpResponse, useRequest, useResponse } from '@wooksjs/event-http'

createServer((req, res) => {
  const response = new HttpResponse(res, req, console)
  createHttpContext({ logger: console }, { req, response, requestLimits: undefined }, () => {
    useResponse().setBody({ url: useRequest().url }).send()
  })
}).listen(3000)
```

In an app, use [`withHttpContext()`](./custom-server#render-pages) instead.

## Values

| | |
|---|---|
| `DEFAULT_LIMITS` | `maxInflated` 10 MB, `maxCompressed` 1 MB, `maxRatio` 100, `readTimeoutMs` 10,000 |
| `DEFAULT_FORWARD_HEADERS` | `authorization`, `cookie`, `accept-language`, `x-forwarded-for`, `x-request-id` |
| `DEFAULT_HTTP_STATUS` | the status by method for answers with a body: `POST` 201, `GET`, `PUT`, `PATCH`, `DELETE` 200 |
| `EHttpStatusCode`, `httpStatusCodes` | [names and texts](./composables/response#status) of the status codes |
| `httpKind` | the [event kind](/wooks/advanced/wooks-context#event-kinds) of HTTP. Its [keys](./more-hooks#http-context-access) are `req`, `response` and `requestLimits` |
| `WooksURLSearchParams` | the class of `useUrlParams().params()`: `URLSearchParams` with [`toJson()`](./composables/request#query-parameters) |

## `@wooksjs/http-body` {#http-body}

| Export | |
|---|---|
| `useBody()` | `is(type)`, [`parseBody<T>()`](./body), `rawBody()`, [`file(options?)`](./uploads), [`parts(options?)`](./uploads#several-files-and-fields) |
| `BodyPart` | an [uploaded file or a field](./uploads#the-uploaded-file): `name`, `filename`, `contentType`, `stream`, `text(maxSize?)`, `saveTo(path)` |
| `seedBody(ctx, body, { raw?, contentType? })` | gives a [child event a body of its own](./child-body) |

## `@wooksjs/http-static` {#http-static}

`serveFile(path, options?)` sends a [file](./static). Return its result from the handler. [Options](./static#options): `baseDir`, `index`, `defaultExt`, `listDirectory`, `cacheControl`, `expires`, `pragmaNoCache`, `headers`, `allowDotDot`.

## `@wooksjs/http-proxy` {#http-proxy}

`useProxy()` gives `proxy(target, options?)`, which [passes the request on](./proxy) and returns a promise of a `Response`. [Options](./proxy#what-is-passed-on): `reqHeaders`, `reqCookies`, `resHeaders`, `resCookies`, `method`, `allowedHosts`, `debug`.

## Types

| For | Types |
|---|---|
| the app | `TWooksHttpOptions`, `TTransformErrorBody`, `TFetchPeer`, `TProstoRouterOptions` (from `wooks`) |
| errors | `TWooksErrorBody` (the fields of an error body), `TWooksErrorBodyExt` (with `error` always set), `THttpErrorBody<T>` (the type of `error.body`), `THttpErrorBodyInput` (what the constructor takes) |
| proxies | `TTrustProxy`, `TTrustProxyCapped` (`{ addresses, hops }`), `TTrustProxyFn`, `TProxyHeaders`, `TForwardedInfo`, `TForwardedRequest`, `TForwardedIssue` |
| cookies | `TCookieAttributes` and `TCookieAttributesInput` (all optional), `TSetCookieData` (what `getCookie()` of the response gives) |
| caching and durations | `TCacheControl`, `TPrerenderJsonOptions`, `TTimeMultiString` (`'1h 30m'`), `TTimeUnit` |
| compression | `THttpCompressionOptions`, `THttpCompressionEncoding`, `TResolvedHttpCompression` (all options set) |
| request | `TRequestLimits`, `TBodyStreamOptions`, `KnownAcceptType`, `KnownAuthType` (`'basic' \| 'bearer'`) |
| response | `THttpResponseCloseInfo`, `THttpResponseCloseCallback`, `SecurityHeadersOptions` |
| tests and adapters | `TTestHttpContext`, `THttpEventData`, `EventContext`, `EventContextOptions` |
| `@wooksjs/http-body` | `TFileOptions`, `TPartsOptions`, `TPartsLimits`, `TSeedBodyOptions`, `KnownContentType` |
| `@wooksjs/http-static` | `TServeFileOptions` |
| `@wooksjs/http-proxy` | `TWooksProxyOptions`, `TWooksProxyControls` |
