## [0.8.35](https://github.com/wooksjs/wooksjs/compare/v0.8.34...v0.8.35) (2026-12-27)


### Bug Fixes

* **event-mcp:** a result with a symbol key reaches older clients ([e6439f2](https://github.com/wooksjs/wooksjs/commit/e6439f2f45963193bcbf96a8ad301d709b40e9b5))
* **event-mcp:** the 405 says to send POST ([cd969ae](https://github.com/wooksjs/wooksjs/commit/cd969ae20500dff2588c267ed7e4451104e0ce7e))
* **event-mcp:** the status of a refused message is set on the response too ([31e3d81](https://github.com/wooksjs/wooksjs/commit/31e3d816d71ee75b21b74634508d621da3e03c0f))


### Performance Improvements

* **event-mcp:** no copy of the body, the headers and a plain result ([c5f6577](https://github.com/wooksjs/wooksjs/commit/c5f657724ecaa6e4c9c95ef70e6c04032532211f))
* **event-ws:** the route method of a message event is looked up once ([9375a5c](https://github.com/wooksjs/wooksjs/commit/9375a5c964bf83c41f33ca047ed3ef7546a54e2e))
* **http-body:** the chunks of an upload are no longer copied ([c4a9c51](https://github.com/wooksjs/wooksjs/commit/c4a9c51542703d09893e299b0839235264a7a8d4))
## [0.8.34](https://github.com/wooksjs/wooksjs/compare/v0.8.33...v0.8.34) (2026-12-27)


### Features

* **event-mcp:** logError may be async ([80ebe0d](https://github.com/wooksjs/wooksjs/commit/80ebe0d119a985a7086e62e8f7579b80ca3bc59c))
* **event-mcp:** logError writes an unexpected error to a log of your own ([319dbf9](https://github.com/wooksjs/wooksjs/commit/319dbf9dec5cb425ebb88b5f60f4e4a112e28d3b))
## [0.8.33](https://github.com/wooksjs/wooksjs/compare/v0.8.32...v0.8.33) (2026-12-27)


### Features

* **event-mcp:** prompts, ready-made texts that a person picks in the client ([2443609](https://github.com/wooksjs/wooksjs/commit/2443609934ca7129b31878d60e88d42f72e13fb6))
## [0.8.32](https://github.com/wooksjs/wooksjs/compare/v0.8.31...v0.8.32) (2026-12-26)


### Bug Fixes

* @prostojs/router 0.3.10: a wildcard matches an encoded line break ([04f395c](https://github.com/wooksjs/wooksjs/commit/04f395c716f67ff70f4be57790d2cfa6d2e453f9))
## [0.8.31](https://github.com/wooksjs/wooksjs/compare/v0.8.30...v0.8.31) (2026-12-26)


### Features

* **event-mcp:** allowedOrigins '*' for servers where each call needs a token ([92724d8](https://github.com/wooksjs/wooksjs/commit/92724d8fe04a4cb6b580a63153252f23e388bacf))
## [0.8.30](https://github.com/wooksjs/wooksjs/compare/v0.8.29...v0.8.30) (2026-12-26)


### Bug Fixes

* **event-mcp:** one message per request, and only its checked call can run ([86c4740](https://github.com/wooksjs/wooksjs/commit/86c4740facb6c0a21ca9edd144cc680250c977e9))


### Features

* **event-mcp:** authorize refuses the HTTP request of a tool call ([f2c3acb](https://github.com/wooksjs/wooksjs/commit/f2c3acb31208663a5affba8a261423680ccfb59f))
* **event-mcp:** offer functions of an app to AI assistants as MCP tools ([dc64080](https://github.com/wooksjs/wooksjs/commit/dc64080924329d7ebf7b0bfd37d4d55a0f8000bd))
## [0.8.29](https://github.com/wooksjs/wooksjs/compare/v0.8.28...v0.8.29) (2026-12-25)


### Features

* **event-http:** useRequest().onLateBody() runs a guard's check again once a slow body is in ([ad2649d](https://github.com/wooksjs/wooksjs/commit/ad2649d91349b919df0250599de7732f0c6c6a16))
## [0.8.28](https://github.com/wooksjs/wooksjs/compare/v0.8.27...v0.8.28) (2026-12-25)


### Bug Fixes

* **event-wf:** a failed start is recorded, not read from the step position ([8d87349](https://github.com/wooksjs/wooksjs/commit/8d87349bf2309d803cde57f65bfd7f7fd4778802))
* **event-wf:** a start that failed at its first step takes its input again ([5a90d43](https://github.com/wooksjs/wooksjs/commit/5a90d437a3ac7867ba9d1cbb016941ef0fee4a24))
* **event-wf:** the input of a start is no answer to the run that a cookie continues ([37edd9b](https://github.com/wooksjs/wooksjs/commit/37edd9bb6ddb62c70f26bf82c972253a431bbb99))


### Features

* **event-wf:** the answer of a retriable error says whether to send the input again ([fc45f3a](https://github.com/wooksjs/wooksjs/commit/fc45f3af004fa0244bdbd6f46a7977edf53aeebd))
## [0.8.27](https://github.com/wooksjs/wooksjs/compare/v0.8.26...v0.8.27) (2026-12-24)


### Bug Fixes

* **event-cli:** an alias takes optional arguments and wildcards; a thrown text is printed ([5e6823a](https://github.com/wooksjs/wooksjs/commit/5e6823a003c2ebb67dd2f498a220bd370a9e8b5e))
* **event-http:** a body set with setBody() is sent when the handler returns nothing ([fb2ff5a](https://github.com/wooksjs/wooksjs/commit/fb2ff5a9906f1103b3e1cf53dcd553ba8d4f4cab))
* **event-http:** cookies and Vary of the framework in front are kept next to ours ([9f9258a](https://github.com/wooksjs/wooksjs/commit/9f9258aa5531e6a8b16aef4333ae90d16034aedf))
* **event-http:** forwardHeaders takes header names in any case ([97bd8db](https://github.com/wooksjs/wooksjs/commit/97bd8db4edd7baa3dfc6247e686bce6142db99ab))
* **event-wf:** mintWfToken names the missing outlet; JSDoc names the current docs pages ([ff1e52b](https://github.com/wooksjs/wooksjs/commit/ff1e52b50c57c5d10a60b9f996d068b872efd069))
* **event-wf:** plain step id next to a pattern, live indexes() on start, free type of the next input ([943b45b](https://github.com/wooksjs/wooksjs/commit/943b45b126fa4e9716bb65de4ba710305e1e52ec))
* **event-wf:** the trigger passes body errors on and awaits initialContext ([0150ca6](https://github.com/wooksjs/wooksjs/commit/0150ca6ad15ed598fdc126046984ee8f773e1335))
* **event-ws:** a returned error refuses the upgrade; listen() answers plain HTTP with 426 ([d78eec3](https://github.com/wooksjs/wooksjs/commit/d78eec3202bec4d01355d647c378bfe0da0098bb))
* **event-ws:** message events named like HTTP methods get routes of their own; getLogger() topics ([f8b867f](https://github.com/wooksjs/wooksjs/commit/f8b867fa761a8f6b828de535cdc7b5558bcf4203))


### Features

* **event-wf:** the workflow token cookie is Secure over HTTPS, token.secure sets it ([000e0c1](https://github.com/wooksjs/wooksjs/commit/000e0c1fa9a7b1e52ef8c99726eb0473f1ac1f51))
## [0.8.26](https://github.com/wooksjs/wooksjs/compare/v0.8.25...v0.8.26) (2026-12-24)


### Bug Fixes

* binary formats in ws-client, schemaId is the registered flow id, params in withHttpContext() ([a876b2c](https://github.com/wooksjs/wooksjs/commit/a876b2c54867decd8f437571603bff3e4f260bfa))
## [0.8.25](https://github.com/wooksjs/wooksjs/compare/v0.8.24...v0.8.25) (2026-12-24)


### Bug Fixes

* cachedBy and event ids stay in their event, CLI errors and options, raw headers in fetch() ([5a2295a](https://github.com/wooksjs/wooksjs/commit/5a2295abba3b3b99f318b8d6ebf986f89deaf762))
## [0.8.24](https://github.com/wooksjs/wooksjs/compare/v0.8.23...v0.8.24) (2026-12-24)


### Bug Fixes

* a refused WebSocket upgrade answers with its status, clearer error for a pause without outlet ([71ef947](https://github.com/wooksjs/wooksjs/commit/71ef9474fdbe4da95f6d5f36e890f48515b96f77))
* close() of an app that never listened resolves ([b70986d](https://github.com/wooksjs/wooksjs/commit/b70986dcfe31fd33407825ffa2fdbebeaa0033cc))
## [0.8.23](https://github.com/wooksjs/wooksjs/compare/v0.8.22...v0.8.23) (2026-12-24)


### Bug Fixes

* **event-http:** an upgrade refused with a WsError is a debug line, no error in the log ([793c656](https://github.com/wooksjs/wooksjs/commit/793c65602ca4c1f157e98e25f272548cff6055ca))
## [0.8.22](https://github.com/wooksjs/wooksjs/compare/v0.8.21...v0.8.22) (2026-12-24)


### Features

* **event-http:** unexpected errors answer with a neutral text, exposeErrors sends their own ([0a4b6bd](https://github.com/wooksjs/wooksjs/commit/0a4b6bdfbaef5bb675f48364bff9459a993dbe8a))
## [0.8.21](https://github.com/wooksjs/wooksjs/compare/v0.8.20...v0.8.21) (2026-12-24)


### Bug Fixes

* streams of strings in fetch(), close() of a standalone WebSocket server, quiet refusals ([8b04833](https://github.com/wooksjs/wooksjs/commit/8b04833e4ee46b10332b94ee632697ae2bae9e02))
## [0.8.20](https://github.com/wooksjs/wooksjs/compare/v0.8.19...v0.8.20) (2026-12-24)


### Bug Fixes

* **event-wf:** a retriable error keeps its token; an outlet's status, headers and cookies are sent ([ac5fadb](https://github.com/wooksjs/wooksjs/commit/ac5fadb1d1c4dc690bd0e351661d1257ed9d78d8))
## [0.8.19](https://github.com/wooksjs/wooksjs/compare/v0.8.18...v0.8.19) (2026-12-24)


### Bug Fixes

* **event-http:** an app with upgrade routes refuses WebSocket upgrades to any other path ([53c0f47](https://github.com/wooksjs/wooksjs/commit/53c0f470e2f138bc08bd38c9398a29ad747a8d38))
## [0.8.18](https://github.com/wooksjs/wooksjs/compare/v0.8.17...v0.8.18) (2026-12-24)


### Features

* **http:** streamed uploads: useBody().file() and parts(), useRequest().bodyStream() ([5af577d](https://github.com/wooksjs/wooksjs/commit/5af577d32cbac13e4c685399e3a57104289818d1))
## [0.8.17](https://github.com/wooksjs/wooksjs/compare/v0.8.16...v0.8.17) (2026-12-24)


### Bug Fixes

* **event-wf:** a cookie token of another workflow, or of one refused here, counts as absent ([f91548d](https://github.com/wooksjs/wooksjs/commit/f91548df5272effb7d58a56382de9d3005d5dc6a))
* **event-wf:** a cookie token resumes only the wfid its run was started with ([3973abb](https://github.com/wooksjs/wooksjs/commit/3973abb7e8a267df688e4660abd670ce754788de))
* **event-wf:** a requested wfid above 256 characters is not stored; cookie tokens and open tabs ([d8727a9](https://github.com/wooksjs/wooksjs/commit/d8727a9dd1c1050969539760269d8f4c610ed6c6))
* **event-wf:** a token delivered out of band keeps the lifetime it was sent with ([bf7c0aa](https://github.com/wooksjs/wooksjs/commit/bf7c0aa0cc4fc2be14914679c0398c8e6196628a))
* **event-wf:** a token in a source the trigger does not read never counts as sent by the client ([95e7a67](https://github.com/wooksjs/wooksjs/commit/95e7a6706b92c851284e35c07c1760464c79f8b5))
## [0.8.16](https://github.com/wooksjs/wooksjs/compare/v0.8.15...v0.8.16) (2026-12-22)


### Bug Fixes

* **event-http:** log messages about a request leave out its query string ([527596c](https://github.com/wooksjs/wooksjs/commit/527596cd54d41f5b8a77c1f3744a1d6353c369e5))
## [0.8.15](https://github.com/wooksjs/wooksjs/compare/v0.8.14...v0.8.15) (2026-12-22)


### Bug Fixes

* **event-cli:** positional arguments stay as typed ([5067cb5](https://github.com/wooksjs/wooksjs/commit/5067cb5ffa1ebdadb1ab846f791c5940dde2d5a9))
* **event-http:** refused bodies, response headers, compressed bodies, failed file streams ([33a604b](https://github.com/wooksjs/wooksjs/commit/33a604b7ec69b591b110ef1524010fb707cbbe67))
* **event-ws:** hostile frames cannot end the process, early messages are held, close() is final ([ac3f13c](https://github.com/wooksjs/wooksjs/commit/ac3f13c8cfaa7c5070607f20992d9f5d2530d2bb))
* **http-body:** repeated multipart names, quoted boundary, empty and JSON parts ([e8dddba](https://github.com/wooksjs/wooksjs/commit/e8dddbace73157122e572ffcd8490cdac8ddbbdd))
* **http-proxy:** stream uploads, pass redirects through, forward only allowed headers and cookies ([7c00d81](https://github.com/wooksjs/wooksjs/commit/7c00d817862df631d63a58152a0265b050b2a932))
* **http-static:** directory redirect stays on the host, growing and broken files, root base dir ([f2b0966](https://github.com/wooksjs/wooksjs/commit/f2b09660dad056ad4fa659d11bea87583a3ff443))
* **wooks:** route params belong to their own event ([315e2be](https://github.com/wooksjs/wooksjs/commit/315e2bedadbfe1d2aea85881611df643661d2fbf))
* **ws-client:** shared subscriptions per path, listeners may change while an event fires ([85254e2](https://github.com/wooksjs/wooksjs/commit/85254e24417b60aa390d10a8385cf384a80c0104))
## [0.8.14](https://github.com/wooksjs/wooksjs/compare/v0.8.13...v0.8.14) (2026-12-07)


### Bug Fixes

* **event-wf:** a re-pause under a minted token keeps the minted expiry ([4c1158d](https://github.com/wooksjs/wooksjs/commit/4c1158d4955a77812e77459aa5364cdc45fe3224))
## [0.8.13](https://github.com/wooksjs/wooksjs/compare/v0.8.12...v0.8.13) (2026-12-07)


### Bug Fixes

* **event-wf:** a minted token keeps its expiry while the trigger re-uses its handle ([258a179](https://github.com/wooksjs/wooksjs/commit/258a179afaf834644c2afb583b59a9f8db14d64d))
## [0.8.12](https://github.com/wooksjs/wooksjs/compare/v0.8.11...v0.8.12) (2026-12-06)


### Features

* **event-wf:** @prostojs/wf 0.3.2 with HandleStateStrategy.storeKeysFor ([7d5a0b3](https://github.com/wooksjs/wooksjs/commit/7d5a0b37a844f161305ae211bc7111284ac0caa2))
## [0.8.11](https://github.com/wooksjs/wooksjs/compare/v0.8.10...v0.8.11) (2026-12-05)


### Performance Improvements

* **event-http:** strip representation headers with constant-name checks ([2e309a9](https://github.com/wooksjs/wooksjs/commit/2e309a9c0cf5e87fb22f998096e57284d9e3b1cd))
## [0.8.10](https://github.com/wooksjs/wooksjs/compare/v0.8.9...v0.8.10) (2026-12-04)


### Performance Improvements

* **event-http:** cheaper onClose watch and error-path header stripping ([1a643ab](https://github.com/wooksjs/wooksjs/commit/1a643ab5215f58f94a72df02bb0a8cc9a8a7a656))
## [0.8.9](https://github.com/wooksjs/wooksjs/compare/v0.8.8...v0.8.9) (2026-12-02)


### Bug Fixes

* **event-ws,ws-client:** require ws ^8.23.0 (GHSA-37g9-w4hg-h9qr) ([86c58a7](https://github.com/wooksjs/wooksjs/commit/86c58a726bdaabd17ebdbce843f2eac8be8071ab))
## [0.8.8](https://github.com/wooksjs/wooksjs/compare/v0.8.7...v0.8.8) (2026-11-29)


### Bug Fixes

* **wooks:** type the router option from @prostojs/router (disableDuplicatePath, silent) ([afb68d9](https://github.com/wooksjs/wooksjs/commit/afb68d97d5363d01f478b221a4484ee008453286))
## [0.8.7](https://github.com/wooksjs/wooksjs/compare/v0.8.6...v0.8.7) (2026-11-26)


### Bug Fixes

* **wooks:** warn once per app when two apps register one route on the shared router ([cf42bfe](https://github.com/wooksjs/wooksjs/commit/cf42bfea9b889a080d7bd557b960f24423db4253))
## [0.8.6](https://github.com/wooksjs/wooksjs/compare/v0.8.5...v0.8.6) (2026-11-26)


### Bug Fixes

* **event-wf:** fresh state handle for out-of-band pauses, renewStateToken(), nested-run isolation ([bf8c312](https://github.com/wooksjs/wooksjs/commit/bf8c312281f19e304df6b39bc9e28f9dee28b070))
## [0.8.5](https://github.com/wooksjs/wooksjs/compare/v0.8.4...v0.8.5) (2026-11-25)


### Bug Fixes

* **event-http:** keep HttpError body typed after instanceof, deprecate getIp options ([66023cf](https://github.com/wooksjs/wooksjs/commit/66023cfa968de783646ab2a6960586a1e4c0f9c1))
## [0.8.4](https://github.com/wooksjs/wooksjs/compare/v0.8.3...v0.8.4) (2026-11-24)


### Features

* **event-wf:** trigger startOnly list and beforeResume hook ([c560df5](https://github.com/wooksjs/wooksjs/commit/c560df58d2acc2a8e8475ec2e342499b18b22731))
## [0.8.3](https://github.com/wooksjs/wooksjs/compare/v0.8.2...v0.8.3) (2026-11-07)
## [0.8.2](https://github.com/wooksjs/wooksjs/compare/v0.8.1...v0.8.2) (2026-11-07)


### Features

* wf trigger resumeOnly, trustProxy { addresses, hops }, HttpError body type rejects error ([ce1e49f](https://github.com/wooksjs/wooksjs/commit/ce1e49f9f221510a0f92b7962c7235332d5652ff))
## [0.8.1](https://github.com/wooksjs/wooksjs/compare/v0.8.0...v0.8.1) (2026-11-05)


### Features

* response onClose() and wf attachCleanup(); run cleanup runs on early failures ([ec590fb](https://github.com/wooksjs/wooksjs/commit/ec590fb11d5df5ce9a1a3b222abc5b285071824d))
# [0.8.0](https://github.com/wooksjs/wooksjs/compare/v0.7.31...v0.8.0) (2026-10-21)

Minor release (0.7.x → **0.8.0**): breaking changes below. Packages: `@wooksjs/event-core`, `@wooksjs/event-http`, `@wooksjs/event-wf`, `@wooksjs/http-static`, `wooks` (re-exports), `@wooksjs/event-cli` / `event-ws` (re-exports only).

### Breaking changes

#### HTTP (`@wooksjs/event-http`)

1. **`getIp({ trustProxy: true })` now trusts ONE hop and takes the right-most `X-Forwarded-For` entry.** Before, it took the left-most entry, which any client can forge. The per-call option is deprecated: configure `createHttpApp({ trustProxy: 1 })` (or a list/CIDRs/predicate) and call `getIp()` without arguments. With no known socket peer (programmatic `fetch()` without a peer) the deprecated alias returns `''`. `getIp()` without arguments still defaults to the socket peer (no proxy trusted).
2. **`getIp()` normalises IPv4-mapped addresses** (`::ffff:10.0.0.5`, `::ffff:a00:5`) to plain IPv4. A malformed or `for=`-less forwarding entry written by a trusted hop gives `''` (unknown client), never the proxy's own address. A malformed `Host` gives `host()` = `''`.
3. **Programmatic `app.fetch()` / `app.request()` with no caller has an UNKNOWN peer** (was a fake `127.0.0.1`): `getIp()` is `''`, list/predicate `trustProxy` trusts nothing, `protocol()`/`host()` come from the Request URL. Pass the runtime's peer: `app.fetch(request, { remoteAddress, encrypted })`. Inside a request, an in-process fetch inherits the caller's client identity **and locale**.
4. **Durations: a number is SECONDS everywhere** — `setCacheControl({ maxAge, sMaxage })`, cookie `maxAge`, `setAge()`. Before, numbers were divided by 1000 (`maxAge: 86400` rendered `max-age=86.4`). Remove any `*1000` workaround. Values render as whole seconds, digits only, clamped to `0`–`2147483648`; a cookie `maxAge <= 0` renders `Max-Age=0`. Unparseable strings (`'15x'`, **bare digit strings like `'3600'`**, `''`) and non-finite numbers throw `TypeError`. Decimal strings work (`'1.5h'`).
5. **Default statuses:** PUT, PATCH and DELETE with a body now default to **200** (were 201 / 202 / 202). POST stays 201; no body → 204. The rule is exported: `DEFAULT_HTTP_STATUS`, `getDefaultHttpStatus(method, hasBody)`.
6. **Automatic 304 for any response with a validator.** A GET/HEAD `200` with an `ETag` (explicit or prerendered) or `Last-Modified` answers a matching `If-None-Match` (weak comparison, lists) / `If-Modified-Since` (one strict HTTP-date, not in the future, whole seconds) with `304`. An explicit ETag no longer disables it; it is the tag judged. `If-None-Match: *` matches any current representation (304 for any GET/HEAD 200, ETag or not). A handler-set `setStatus(304)` is sent the same way.
7. **GET and HEAD now honour `If-Match` / `If-Unmodified-Since`.** Any GET/HEAD answer that would be 2xx (200, 203, …) becomes **412 Precondition Failed** when `If-Match` does not strongly match its `ETag` (weak tags never match; an endpoint without a strong ETag answers 412 to every `If-Match` but `*`) or its `Last-Modified` is later than `If-Unmodified-Since`. The 412 is rendered like any error (standard error body through `transformErrorBody`; no body for HEAD). Note: the ETag of a compressed response, and the computed `prerenderJson({ etag: true })` tag, are weak — use a strong tag (and `setCompression(false)` on those GETs) for optimistic concurrency.
8. **Error responses are never cacheable.** Every response on the error path — thrown or returned errors, the router's 404, the automatic 412, `serveFile`'s 412/416 — drops `Cache-Control` / `Expires` and the representation headers (`Content-Type`/`-Length`/`-Encoding`/`-Language`/`-Range`/`-MD5`) set before the failure, and sends `Cache-Control: no-store`. This includes headers set through moost `@SetHeader(…, { when: 'error' | 'always' })`: a `cache-control` set that way is replaced by `no-store` on error responses. Everything else survives (cookies, CORS, `WWW-Authenticate`, `Retry-After`, `Location`, `Vary`, custom headers). **For an error response that should be cacheable, build it yourself:** `useResponse().setStatus(404).setHeader('cache-control', 'public, max-age=60')` and return a body — handler-built responses are left untouched.
9. **Response header keys are lower-case.** `setHeader` / `setHeaders` / `getHeader` / `removeHeader` are case-insensitive: setting `ETag` replaces an `etag` set earlier; `headers()` returns lower-case keys. Every header goes out exactly once on every path (Set-Cookie aside). Subclasses writing `_headers` directly should use lower-case keys (other casings are folded in before writing).
10. **Content-Length always matches the bytes sent.** It is computed for regular bodies; for a returned fetch `Response` its own `Content-Length`/`Content-Encoding`/`Content-Range` win (a length you set is dropped); 204 responses carry no Content-Length; an empty-string body gets no inferred `Content-Type`.
11. **HEAD answers with GET's headers.** With compression on, HEAD negotiates `Content-Encoding` / `Vary` / weakened `ETag` like GET and sends no Content-Length next to the encoding (was: identity headers). An explicit Content-Length with no HEAD body is kept (and counts as a body for the default status); a HEAD with a body is measured like GET. An in-process HEAD response has no readable body.
12. **A 304 carries the validators of the 200 it confirms.** With compression on, a 304 answering a compressible GET/HEAD sends the weakened `W/"…"` ETag that GET sends for the same `Accept-Encoding` (was: the strong tag). `If-Match` is still judged against the strong tag.
13. **`defaultHeaders` is read once, when the app is created** (keys folded to lower case then); changing the object afterwards has no effect.
14. **`HttpError` typing:** the generic is now `HttpError<T extends object>`; the object body needs `message` and may carry `code` (string, UPPER_SNAKE) and `params`; `statusCode` is no longer required in the body. `THttpErrorBody<T>` keeps narrowed fields of `T` (e.g. `statusCode: 400 | 409`) and forces `error: string`. Constructor overloads: `(code?, message?)`, `(code, body)`, `(code, string | body)`.
15. **`transformErrorBody` now also sees the router's 404 and non-HttpError 500s**; its result is used only when it is a plain object with numeric `statusCode` and string `message` (status always the error's own); anything else is logged and the original body sent.

#### Workflows (`@wooksjs/event-wf`)

16. **(batch 1) `allow` / `block` are enforced on START and RESUME, judged on the resolved flow id** (not the caller's spelling): `block: ['admin']` refuses `'/admin'`, `'adm%69n'`, every casing an `ignoreCase` router resolves, and every instance of a parametric flow. **`allow` fails closed:** an entry must equal the registered flow id (the pattern for a parametric flow); **`allow: []` admits nothing** (was: everything). A refused resume gets 403 and the token is NOT consumed. While lists are set, a `wfid` resolving to no flow is refused with 404. Use `createOutletHandler(wfApp)` (wires `resolveSchemaId`); without a resolver a conservative fallback applies. `normalizeWfId()` is exported.
17. **Trigger refusals are THROWN as `HttpError` with a code** (were returned as `{ error }` after `setStatus`): `WF_MISSING` / `WF_INVALID` (400), `WF_INVALID_TOKEN` / `WF_EXPIRED` (410), `WF_FORBIDDEN` (403, `params.reason`, `params.wfid` on start), `WF_NOT_FOUND` (404), `WF_UNKNOWN_OUTLET` (500). Statuses unchanged; the text moved from `body.error` to `body.message` (`error` is now the status text). Clients reading `body.message ?? body.error` work with both. Table exported as `WF_TRIGGER_ERRORS`.
18. **Typing:** `WfOutletTriggerDeps` members are method signatures (extends the new `WfStartRunner`); `createOutletHandler(wfApp: WfOutletTriggerDeps)` — typed apps (`createWfApp<T>()`) now type-check.

#### Static (`@wooksjs/http-static`)

19. `serveFile` preconditions follow RFC 9110: `If-Match` (strong) / `If-Unmodified-Since` → 412 for any method; matching `If-None-Match` → 304 (GET/HEAD) or **412 for other methods**; preconditions before Range; the 304 carries `ETag` / `Last-Modified` / cache headers. Range is GET-only (HEAD ignores it), the unit is case-insensitive, `bytes=-N` works, unsatisfiable → 416 with `Content-Range: bytes */size`, multi-range / bad syntax → full 200; `If-Range` is strong (a date within the current second counts as weak). `options.headers` can no longer override `Content-Length` / `Content-Range`. 412 / 416 are `no-store`.

### Features

- **Proxy trust (`@wooksjs/event-http`):** `createHttpApp({ trustProxy, proxyHeaders })` — `false` (default) | hop count | IP / CIDR list (+ `'loopback'`, `'linklocal'`, `'uniquelocal'`) or comma string | predicate `(addr, hopIndex)`. The client is the right-most untrusted hop; `useRequest().getIp()` / `protocol()` / `host()` share one resolver; `proxyHeaders: 'x-forwarded' | 'forwarded'` (RFC 7239, parsed from the right with a strict grammar, lenient unquoted IP / IP:port / bare IPv6 `for=` values). Exported: `compileTrustProxy`, `resolveForwarded(req, trust, proxyHeaders, onIssue?)`, `TForwardedIssue`. A throwing predicate fails closed; a malformed entry from your own proxy is warned once.
- **Error codes:** `HttpError` bodies carry `code` (UPPER_SNAKE) + `params`; app-level `transformErrorBody(body, error, ctx)` for translation.
- **Locale:** kind-agnostic `useLocale()` (event-core; re-exported by `wooks` and every adapter) with lazy resolvers and parent inheritance; `useAcceptLanguage().negotiate(available, fallback?)` (adds `Vary: Accept-Language`); `createHttpApp({ resolveLocale })`. wooks never translates.
- **Conditional requests:** `checkPreconditions(method, headers, { etag, lastModified, exists })` → `304 | 412 | undefined` (full RFC 9110 §13.2.2 order); `parseHttpDate()`; `useResponse().vary(...)`; `prerenderJson(obj, { etag: '"custom"' })`.
- **Workflows:** `around(run)` (transaction wrapper), `beforePersist(state, pause)`, `renderEnvelope(envelope, info)` on the trigger config; `mintWfToken(wf, { wfid, context, state, ttl, meta })` — headless start whose token resumes through the trigger; (batch 1) opt-in `restoreOnError` / `maxRestores`.
- **Programmatic fetch:** `app.fetch(request, { remoteAddress, encrypted })` (`TFetchPeer`).

### Fixes

- Cookie / cache / Age durations (see breaking 4); decimal duration strings no longer misparse.
- `prerenderJson` custom ETag validation; `parseHttpDate` years below 100.
- Workflow trigger never forks a flow: a failed request discards a state it persisted under a new handle; with `restoreOnError` it restores the client's own token (any failure after consume: step, `beforePersist`, unknown strategy/outlet, persist, delivery, rendering, `onFinished`); after a successful out-of-band delivery the request is committed (the delivered token wins); token cookies are set only on success. Caller `meta` can't set trigger-owned keys (`outlet`, `restores`, `__wf*`) and is kept across pauses.
- `transformErrorBody` results are validated; a throwing renderer falls back to plain JSON — an error response always goes out (no hang on a hook bug).
- One `Content-Length` per response (mixed-case duplicates broke clients).
- `If-Match` / `If-Unmodified-Since` are judged on the status the response will have: a returned fetch `Response` with a non-2xx status (e.g. `new Response(…, { status: 404 })`) keeps its status instead of becoming 412.
- In-process `fetch()`: a HEAD response now releases the body it does not send (a stream is destroyed — its file descriptor freed; a fetch `Response` body is cancelled); a `Uint8Array` / pooled or sliced `Buffer` body sends exactly its bytes (it sent the whole backing `ArrayBuffer`).
- A custom `renderError` that writes header names in any casing is folded on every error path, the automatic 412 included (it could send duplicate header lines there).
- The plain JSON fallback for a failed error renderer sends the original error body when the transformed one does not serialize.
- `mintWfToken` resolves the flow id like the trigger does: a throwing `resolveSchemaId` counts as unresolved (the raw `wfid`), so mint and trigger pick the same default strategy.
- Workflow trigger `around(run)` may call `run()` again (retrying transactions): each run starts over (`useWfFinished()` data and the token cookie of a failed run do not carry over).
- Performance: no `req.headers` materialisation for requests without `If-*` headers (raw header scan), `defaultHeaders` lower-cased once, `getIp()` without trusted proxies reads no headers, a cheaper IPv4-mapped address check, per-request locale resolver without a wrapper. Caveat: an `If-*` header injected into `req.headers` by code in front of wooks (not present in `req.rawHeaders`) is not seen.
- (batch 1) block-list bypass by id spelling; `@prostojs/wf` 0.3.0.

## [0.7.31](https://github.com/wooksjs/wooksjs/compare/v0.7.30...v0.7.31) (2026-10-19)


### Performance Improvements

* faster JSON body pre-filter and set-cookie rendering ([d2142bd](https://github.com/wooksjs/wooksjs/commit/d2142bd3b250bc4313b0e15a85f42d32455114db))
## [0.7.30](https://github.com/wooksjs/wooksjs/compare/v0.7.29...v0.7.30) (2026-10-10)
## [0.7.29](https://github.com/wooksjs/wooksjs/compare/v0.7.28...v0.7.29) (2026-10-10)


### Features

* **event-http:** route first — onNoMatch and unmatched fetch() run outside any event ([4b60b19](https://github.com/wooksjs/wooksjs/commit/4b60b19c2806ba4652f9956ddf58d0347e227de5))
## [0.7.28](https://github.com/wooksjs/wooksjs/compare/v0.7.27...v0.7.28) (2026-10-09)


### Features

* **event-http:** opt-in response compression with cached prerendered encodings ([3384d78](https://github.com/wooksjs/wooksjs/commit/3384d78c755bde2d1b0e31179dc4761697a65080))
## [0.7.27](https://github.com/wooksjs/wooksjs/compare/v0.7.26...v0.7.27) (2026-10-09)


### Performance Improvements

* faster body reader, ws broadcast and json guard; feat: prerenderJson with ETag/304 ([8900df8](https://github.com/wooksjs/wooksjs/commit/8900df85cb37581b5288babf0e93358a521adfbd))
## [0.7.26](https://github.com/wooksjs/wooksjs/compare/v0.7.25...v0.7.26) (2026-10-03)


### Features

* **event-http,http-body:** seedBody and seedRawBody for child event contexts ([644aca8](https://github.com/wooksjs/wooksjs/commit/644aca860604fbb045c9eb31138d105f4d5fb2d2))
## [0.7.25](https://github.com/wooksjs/wooksjs/compare/v0.7.24...v0.7.25) (2026-09-30)


### Bug Fixes

* **event-http:** pipe streamed bodies — destroy source on client abort, abort on source error ([3bc19a0](https://github.com/wooksjs/wooksjs/commit/3bc19a013db285e4b20f333ad3b459c702c2fbe4))
## [0.7.24](https://github.com/wooksjs/wooksjs/compare/v0.7.23...v0.7.24) (2026-09-29)


### Bug Fixes

* **event-wf:** persist an already-past pause expiry as expired, never as no expiry ([1ee65be](https://github.com/wooksjs/wooksjs/commit/1ee65be1bce679cf3cb5e03a3a192d26f8678c6c))
## [0.7.23](https://github.com/wooksjs/wooksjs/compare/v0.7.22...v0.7.23) (2026-09-17)


### Features

* **event-core:** warn on a same-version duplicate copy; share the slot-id counter across copies ([bd07a80](https://github.com/wooksjs/wooksjs/commit/bd07a809cc9d8f94aca5b474ccac5bb61a8f85b5))
## [0.7.22](https://github.com/wooksjs/wooksjs/compare/v0.7.21...v0.7.22) (2026-07-29)


### Bug Fixes

* **event-ws:** require ws >=8.21.0 and refresh deps for security alerts ([7ba655c](https://github.com/wooksjs/wooksjs/commit/7ba655c00bc4df719120f859efc5117995c8e6b9))
## [0.7.21](https://github.com/wooksjs/wooksjs/compare/v0.7.20...v0.7.21) (2026-07-17)


### Bug Fixes

* **event-http:** forward all fetch Response headers on the socket path, preserve multiple set-cookie ([0564a7b](https://github.com/wooksjs/wooksjs/commit/0564a7b861504f69378fe8e0e592f9a3e8d1dd85))



## [0.7.20](https://github.com/wooksjs/wooksjs/compare/v0.7.19...v0.7.20) (2026-07-11)


### Features

* **event-http:** withHttpContext SSR context, getSetCookieStrings, DEFAULT_FORWARD_HEADERS export ([477a936](https://github.com/wooksjs/wooksjs/commit/477a936165f0865ae49e5dfda4302146fd3d04f8))



## [0.7.19](https://github.com/wooksjs/wooksjs/compare/v0.7.18...v0.7.19) (2026-06-10)


### Bug Fixes

* **event-wf:** result.retry rewrapped and Guarded strategy read ([249bb72](https://github.com/wooksjs/wooksjs/commit/249bb7264c5df65d90026ed59b69e607b8c617ee))



## [0.7.18](https://github.com/wooksjs/wooksjs/compare/v0.7.17...v0.7.18) (2026-06-10)


### Bug Fixes

* **http-proxy:** lock upstream host to parsed target, add allowedHosts option ([2a52e9c](https://github.com/wooksjs/wooksjs/commit/2a52e9ce9a0ce9b7fd92413babc667f6fed68d4d))



## [0.7.17](https://github.com/wooksjs/wooksjs/compare/v0.7.16...v0.7.17) (2026-06-05)


### Features

* **event-wf:** warn on duplicate step id and add strictStepIds option ([528953b](https://github.com/wooksjs/wooksjs/commit/528953bd2467b3ab13591257afb8066272463c35))



## [0.7.16](https://github.com/wooksjs/wooksjs/compare/v0.7.15...v0.7.16) (2026-05-28)


### Features

* **event-wf:** swappable state strategy via swapStrategy() with name-prefixed tokens ([7874bb8](https://github.com/wooksjs/wooksjs/commit/7874bb86ae963751e92fefddb973a433d7cf8f9e))



## [0.7.15](https://github.com/wooksjs/wooksjs/compare/v0.7.14...v0.7.15) (2026-05-26)


### Bug Fixes

* fix build externals ([26382c0](https://github.com/wooksjs/wooksjs/commit/26382c01c94aa0ffa82805a9b6eccdb39b29a7d3))



## [0.7.14](https://github.com/wooksjs/wooksjs/compare/v0.7.13...v0.7.14) (2026-05-26)


### Bug Fixes

* **event-wf:** keep wfs token stable across workflow resumes ([300c4f9](https://github.com/wooksjs/wooksjs/commit/300c4f9769ccc76024cdbc2c76bc8c50626a3973))



## [0.7.13](https://github.com/wooksjs/wooksjs/compare/v0.7.12...v0.7.13) (2026-05-20)


### Bug Fixes

* **event-http:** omit cookie attrs whose value is undefined ([520b0a5](https://github.com/wooksjs/wooksjs/commit/520b0a55b07cc547603b4afc89ecca5c3c1b5334))



## [0.7.12](https://github.com/wooksjs/wooksjs/compare/v0.7.11...v0.7.12) (2026-05-15)


### Bug Fixes

* **deps:** override fast-uri >=3.1.2, drop stale event-core lockfile (CVE-2026-6321/6322) ([f2f807d](https://github.com/wooksjs/wooksjs/commit/f2f807dbdb71c7671252ad22161297c7a258dcf7))



## [0.7.11](https://github.com/wooksjs/wooksjs/compare/v0.7.10...v0.7.11) (2026-05-07)


### Bug Fixes

* **event-wf:** set HTTP status via useResponse in outlet trigger error/finish branches ([ebd9302](https://github.com/wooksjs/wooksjs/commit/ebd9302e35888936ee99934e3a8d79d8abeacef3))



## [0.7.10](https://github.com/wooksjs/wooksjs/compare/v0.7.9...v0.7.10) (2026-04-21)


### Bug Fixes

* add explicit rootDir for TypeScript 6.0 compatibility ([bb90506](https://github.com/wooksjs/wooksjs/commit/bb90506cc68197d4fec9688dcdf108b883b6b68a))
* correct ws-client id type, skill onMessage signatures, and CLAUDE.md composable table ([d3a36df](https://github.com/wooksjs/wooksjs/commit/d3a36dfc78ea16178ce64707d12e857198ebcbbe))
* **event-wf:** suppress out-of-band outlet token, atomic single-use consume on every resume ([ff962cb](https://github.com/wooksjs/wooksjs/commit/ff962cb86d3d44bc94d0d6e5019c2f7105786a8a))
* resolve dependabot alerts, unify vite to single version ([a9c9473](https://github.com/wooksjs/wooksjs/commit/a9c9473b227ff2cbc2efc33a63b0c480ae2eec1c))
* **security:** escape HTML in error renderer and preserve baseDir on serveFile defaultExt fallback ([e8df5ea](https://github.com/wooksjs/wooksjs/commit/e8df5ea294812bdb840df2dd96391ae361e7626c))



## [0.7.9](https://github.com/wooksjs/wooksjs/compare/v0.7.8...v0.7.9) (2026-04-14)


### Features

* **event-core:** add createTopic to Logger interface and topic overloads to useLogger() ([d6cd7fd](https://github.com/wooksjs/wooksjs/commit/d6cd7fd17fcee8a4dadbd04894c3d2c9f678750f))
* unified AI agent skill, llms.txt plugin, updated docs ([84b24b9](https://github.com/wooksjs/wooksjs/commit/84b24b9f9ccedcd015e901c25da29ee0f0e9d0af))



## [0.7.8](https://github.com/wooksjs/wooksjs/compare/v0.7.7...v0.7.8) (2026-03-23)


### Features

* **event-wf:** add outlet system for HTTP/email workflow delivery ([082f229](https://github.com/wooksjs/wooksjs/commit/082f22926f5f9e9cf9979953d38818892a67608c))



## [0.7.7](https://github.com/wooksjs/wooksjs/compare/v0.7.6...v0.7.7) (2026-03-21)


### Features

* onNoMatch priority over onNotFound, lazy allocations, NoopSocket singleton ([7aaec18](https://github.com/wooksjs/wooksjs/commit/7aaec1825486973bc0a510461eaf67d52f841e5a))



## [0.7.6](https://github.com/wooksjs/wooksjs/compare/v0.7.5...v0.7.6) (2026-03-21)


### Bug Fixes

* resolve Uint8Array BodyInit type error in toWebResponse() ([d49a198](https://github.com/wooksjs/wooksjs/commit/d49a198228e3487722ba98a128bc07b9e9a3dfaa))


### Features

* return null for unmatched routes in fetch() and add onNoMatch callback to getServerCb() ([c8f3b8b](https://github.com/wooksjs/wooksjs/commit/c8f3b8bc515e0ad14818e208fa5cc56cc6c4117c))



## [0.7.5](https://github.com/wooksjs/wooksjs/compare/v0.7.4...v0.7.5) (2026-03-21)


### Features

* add programmatic fetch/request with SSR header forwarding and cookie propagation ([90b0979](https://github.com/wooksjs/wooksjs/commit/90b09790d3a805310e8c273ce02b1b047297d58e))



## [0.7.4](https://github.com/wooksjs/wooksjs/compare/v0.7.3...v0.7.4) (2026-02-27)



## [0.7.3](https://github.com/wooksjs/wooksjs/compare/v0.7.2...v0.7.3) (2026-02-26)


### Bug Fixes

* fix context-injector usage ([1a8f171](https://github.com/wooksjs/wooksjs/commit/1a8f171a308f0d2539a793dcfa733aa30eac7047))



## [0.7.2](https://github.com/wooksjs/wooksjs/compare/v0.7.1...v0.7.2) (2026-02-26)

### Features

- optimize noop context injector ([c899cd1](https://github.com/wooksjs/wooksjs/commit/c899cd15e656989b6d5f4186097ea212240235b7))

## [0.7.1](https://github.com/wooksjs/wooksjs/compare/v0.7.0...v0.7.1) (2026-02-25)

### Performance Improvements

- optimize body parser ([9500751](https://github.com/wooksjs/wooksjs/commit/9500751b9314b579eba108e483c966c48aff3fca))

# [0.7.0](https://github.com/wooksjs/wooksjs/compare/v0.6.6...v0.7.0) (2026-02-25)

### Features

- **ws:** add ws adapter ([e23110f](https://github.com/wooksjs/wooksjs/commit/e23110ff9e17120d2bc85f9733eb963c9ad65e67))

### Performance Improvements

- refactoring, optimization ([92665fe](https://github.com/wooksjs/wooksjs/commit/92665feb256745eaf5c54052de60b1c3a709420d))

## [0.6.6](https://github.com/wooksjs/wooksjs/compare/v0.6.5...v0.6.6) (2026-02-23)

### Performance Improvements

- optimizations ([e5902d5](https://github.com/wooksjs/wooksjs/commit/e5902d5d74cb0f5067533c563d86f135966f5797))

## [0.6.5](https://github.com/wooksjs/wooksjs/compare/v0.6.4...v0.6.5) (2026-02-23)

## [0.6.4](https://github.com/wooksjs/wooksjs/compare/v0.6.3...v0.6.4) (2026-02-21)

### Bug Fixes

- fix skill setup ([f6fdda5](https://github.com/wooksjs/wooksjs/commit/f6fdda5841bd3b3fd107fa2680efa90d0393fe8a))

## [0.6.3](https://github.com/wooksjs/wooksjs/compare/v0.6.2...v0.6.3) (2026-02-21)

### Bug Fixes

- use globalThis singleton for asyncStorage to handle duplicate installations ([7972b3c](https://github.com/wooksjs/wooksjs/commit/7972b3c1d2d42342d568479776e27a0ea2988ccd))

### Features

- add skills setup ([78f5eea](https://github.com/wooksjs/wooksjs/commit/78f5eea62feaba77a6f7a7d1a371cf1d4b98f7d7))

### Performance Improvements

- improve event-core by ~30% ([2215139](https://github.com/wooksjs/wooksjs/commit/22151397cef2e1f5677822d99fbe4ccf5177e3fa))

## [0.6.2](https://github.com/wooksjs/wooksjs/compare/v0.6.1...v0.6.2) (2025-07-03)

### Features

- **http:** improve error html ([a842ed8](https://github.com/wooksjs/wooksjs/commit/a842ed877962996f762699f66e72ac1c28ec1f95))

## [0.6.1](https://github.com/wooksjs/wooksjs/compare/v0.6.0...v0.6.1) (2025-06-25)

### Bug Fixes

- keep jsdocs ([3a9a557](https://github.com/wooksjs/wooksjs/commit/3a9a55786e213ffc9daa884380e51fc9a1fac220))

# [0.6.0](https://github.com/wooksjs/wooksjs/compare/v0.5.25...v0.6.0) (2025-04-29)

### Features

- add zlib support; improve security ([ee485f7](https://github.com/wooksjs/wooksjs/commit/ee485f74a1e0e08c0ab71169b3085475008ca435))

## [0.5.25](https://github.com/wooksjs/wooksjs/compare/v0.5.24...v0.5.25) (2025-01-17)

## [0.5.24](https://github.com/wooksjs/wooksjs/compare/v0.5.23...v0.5.24) (2025-01-17)

## [0.5.23](https://github.com/wooksjs/wooksjs/compare/v0.5.22...v0.5.23) (2025-01-17)

## [0.5.22](https://github.com/wooksjs/wooksjs/compare/v0.5.21...v0.5.22) (2025-01-17)

## [0.5.21](https://github.com/wooksjs/wooksjs/compare/v0.5.20...v0.5.21) (2025-01-17)

## [0.5.20](https://github.com/wooksjs/wooksjs/compare/v0.5.19...v0.5.20) (2025-01-05)

## [0.5.19](https://github.com/wooksjs/wooksjs/compare/v0.5.18...v0.5.19) (2024-12-29)

### Bug Fixes

- add clearGlobalWooks ([59b3a9d](https://github.com/wooksjs/wooksjs/commit/59b3a9ddd9d3fffccad30fe27870625a64ea8a1f))

## [0.5.18](https://github.com/wooksjs/wooksjs/compare/v0.5.17...v0.5.18) (2024-12-27)

## [0.5.17](https://github.com/wooksjs/wooksjs/compare/v0.5.16...v0.5.17) (2024-12-23)

### Features

- getGlobalWooks cleanup ([bed9cc8](https://github.com/wooksjs/wooksjs/commit/bed9cc8c6ab1946b868ca6fb96811e452f1ee30f))

## [0.5.16](https://github.com/wooksjs/wooksjs/compare/v0.5.15...v0.5.16) (2024-12-12)

## [0.5.15](https://github.com/wooksjs/wooksjs/compare/v0.5.14...v0.5.15) (2024-12-11)

### Bug Fixes

- **wf:** fix auto-resume ([1a9c29d](https://github.com/wooksjs/wooksjs/commit/1a9c29d4307e9fb253ba2c47c5f350352cea50cb))

## [0.5.14](https://github.com/wooksjs/wooksjs/compare/v0.5.13...v0.5.14) (2024-12-09)

## [0.5.13](https://github.com/wooksjs/wooksjs/compare/v0.5.12...v0.5.13) (2024-07-23)

### Features

- **event-core:** set parent context automatically ([6931c05](https://github.com/wooksjs/wooksjs/commit/6931c05307f6cae3f32e335ced261d79a0765528))

## [0.5.12](https://github.com/wooksjs/wooksjs/compare/v0.5.11...v0.5.12) (2024-07-12)

### Bug Fixes

- return http result ([5173305](https://github.com/wooksjs/wooksjs/commit/5173305714da0d0d5930520fee3f40c136a7512e))

## [0.5.11](https://github.com/wooksjs/wooksjs/compare/v0.5.10...v0.5.11) (2024-07-12)

### Bug Fixes

- add method name to hook ([7721248](https://github.com/wooksjs/wooksjs/commit/7721248cd47fb39abea6306b5a82a91622f63663))

## [0.5.10](https://github.com/wooksjs/wooksjs/compare/v0.5.9...v0.5.10) (2024-07-12)

### Bug Fixes

- return response ([0858cd7](https://github.com/wooksjs/wooksjs/commit/0858cd732b182e09be7e76e9bc68374991623793))

## [0.5.9](https://github.com/wooksjs/wooksjs/compare/v0.5.8...v0.5.9) (2024-07-12)

### Bug Fixes

- add context injector hooks on routing ([c0ad482](https://github.com/wooksjs/wooksjs/commit/c0ad4828b0b64cd98190f31507c4d53ccbd29454))

## [0.5.8](https://github.com/wooksjs/wooksjs/compare/v0.5.7...v0.5.8) (2024-07-12)

## [0.5.7](https://github.com/wooksjs/wooksjs/compare/v0.5.6...v0.5.7) (2024-07-12)

### Bug Fixes

- first call asyncContext and then injected context ([3c1efa5](https://github.com/wooksjs/wooksjs/commit/3c1efa5b6f146f181a1cf85c47d52ce49dd62e8e))

## [0.5.6](https://github.com/wooksjs/wooksjs/compare/v0.5.5...v0.5.6) (2024-07-12)

## [0.5.5](https://github.com/wooksjs/wooksjs/compare/v0.5.4...v0.5.5) (2024-07-10)

### Bug Fixes

- **event-core:** remove AsyncResource from hookable ([827be41](https://github.com/wooksjs/wooksjs/commit/827be4123e4a13a84fd48050830822e7dcc0291a))

## [0.5.4](https://github.com/wooksjs/wooksjs/compare/v0.5.3...v0.5.4) (2024-07-10)

### Bug Fixes

- **event-core:** run hooks in context ([8626049](https://github.com/wooksjs/wooksjs/commit/8626049d8798f58c09539f69decf8e2bcc06ed52))

## [0.5.3](https://github.com/wooksjs/wooksjs/compare/v0.5.2...v0.5.3) (2024-07-10)

### Bug Fixes

- **event-core:** extend AsyncResource to be Hookable ([988dd3b](https://github.com/wooksjs/wooksjs/commit/988dd3b1894992f3fa9a30017449f25aeb701cbd))

## [0.5.2](https://github.com/wooksjs/wooksjs/compare/v0.5.1...v0.5.2) (2024-07-10)

## [0.5.1](https://github.com/wooksjs/wooksjs/compare/v0.5.0...v0.5.1) (2024-07-10)

### Bug Fixes

- **event-core:** call start event hook in context ([e56f80a](https://github.com/wooksjs/wooksjs/commit/e56f80aa1e5947cee1153a01cf36a8a7b60503bd))

# [0.5.0](https://github.com/wooksjs/wooksjs/compare/v0.4.37...v0.5.0) (2024-07-10)

### Features

- BREAKING use async storage for event context ([01fc253](https://github.com/wooksjs/wooksjs/commit/01fc253642a36192c65e384a817af25c987e5c33))

## [0.4.37](https://github.com/wooksjs/wooksjs/compare/v0.4.36...v0.4.37) (2024-07-10)

### Bug Fixes

- **http:** call endEvent before res.end ([3c7f470](https://github.com/wooksjs/wooksjs/commit/3c7f470d635d15c198524f46cab69bf9ac939e0b))

## [0.4.36](https://github.com/wooksjs/wooksjs/compare/v0.4.35...v0.4.36) (2024-07-10)

### Features

- add event context hooks ([d61bf3d](https://github.com/wooksjs/wooksjs/commit/d61bf3d7db81248386fa2b8f7314d72078b1e477))
- add event context hooks ([59dc8f5](https://github.com/wooksjs/wooksjs/commit/59dc8f5089fcab9b5b25bb80ad70b2404674c28d))

## [0.4.35](https://github.com/wooksjs/wooksjs/compare/v0.4.34...v0.4.35) (2024-03-31)

### Bug Fixes

- process HttpError properly ([63e3b28](https://github.com/wooksjs/wooksjs/commit/63e3b28c53c54409c11a60b29e4b5f305a6a1404))

## [0.4.34](https://github.com/wooksjs/wooksjs/compare/v0.4.33...v0.4.34) (2024-03-27)

### Features

- **wf:** add stepId getter to wf state ([279d26a](https://github.com/wooksjs/wooksjs/commit/279d26a6ca4bbee1771d5084d1c8f66d2b91d051))

## [0.4.33](https://github.com/wooksjs/wooksjs/compare/v0.4.32...v0.4.33) (2024-03-27)

### Features

- **wf:** add stepId to wf context ([7161562](https://github.com/wooksjs/wooksjs/commit/716156293d6c6a3d7b4c34cc9dd1428926591496))

## [0.4.32](https://github.com/wooksjs/wooksjs/compare/v0.4.31...v0.4.32) (2024-03-26)

### Features

- check parentCtx for matching event type ([9ca2092](https://github.com/wooksjs/wooksjs/commit/9ca20926f2fc6f76cc5f4a4734de064a05993715))

## [0.4.31](https://github.com/wooksjs/wooksjs/compare/v0.4.30...v0.4.31) (2024-03-26)

### Features

- add parent context ([d8a78c1](https://github.com/wooksjs/wooksjs/commit/d8a78c1096991048b404fb6e7b83ae06ab65a5d6))

## [0.4.30](https://github.com/wooksjs/wooksjs/compare/v0.4.29...v0.4.30) (2024-03-21)

### Bug Fixes

- fix server.listen call ([a097c25](https://github.com/wooksjs/wooksjs/commit/a097c258e6360bce6cc8c417b2fdd8ac4a6564d3))

## [0.4.29](https://github.com/wooksjs/wooksjs/compare/v0.4.28...v0.4.29) (2024-01-31)

### Bug Fixes

- **event-http:** fix return type of method listen ([13af28f](https://github.com/wooksjs/wooksjs/commit/13af28f8216321997ee8a066d10916b861fbf83d))

## [0.4.28](https://github.com/wooksjs/wooksjs/compare/v0.4.26...v0.4.28) (2024-01-31)

### Bug Fixes

- **event-http:** properly type listen method ([06243cf](https://github.com/wooksjs/wooksjs/commit/06243cfda0c63f1e8f5cce82b7c4d9662cd78701))

## [0.4.26](https://github.com/wooksjs/wooksjs/compare/v0.4.24...v0.4.26) (2024-01-26)

## [0.4.25](https://github.com/wooksjs/wooksjs/compare/v0.4.24...v0.4.25) (2024-01-26)

## [0.4.24](https://github.com/wooksjs/wooksjs/compare/v0.4.23...v0.4.24) (2024-01-19)

## [0.4.23](https://github.com/wooksjs/wooksjs/compare/v0.4.22...v0.4.23) (2024-01-19)

## [0.4.22](https://github.com/wooksjs/wooksjs/compare/v0.4.21...v0.4.22) (2024-01-19)

### Features

- **wf:** add generic for inputRequired ([48f0fac](https://github.com/wooksjs/wooksjs/commit/48f0fac38181f0c59826024a6165336eef6d72c6))

## [0.4.21](https://github.com/wooksjs/wooksjs/compare/v0.4.20...v0.4.21) (2024-01-18)

### Bug Fixes

- **wf:** remove double slash ([c4b38ef](https://github.com/wooksjs/wooksjs/commit/c4b38eff27c1cdd1e1f1080ecac2e2e138bfe012))

## [0.4.20](https://github.com/wooksjs/wooksjs/compare/v0.4.18...v0.4.20) (2024-01-18)

### Bug Fixes

- **wf:** replace double slash ([cd140d7](https://github.com/wooksjs/wooksjs/commit/cd140d73a5e8d1a2bd7a62d3400b679f6ea0c1c6))
- **wf:** replace double slash ([af0e275](https://github.com/wooksjs/wooksjs/commit/af0e275605797f55b215eb87012778d75e771b08))
- **wf:** replace double slash ([074cf56](https://github.com/wooksjs/wooksjs/commit/074cf56df76f860cd63e2bb6c2563792f109af84))

## [0.4.19](https://github.com/wooksjs/wooksjs/compare/v0.4.18...v0.4.19) (2024-01-18)

### Bug Fixes

- **wf:** replace double slash ([074cf56](https://github.com/wooksjs/wooksjs/commit/074cf56df76f860cd63e2bb6c2563792f109af84))

## [0.4.18](https://github.com/wooksjs/wooksjs/compare/v0.4.17...v0.4.18) (2024-01-18)

### Bug Fixes

- **wf:** remove double slash in stepId ([ed0df4b](https://github.com/wooksjs/wooksjs/commit/ed0df4b4a495ec57b39a400c39d55f07fd6dd274))

## [0.4.17](https://github.com/wooksjs/wooksjs/compare/v0.4.16...v0.4.17) (2024-01-16)

### Features

- **body:** add generic type to parseBody ([7357043](https://github.com/wooksjs/wooksjs/commit/73570433399c3e18fda75c31b7980e484031d366))
- **wf:** update wf dep, move schemaId to state ([768e4be](https://github.com/wooksjs/wooksjs/commit/768e4be8daf08eaa5e65245b0b575615152feb00))
- **wf:** update wf dep, move schemaId to state ([5d4c4cf](https://github.com/wooksjs/wooksjs/commit/5d4c4cf9095a262ec06d79cc942a46eb88612754))

## [0.4.16](https://github.com/wooksjs/wooksjs/compare/v0.4.15...v0.4.16) (2024-01-15)

### Bug Fixes

- **wf:** remove double slashes when resolving step ([5607d53](https://github.com/wooksjs/wooksjs/commit/5607d535dbfe3e85e17ffc6b2d9e46c5fb41ae91))

## [0.4.15](https://github.com/wooksjs/wooksjs/compare/v0.4.14...v0.4.15) (2024-01-15)

### Features

- **wf:** add prefixed flows ([2d89a05](https://github.com/wooksjs/wooksjs/commit/2d89a05ccdbd8d57e6133871fb183771cb317f68))

## [0.4.14](https://github.com/wooksjs/wooksjs/compare/v0.4.13...v0.4.14) (2024-01-15)

## [0.4.13](https://github.com/wooksjs/wooksjs/compare/v0.4.12...v0.4.13) (2023-12-16)

## [0.4.12](https://github.com/wooksjs/wooksjs/compare/v0.4.11...v0.4.12) (2023-12-16)

## [0.4.11](https://github.com/wooksjs/wooksjs/compare/v0.4.10...v0.4.11) (2023-12-14)

## [0.4.10](https://github.com/wooksjs/wooksjs/compare/v0.4.9...v0.4.10) (2023-12-14)

### Features

- **static:** disable parent dir traverse by default ([e5e3e60](https://github.com/wooksjs/wooksjs/commit/e5e3e603b4837053742d818fc2c82c9e5a5d5ea2))

## [0.4.9](https://github.com/wooksjs/wooksjs/compare/v0.4.8...v0.4.9) (2023-11-22)

## [0.4.8](https://github.com/wooksjs/wooksjs/compare/v0.4.7...v0.4.8) (2023-10-06)

## [0.4.7](https://github.com/wooksjs/wooksjs/compare/v0.4.6...v0.4.7) (2023-10-03)

## [0.4.6](https://github.com/wooksjs/wooksjs/compare/v0.4.5...v0.4.6) (2023-10-02)

### Bug Fixes

- **wf:** cleanup input after the first step ([192561f](https://github.com/wooksjs/wooksjs/commit/192561fbaa9acb964ddb4eac78284585307fbf17))

## [0.4.5](https://github.com/wooksjs/wooksjs/compare/v0.4.4...v0.4.5) (2023-10-02)

## [0.4.4](https://github.com/wooksjs/wooksjs/compare/v0.4.3...v0.4.4) (2023-09-30)

## [0.4.3](https://github.com/wooksjs/wooksjs/compare/v0.4.2...v0.4.3) (2023-09-29)

### Bug Fixes

- **http-proxy:** fix dependencies ([1e3c764](https://github.com/wooksjs/wooksjs/commit/1e3c764b3cb869eac9bdc560500f3ea44f46b427))

## [0.4.2](https://github.com/wooksjs/wooksjs/compare/v0.4.1...v0.4.2) (2023-08-02)

## [0.4.1](https://github.com/wooksjs/wooksjs/compare/v0.4.0...v0.4.1) (2023-07-31)

### Features

- **cli:** add route arg to onRegister cb ([9b8513f](https://github.com/wooksjs/wooksjs/commit/9b8513fde2b4834790e5404d338403c27f83ddfa))

# [0.4.0](https://github.com/wooksjs/wooksjs/compare/v0.3.12...v0.4.0) (2023-07-30)

### Bug Fixes

- **cli:** support optional params and --no-flags ([3fb53b8](https://github.com/wooksjs/wooksjs/commit/3fb53b8a53308f55361594de67be0b3cf83665ba))

## [0.3.12](https://github.com/wooksjs/wooksjs/compare/v0.3.11...v0.3.12) (2023-07-28)

### Bug Fixes

- restoreCtx before init ([176969e](https://github.com/wooksjs/wooksjs/commit/176969e7578554c4b1aae8ecfb27c9bfd37b5c46))

## [0.3.11](https://github.com/wooksjs/wooksjs/compare/v0.3.10...v0.3.11) (2023-07-28)

### Bug Fixes

- add cleanup on error ([0480cfb](https://github.com/wooksjs/wooksjs/commit/0480cfb2586918fb557e836bfe776e06520deb33))

## [0.3.10](https://github.com/wooksjs/wooksjs/compare/v0.3.9...v0.3.10) (2023-07-28)

### Features

- add cleanup cb to wf.start ([1021169](https://github.com/wooksjs/wooksjs/commit/10211698d6a0798b3f4e18a5bd2296880bb6c577))

## [0.3.9](https://github.com/wooksjs/wooksjs/compare/v0.3.8...v0.3.9) (2023-07-28)

### Bug Fixes

- move init to wf.flow ([2a5758a](https://github.com/wooksjs/wooksjs/commit/2a5758a4acb98c109ff7217047a95ef000ae2c64))

### Features

- add init cb to wf start ([840a718](https://github.com/wooksjs/wooksjs/commit/840a718f7fe1d15119fa822c6d67890d1fa3eac0))

## [0.3.8](https://github.com/wooksjs/wooksjs/compare/v0.3.7...v0.3.8) (2023-07-28)

## [0.3.7](https://github.com/wooksjs/wooksjs/compare/v0.3.6...v0.3.7) (2023-07-28)

### Features

- add event-wf ([9f23e1b](https://github.com/wooksjs/wooksjs/commit/9f23e1bfad5a58e456f2c145eedeef1fc40e3b72))

## [0.3.6](https://github.com/wooksjs/wooksjs/compare/v0.3.5...v0.3.6) (2023-06-07)

### Features

- add router options to adapters options ([7fca3d9](https://github.com/wooksjs/wooksjs/commit/7fca3d970b44aabfe5e4716b16cb5475726375ae))

## [0.3.5](https://github.com/wooksjs/wooksjs/compare/v0.3.4...v0.3.5) (2023-06-07)

### Features

- **wooks:** add options for router ([73df152](https://github.com/wooksjs/wooksjs/commit/73df152bb91fb98eb5c947942596773f00574653))

## [0.3.4](https://github.com/wooksjs/wooksjs/compare/v0.3.3...v0.3.4) (2023-06-07)

### Bug Fixes

- **http-serve:** improve path normalization ([36e6217](https://github.com/wooksjs/wooksjs/commit/36e621761f193cdbbecd7389fd938848640ae5b1))

## [0.3.3](https://github.com/wooksjs/wooksjs/compare/v0.3.2...v0.3.3) (2023-05-26)

### Features

- **core:** expose type THook ([d6c0dc9](https://github.com/wooksjs/wooksjs/commit/d6c0dc9fa2d7361abb1c17ff4378d003101a678a))

## [0.3.2](https://github.com/wooksjs/wooksjs/compare/v0.3.1...v0.3.2) (2023-05-25)

### Bug Fixes

- **event-cli:** improve params parsing; fix alias handling ([cbe2fd5](https://github.com/wooksjs/wooksjs/commit/cbe2fd5c58708f5d5da60f6ef2ebf11725bdfaa5))

## [0.3.1](https://github.com/wooksjs/wooksjs/compare/v0.3.0...v0.3.1) (2023-05-24)

# [0.3.0](https://github.com/wooksjs/wooksjs/compare/v0.2.23...v0.3.0) (2023-05-23)

### Features

- **event-cli:** integrate cli-help ([3a84669](https://github.com/wooksjs/wooksjs/commit/3a846693e4df1c0f4a2519877a6de369c9844063))

## [0.2.23](https://github.com/wooksjs/wooksjs/compare/v0.2.22...v0.2.23) (2023-05-18)

### Bug Fixes

- **event-cli:** fix encoding cmd for lookup ([2061add](https://github.com/wooksjs/wooksjs/commit/2061add5d99a274e1efb15c18079b648328ee94c))

## [0.2.22](https://github.com/wooksjs/wooksjs/compare/v0.2.21...v0.2.22) (2023-05-18)

### Bug Fixes

- **event-cli:** exit with code 1 when error returned ([ea7fd1b](https://github.com/wooksjs/wooksjs/commit/ea7fd1b00c74aee87366ace6fa61c2b55e1a4048))

## [0.2.21](https://github.com/wooksjs/wooksjs/compare/v0.2.20...v0.2.21) (2023-05-18)

### Bug Fixes

- remove encoding from pathParams ([2ef20ec](https://github.com/wooksjs/wooksjs/commit/2ef20ec90fbdb54c3baae4661e4750bfc0d2d6fd))

## [0.2.20](https://github.com/wooksjs/wooksjs/compare/v0.2.19...v0.2.20) (2023-05-18)

### Features

- add onNotFound option ([c949863](https://github.com/wooksjs/wooksjs/commit/c949863bf0ce57512771b4571e820776a2f3fca1))

## [0.2.19](https://github.com/wooksjs/wooksjs/compare/v0.2.18...v0.2.19) (2023-05-15)

## [0.2.18](https://github.com/wooksjs/wooksjs/compare/v0.2.17...v0.2.18) (2023-04-19)

### Bug Fixes

- improve event-core types ([713c665](https://github.com/wooksjs/wooksjs/commit/713c665b9e2fe36c5efbb34d8964ca77c69fef60))

## [0.2.17](https://github.com/wooksjs/wooksjs/compare/v0.2.16...v0.2.17) (2023-04-12)

### Features

- add not found debug log ([a1bf8f4](https://github.com/wooksjs/wooksjs/commit/a1bf8f42f55449bbcd0d791035a861511083ace1))

## [0.2.16](https://github.com/wooksjs/wooksjs/compare/v0.2.15...v0.2.16) (2023-04-12)

### Features

- merge event logger opts to main logger opts ([c672253](https://github.com/wooksjs/wooksjs/commit/c672253373bb2948b4668c03354aa82b255f263a))

## [0.2.15](https://github.com/wooksjs/wooksjs/compare/v0.2.14...v0.2.15) (2023-04-11)

## [0.2.14](https://github.com/wooksjs/wooksjs/compare/v0.2.13...v0.2.14) (2023-04-11)

### Features

- add event logger ([7ced254](https://github.com/wooksjs/wooksjs/commit/7ced254874f5fac7175d14c53aaeda225e81ba70))
- add event logger ([6468d1b](https://github.com/wooksjs/wooksjs/commit/6468d1b2c0e250d8935839d81f4ddd78b9b2bedd))

## [0.2.13](https://github.com/wooksjs/wooksjs/compare/v0.2.12...v0.2.13) (2023-02-07)

### Bug Fixes

- **http:** merge headers when responding with fetch ([70e8e2c](https://github.com/wooksjs/wooksjs/commit/70e8e2c7f17e8790b8c816fe1a8b384cc1d4bab6))

## [0.2.12](https://github.com/wooksjs/wooksjs/compare/v0.2.11...v0.2.12) (2023-02-06)

### Bug Fixes

- **proxy:** remove unnecessary restoreCtx call ([8007c93](https://github.com/wooksjs/wooksjs/commit/8007c9383a60e9be8e540c36a4ed8cb04317b13a))

## [0.2.11](https://github.com/wooksjs/wooksjs/compare/v0.2.10...v0.2.11) (2023-02-06)

### Bug Fixes

- **proxy:** restore ctx before return ([21aa564](https://github.com/wooksjs/wooksjs/commit/21aa564e084fd47db3ce86bb2d85a6b669c4e155))

## [0.2.10](https://github.com/wooksjs/wooksjs/compare/v0.2.9...v0.2.10) (2023-01-26)

## [0.2.9](https://github.com/wooksjs/wooksjs/compare/v0.2.8...v0.2.9) (2023-01-21)

## [0.2.8](https://github.com/wooksjs/wooksjs/compare/v0.2.7...v0.2.8) (2023-01-20)

### Features

- **http:** add server getter ([e4f0368](https://github.com/wooksjs/wooksjs/commit/e4f036899f9e25224443ade95bc6ea39fd764a05))

## [0.2.7](https://github.com/wooksjs/wooksjs/compare/v0.2.6...v0.2.7) (2023-01-18)

### Features

- **cli:** better error processing ([1abe86f](https://github.com/wooksjs/wooksjs/commit/1abe86f61eee046f50179cc0e81f75a72cfd33b4))

## [0.2.6](https://github.com/wooksjs/wooksjs/compare/v0.2.5...v0.2.6) (2023-01-17)

### Bug Fixes

- **types:** expose http types ([a321219](https://github.com/wooksjs/wooksjs/commit/a3212199c94b33a68a2eb2a46e3da77f5f151a70))

## [0.2.5](https://github.com/wooksjs/wooksjs/compare/v0.2.4...v0.2.5) (2023-01-06)

## [0.2.4](https://github.com/wooksjs/wooksjs/compare/v0.2.3...v0.2.4) (2022-12-23)

## [0.2.3](https://github.com/wooksjs/wooksjs/compare/v0.2.2...v0.2.3) (2022-12-22)

## [0.2.2](https://github.com/wooksjs/wooksjs/compare/v0.2.1...v0.2.2) (2022-12-22)

### Features

- add event id composable ([5ac91ae](https://github.com/wooksjs/wooksjs/commit/5ac91ae6049bc83b7692bee382f52fbc5bdb6336))

## [0.2.1](https://github.com/wooksjs/wooksjs/compare/v0.1.0...v0.2.1) (2022-12-22)

# [0.2.0](https://github.com/wooksjs/wooksjs/compare/v0.1.0...v0.2.0) (2022-12-22)

# 0.1.0 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

# 0.1.0 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

# 0.1.0 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

## 0.0.17 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

## 0.0.17 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

## 0.0.17 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))

## 0.0.17 (2022-11-23)

### Features

- add event-cli ([d86d2c6](https://github.com/wooksjs/wooksjs/commit/d86d2c68edf87bbfdcaea25014f0b46eed08d8ac))
