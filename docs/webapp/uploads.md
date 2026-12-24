# File Uploads

`file()` reads an uploaded file while you save it, only as fast as you write it. The file is never held in memory.

```bash
npm install @wooksjs/event-http @wooksjs/http-body
```

```ts
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHttpApp } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const UPLOADS = './uploads'
mkdirSync(UPLOADS, { recursive: true })

const app = createHttpApp()

app.post('/documents', async () => {
  const file = await useBody().file({ maxSize: 50 * 1024 * 1024 })
  const id = randomUUID()
  const bytes = await file.saveTo(join(UPLOADS, id))
  return { id, bytes, name: file.filename, type: file.contentType }
})

app.listen(3000)
```

A client can send the file in a form, or as the body itself:

```bash
curl -F document=@invoice.pdf http://localhost:3000/documents
# {"id":"70b3…","bytes":20,"name":"invoice.pdf","type":"application/pdf"}

curl --data-binary @invoice.pdf -H 'content-type: application/pdf' http://localhost:3000/documents
# {"id":"5d0c…","bytes":20,"type":"application/pdf"}
```

In the browser:

```ts
export async function send(file: File) {
  const form = new FormData() // or a <form enctype="multipart/form-data">
  form.append('document', file)
  await fetch('/documents', { method: 'POST', body: form })

  await fetch('/documents', { method: 'POST', body: file }) // the file is the body
}
```

Of a form you get the first file, or the file of the field you name: `file({ field: 'document' })`. A form without it is a `400`. The other fields are not read. If the file is the body, an empty body is an empty file.

## The uploaded file

| Member | |
|---|---|
| `saveTo(path)` | writes the file and gives its size in bytes. It writes to a temporary file next to `path` and renames it at the end, so a refused or broken upload leaves nothing behind. A file that is already at `path` is replaced |
| `stream` | the content as a Node.js `Readable`, for example to pass it on to object storage |
| `text(maxSize?)` | the content as a string. More than `maxSize` bytes (default 1,000,000) is a `413` |
| `filename` | the name that the client sent. `undefined` for a text field and when the file is the body, `''` for a file input left empty |
| `contentType` | the type that the client declared |
| `name` | the form field, `''` when the file is the body |

::: warning
The client chooses `filename` and `contentType`. Never use `filename` in a path: it may contain `../../`. Make a name of your own and keep `filename` as data. If the type matters, check the content.
:::

## Several files and fields

`parts()` gives the fields and files of a form one after the other, in the order in which the client sent them. Read a part before you go on to the next one: a part that you do not read is skipped.

```ts
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { createHttpApp } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

const app = createHttpApp()

app.post('/albums', async () => {
  const saved: string[] = []
  let title = ''
  for await (const part of useBody().parts({ maxSize: 200 * 1024 * 1024 })) {
    if (part.filename) {
      const id = randomUUID()
      await part.saveTo(join('./uploads', id)) // the folder must exist
      saved.push(id)
    } else if (part.name === 'title') {
      title = await part.text()
    }
  }
  return { title, saved }
})
```

A request that is not `multipart/form-data` gets a `415`.

If a later part is refused or the client leaves, the loop throws, but the files saved before stay on the disk. Catch the error, delete them, and throw it again.

## The body as a stream

`bodyStream()` gives the body as a Node.js `Readable`, whatever its type. A gzip, deflate or brotli body is decompressed on the way.

```ts
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createHttpApp, useRequest } from '@wooksjs/event-http'

const app = createHttpApp()

app.put('/backups/latest', async () => {
  const body = useRequest().bodyStream({ maxSize: 500 * 1024 * 1024 })
  await pipeline(body, createWriteStream('./uploads/latest.bak'))
})
```

Unlike `saveTo()`, `createWriteStream()` empties an existing file at once, so a broken upload leaves a part of the new one. To keep the old file until the new one is complete, use `file()` and `saveTo()`.

If the headers already show that the body must be refused, the call throws. Otherwise the stream fails with the `HttpError`, and with `pipeline()` your handler does too.

::: warning A body can be streamed once
After `file()`, `parts()` or `bodyStream()`, the body cannot be read again: `parseBody()`, `rawBody()` and a second stream throw. The other way round works: after `rawBody()` you get a stream of the bytes in memory.
:::

## Limits

| Option | Default | Refused with |
|---|---|---|
| `maxSize` | `maxInflated`, 10 MB | `413` when the whole body is larger, as sent or after decompression |
| `maxPartSize` (`parts()` only) | none | `413` when a part that you read is larger. A skipped part is not measured |
| `maxParts` (`parts()` only) | 255 | `413` when there are more parts |
| `readTimeoutMs` | `readTimeoutMs`, 10 seconds | `408` when the client sends nothing for so long. `0`: no limit |

The defaults come from the [body limits](./body-limits) of the app. `maxCompressed` and `maxRatio` do not apply here. A slow disk on your side does not count towards `readTimeoutMs`. The client gets the answer even while it is still sending.

::: warning Uploads that take longer than five minutes
Node.js itself ends a request after 300 seconds, even if it arrives steadily. For very large files or slow connections, raise this limit or turn it off with `0`:

```ts
import { createHttpApp } from '@wooksjs/event-http'

const app = createHttpApp()
await app.listen(3000)
app.getServer()!.requestTimeout = 0
```
:::

## Next

- [Body limits](./body-limits)
- [Static files](./static): send files to the client
