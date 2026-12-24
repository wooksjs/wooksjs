# @wooksjs/http-body — Request Body Parsing

`useBody()` parses the request body by Content-Type. See [http-request.md](http-request.md) for `rawBody()` and request limits, [event-http.md](event-http.md) for app setup.

## Quick start

```ts
import { useBody } from '@wooksjs/http-body'

app.post('/api/data', async () => {
  const { is, parseBody, rawBody } = useBody()
  if (is('json')) {
    const data = await parseBody<{ name: string }>()
    return { received: data.name }
  }
  return (await rawBody()).toString()
})
```

- `is(type)` — Content-Type check. Accepts short names (`KnownContentType`: `json`, `html`, `xml`, `text`, `binary`, `form-data`, `urlencoded`) or any raw MIME string.
- `parseBody<T>()` — async; reads + parses, dispatched by Content-Type.
- `rawBody` — same function as `useRequest().rawBody()` (`Promise<Buffer>`).
- `file(opts?)` / `parts(opts?)` — streamed uploads, see File uploads.

## `parseBody()` dispatch by Content-Type

| Content-Type contains               | Result                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `application/json`                  | Parsed value (also `null`); syntax error or empty body → `HttpError 400`. Other JSON types (`application/ld+json`) are in the last row |
| `multipart/form-data`               | `Record<string, unknown>` (null-prototype); parts declaring `content-type: application/json` are JSON-parsed |
| `application/x-www-form-urlencoded` | Plain object via `WooksURLSearchParams.toJson()` — same rules as `useUrlParams().toJson()` ([http-request.md](http-request.md#useurlparamsctx)) |
| anything else                       | Raw body as string (no error)                                                                              |

## Rules & invariants

1. **The first `parseBody()` result is cached per context** — every subsequent call returns the same result regardless of the generic. `<T>` is a cast, not validation.
2. **JSON: prototype-pollution keys rejected.** `__proto__` / `constructor` / `prototype` anywhere in the parsed tree → `HttpError 400` (same as JSON syntax errors).
3. **Multipart limits are hardcoded:** 255 parts, 100-char field names, 100 KB per field — exceeding any → `HttpError 413`. Missing boundary, missing part name, a proto-pollution field name or a JSON part that does not parse → `HttpError 400`. Repeated names follow the urlencoded rule (#8): `name[]` → array (also for a single value), other repeats → `400`. Empty field → `''` (an empty JSON part is left out).
4. **`parseBody()` of multipart is text-only.** The body is held in memory, spaces around each line of a value are cut off, files are not byte-preserved. Files → `file()` / `parts()` (below).
5. **Unknown Content-Type falls back to a raw string** — no error thrown.
6. `is(type)` is substring matching against the Content-Type header — `is('json')` also matches `application/json; charset=utf-8`; `is('xml')` means `text/xml`, ask for `application/xml` in full.
7. Body reading goes through `useRequest().rawBody()` — size/timeout limits apply first (`413`/`415`/`408`); see [http-request.md](http-request.md).
8. Urlencoded inherits `toJson()` rules: array keys need the `[]` suffix (kept in the key), repeated non-`[]` keys → `HttpError 400`, proto keys → `400`, null-prototype result.

## File uploads

```ts
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const upload = await useBody().file({ maxSize: 50e6 })          // raw body OR first file of a form ({ field: 'doc' } picks one)
const bytes = await upload.saveTo(join(dir, randomUUID()))      // temp file + rename; nothing left on failure

for await (const part of useBody().parts({ maxSize: 200e6, maxPartSize: 50e6, maxParts: 20 })) {
  if (part.filename) await part.saveTo(join(dir, randomUUID()))
  else if (part.name === 'title') title = await part.text()
}
```

- `BodyPart`: `name`, `filename?` (`undefined` = text field, or a raw body; `''` = file input left empty), `contentType`, `stream` (Node `Readable`), `text(maxSize = 1e6)` (→ `413`), `saveTo(path) → bytes` (the folder must exist; a file already at `path` is replaced). Consume once (a second read throws).
- Defaults: `maxSize` = the app's `maxInflated` (10 MB), `maxParts` 255, `readTimeoutMs` 10 s, no `maxPartSize`. A skipped part is not measured by `maxPartSize`.
- When a later part fails, files saved before it stay on disk: catch, delete them, rethrow.
- `parts()`: in the order sent, ONE at a time — read a part before the next; unread ones are skipped. Not multipart → `415`. Malformed / cut off → `400`. Limits → `413`, stall → `408`.
- `file()`: no file in the form → `400`; other fields are not read (need them → `parts()`).
- NEVER build a path from `filename` or trust `contentType`: both come from the client.
- Node's `server.requestTimeout` (300 s) ends longer uploads: `app.getServer()!.requestTimeout = 0`.
- After `file()` / `parts()` the body cannot be read with `parseBody()` / `rawBody()`.
- In-process `fetch()`: works, but the body is already in memory, and `readTimeoutMs` does not apply.

## Seeding a child context's body — `seedBody(ctx, body, { raw?, contentType? })`

For running handler logic in a child `EventContext` (`new EventContext({ logger, parent })`) with its own payload:

```ts
import { current, EventContext, run } from '@wooksjs/event-core'

const parent = current()
const child = new EventContext({ logger: parent.logger, parent })
seedBody(child, { ids: [1, 2] })             // parseBody() → value, rawBody() → JSON bytes, is('json') → true
await run(child, () => handler())
```

| # | Rule |
| - | ---- |
| 1 | Seed BEFORE anything in the child reads the body; the parent's body / cached composables are never touched. |
| 2 | Without `seedBody` a child's `useBody()` / `useRequest().rawBody()` read the PARENT's body (read-through) — always seed when the child needs a different payload. `seedRawBody(ctx, raw)` (`@wooksjs/event-http`) seeds ONLY `rawBody()` — a parent's parsed `useBody()` is still read through. |
| 3 | Defaults: `raw` = string/Buffer as-is else `JSON.stringify`; `contentType` = `text/plain` / `application/octet-stream` / `application/json` (request's when `body` is `undefined`). |
| 4 | Bytes to be parsed like a request: `seedBody(ctx, undefined, { raw, contentType? })`. |
| 5 | Headers (`content-type`, `content-length`), `url`, cookies, route params and the response stay the parent's — only body readers change. Own route params: `child.setOwn(routeParamsKey, { id: '7' })`. |
| 6 | In a batch, send only the `message` of an `HttpError` to the client and rethrow anything else. |

## Key imports

```ts
import { seedBody, useBody } from '@wooksjs/http-body'
import type { KnownContentType } from '@wooksjs/http-body'
```

## See also

- Docs: https://wooks.moost.org/webapp/body, https://wooks.moost.org/webapp/uploads, https://wooks.moost.org/webapp/child-body
- [http-request.md](http-request.md) — `rawBody()`, request limits, `useUrlParams().toJson()` rules
- [http-response.md](http-response.md#testing) — testing body parsing with `prepareTestHttpContext`
