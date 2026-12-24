# Body Parser

`@wooksjs/http-body` parses the request body based on `Content-Type` — on demand, cached per request.

Supported content types: `application/json`, `text/*`, `multipart/form-data`, `application/x-www-form-urlencoded`.

Nothing is parsed until you call `parseBody()`.

## Installation

```bash
npm install @wooksjs/http-body
```

## Usage

Once installed, you can import and use the `useBody` composable function in your Wooks application.

Example:
```js
import { useBody } from '@wooksjs/http-body'

app.post('test', async () => {
    const { parseBody } = useBody()
    const data = await parseBody()
})
```
The `useBody` function provides an `is(type)` checker and access to the raw body buffer.

Example:

```js
import { useBody } from '@wooksjs/http-body';

app.post('test', async () => {
    const {
        is, // checks the content type : (type) => boolean
        parseBody, // parses the body according to the content type : <T = unknown>() => Promise<T>;
        rawBody, // returns the raw body buffer : () => Promise<Buffer>;
        file, // one uploaded file, streamed : (opts?) => Promise<BodyPart>;
        parts, // fields and files of a form, streamed : (opts?) => AsyncGenerator<BodyPart>;
    } = useBody();

    // Short names: 'json', 'html', 'xml', 'text', 'binary', 'form-data', 'urlencoded'
    // Or full MIME types: 'application/msgpack', 'image/png', etc.
    if (is('json')) {
        console.log(await parseBody());
    }
});
```

## File Uploads

`parseBody()` and `rawBody()` hold the whole body in memory. For files, use `file()` or `parts()`: they read the request as it arrives, only as fast as you write it.

### One file

```ts
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { useBody } from '@wooksjs/http-body'

app.post('/documents', async () => {
    const upload = await useBody().file({ maxSize: 50 * 1024 * 1024 })
    const id = randomUUID()
    const bytes = await upload.saveTo(join(UPLOADS, id))
    return { id, bytes, name: upload.filename, type: upload.contentType }
})
```

The same endpoint takes both ways a client sends a file:

```ts
await fetch('/documents', { method: 'POST', body: file }) // the file is the body

const form = new FormData() // or an HTML form with enctype="multipart/form-data"
form.append('document', file)
await fetch('/documents', { method: 'POST', body: form })
```

Of a form, `file()` takes the first file; `file({ field: 'document' })` takes the one of that field. Other fields are not read. A form without such a file is a `400`. A file sent as the body has no `filename`, and an empty body is an empty file.

### Fields and several files

```ts
app.post('/album', async () => {
    const saved: string[] = []
    let title = ''
    for await (const part of useBody().parts({ maxSize: 200 * 1024 * 1024 })) {
        if (part.filename) {
            const id = randomUUID()
            await part.saveTo(join(UPLOADS, id))
            saved.push(id)
        } else if (part.name === 'title') {
            title = await part.text()
        }
    }
    return { title, saved }
})
```

Parts come in the order the client sent them, one at a time: read a part before you ask for the next one. A part you do not read is skipped. Any other content type than `multipart/form-data` is a `415`.

### A part

| Member | |
|---|---|
| `name` | The form field (`''` when the file is the body) |
| `filename` | The name the client sent; `undefined` for a text field, `''` for a file input left empty |
| `contentType` | The type the client declared |
| `saveTo(path)` | Writes a file, resolves to its size in bytes |
| `text(maxSize?)` | The content as a string; more than `maxSize` bytes (1 000 000) is a `413` |
| `stream` | The content as a Node `Readable`, for example to send it on to object storage |

`saveTo()` writes to a temporary file next to `path` and renames it when it is complete. A refused or broken upload leaves nothing behind.

### Limits

| Option | Default | |
|---|---|---|
| `maxSize` | `maxInflated` (10 MB) | The whole body, `413` |
| `maxPartSize` | none | One part (`parts()` only), `413` |
| `maxParts` | 255 | Number of parts (`parts()` only), `413` |
| `readTimeoutMs` | `readTimeoutMs` (10 s) | No bytes from the client for this long, `408` |

The client gets the answer although it is still sending. A slow disk or storage does not count towards `readTimeoutMs`.

::: tip Uploads longer than five minutes
Node itself ends a request that takes longer than `server.requestTimeout`, 300 seconds by default, however steadily it arrives. Raise it (or turn it off with `0`) if clients upload very large files or have slow connections:

```ts
app.getServer().requestTimeout = 0 // after app.listen()
```
:::

-   **DON'T build a path from `filename`.** The client chooses it, `../../` included. Generate your own name and store `filename` as data.
-   **DON'T trust `contentType`.** Check the content when it matters.
-   **DON'T mix the ways:** a body read with `file()`, `parts()` or `bodyStream()` cannot be read again with `parseBody()` or `rawBody()`.

To stream a body without form handling, use [`useRequest().bodyStream()`](/webapp/composables/request#streaming-the-body).

## Gotchas

-   **Malformed JSON and prototype-pollution keys throw `HttpError(400)`.** JSON bodies containing `__proto__`, `constructor`, or `prototype` keys are rejected; the same keys are rejected as urlencoded and form-data field names.
-   **Parsed form-data/urlencoded objects have a null prototype** — no `hasOwnProperty` or other `Object.prototype` methods.
-   **`parseBody()` of `multipart/form-data` handles text fields only.** Values are parsed line-by-line and trimmed, so a file is not preserved byte-for-byte — use [`file()` or `parts()`](#file-uploads) for files. Limits (not configurable): 255 fields, 100-character field names, 100 KB per field value — exceeding them throws `HttpError(413)`.
-   **Repeated form-data fields follow the [`toJson()` rules](/webapp/composables/request#arrays-and-safe-tojson-conversion), like urlencoded ones.** A name ending in `[]` collects its values into an array (`tags[]` → `{ 'tags[]': ['a', 'b'] }`); any other repeated name throws `HttpError(400)`. An empty field is `''`, an empty `application/json` part is left out. A missing boundary, or an `application/json` part that does not parse, throws `HttpError(400)`.
-   **Unrecognized or missing `Content-Type` returns the body as a plain string** — no error is thrown.
-   **Body size and read-time limits apply** to `rawBody()`/`parseBody()` — see [Body Size Limits](/webapp/composables/request#body-size-limits).

## Seeding a Body in a Child Context

When one handler runs another handler's logic in-process with a *different* payload (a nested route invocation, a batch fanned out over child contexts), create a child `EventContext` ([parent contexts](/wooks/advanced/wooks-context#parent-contexts)) and seed its body with `seedBody()`. Inside the child, `useBody().parseBody()`, `useBody().rawBody()`, `useRequest().rawBody()` and `useBody().is()` answer from the seeded value; everything else (request, headers, auth, route params set on the child) still reads through the parent.

```ts
import { EventContext, current, run } from '@wooksjs/event-core'
import { seedBody, useBody } from '@wooksjs/http-body'

app.post('/batch', async () => {
    const parent = current()
    const child = new EventContext({ logger: parent.logger, parent })
    seedBody(child, { ids: [1, 2] })
    return run(child, async () => useBody().parseBody()) // { ids: [1, 2] }
})
```

Options (`seedBody(ctx, body, { raw?, contentType? })`):

| Option | Default | Effect |
| --- | --- | --- |
| `raw` | `body` for a string / `Buffer`, else `JSON.stringify(body)` | The bytes `rawBody()` returns |
| `contentType` | `text/plain` (string), `application/octet-stream` (`Buffer`), `application/json` (other values); the request's `Content-Type` when `body` is `undefined` | What `useBody().is()` checks against |

To seed bytes and let `parseBody()` parse them like a real request, pass `undefined` as the body: `seedBody(child, undefined, { raw: 'a=1', contentType: 'application/x-www-form-urlencoded' })`.

`seedRawBody(ctx, raw)` from `@wooksjs/event-http` seeds only `useRequest().rawBody()` — use it when the child never uses `@wooksjs/http-body`; otherwise use `seedBody()`, or a parent's already parsed body is read through.

-   **Seed before anything in the child reads the body.** The parent's own body (and its cached `useBody()` / `useRequest()`) is never touched, even if it was already parsed.
-   **Headers are not rewritten.** `useHeaders()['content-type']` / `content-length` and `useRequest().url` still describe the parent request — only the body readers change.

## Custom Body Parser

Use `rawBody` to access the raw body buffer for custom parsing:
```js
import { useBody } from '@wooksjs/http-body';

app.post('test', async () => {
    const { rawBody } = useBody();

    const bodyBuffer = await rawBody();

    // Custom parsing logic for bodyBuffer...
});
```

For reusable parsing logic, create a custom composable with `defineWook` and `cached`:

::: code-group

```ts [custom-parser-composable.ts]
import { useBody } from '@wooksjs/http-body';
import { useHeaders } from '@wooksjs/event-http';
import { defineWook, cached } from '@wooksjs/event-core';

export const useCustomBody = defineWook((ctx) => {
    // Using the `rawBody` composable to get the raw body buffer
    const { rawBody } = useBody(ctx);

    // Preparing default body parser for fallbacks
    const defaultParser = useBody(ctx).parseBody;

    // Getting the content-type
    const { 'content-type': contentType } = useHeaders(ctx);

    // A cached slot ensures parsing happens only once per request
    const parsedSlot = cached(async (ctx) => {
        // Do custom parsing only for 'my-custom-content'
        if (contentType === 'my-custom-content') {
            const bodyBuffer = await rawBody();
            const parsedBody = '...'
            // Your custom parsing logic for bodyBuffer...
            return parsedBody
        } else {
            // Fallback to default parser
            return defaultParser();
        }
    });

    return {
        parseBody: () => ctx.get(parsedSlot),
        rawBody,
    };
});
```

```ts [index.ts]
import { useCustomBody } from './custom-parser-composable';

app.post('test', async () => {
    const { parseBody } = useCustomBody();
    console.log(await parseBody());
});
```

:::

`defineWook` runs the factory once per request. The `cached` slot ensures parsing happens only once even if `parseBody` is called multiple times. See [Custom Composables](/webapp/more-hooks) for more examples.
