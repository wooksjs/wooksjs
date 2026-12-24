# Static Files

`serveFile()` sends a file from the disk. It sets the content type, lets the browser keep a copy, and can send a part of a file, so that videos can be skipped and downloads resumed.

```bash
npm install @wooksjs/http-static
```

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import { serveFile } from '@wooksjs/http-static'

const app = createHttpApp()

function sendFile() {
  const path = useRouteParams<{ '*': string }>().get('*')
  return serveFile(path, {
    baseDir: './public',
    cacheControl: { public: true, maxAge: '10m' },
  })
}

app.get('/static/*', sendFile)
app.head('/static/*', sendFile)
```

`GET /static/img/logo.svg` sends `./public/img/logo.svg`. A file that does not exist is a `404`. The second route answers `HEAD` requests, which [no route does by itself](./routing).

::: danger Everything in `baseDir` is public
- Always set `baseDir`, to a folder that contains nothing else. Without it, files come from the folder in which you started the process, with your `package.json`, your source code and your `.env`.
- Files whose names begin with a dot are sent like all others.
- Symbolic links are followed, even out of `baseDir`.
:::

A path that leaves `baseDir`, such as `../package.json`, is refused with a `403`.

## Options

| Option | Default | Meaning |
|---|---|---|
| `baseDir` | the folder where the process was started | The folder with the files |
| `index` | none | The file to send for a folder, for example `'index.html'` |
| `defaultExt` | none | The extension to try when the path has none and does not exist. With `'html'`, `/about` sends `about.html` |
| `listDirectory` | `false` | Show the content of a folder as a page, dot files too. It wins over `index` |
| `cacheControl` | none | [`Cache-Control`](./caching#cache-control) as an object, for example `{ public: true, maxAge: '1d' }` |
| `expires`, `pragmaNoCache` | none | The older headers for caches |
| `headers` | none | More headers, as an object. They replace the ones that `serveFile()` sets, for example `Content-Type`, but not `Content-Length` and `Content-Range` |
| `allowDotDot` | `false` | Allow paths that leave `baseDir`. Never turn it on for a path that comes from a request |

A folder without `index` or `listDirectory` is a `404`.

`Content-Type` has no charset, and a type that is not known is `application/octet-stream`. If your pages do not declare their encoding themselves, set it with `headers`.

## A site with a start page

`*` needs at least one character, so `/*` does not match `/`. With `/*?` the rest is optional, and then the parameter can be missing:

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import { serveFile } from '@wooksjs/http-static'

const app = createHttpApp()

app.get('/api/orders', () => [{ id: 1 }])

app.get('/*?', () => {
  const path = useRouteParams<{ '*'?: string }>().get('*') ?? ''
  return serveFile(path, { baseDir: './site', index: 'index.html', defaultExt: 'html' })
})
```

`/` sends `site/index.html`, and `/about` sends `site/about.html`. Routes with a longer path, such as `/api/orders`, [come first](./routing#which-route-wins).

When the address of a folder has no slash at its end, the client is redirected to the one with a slash. Otherwise relative links in the page would be wrong.

## A file for some users only

A file route is a route like any other: check first, then send. `Content-Disposition` makes the browser save the file under a name that you choose. In `headers` it is sent only with the file, not with a `404`.

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import { serveFile } from '@wooksjs/http-static'
import { requireUser } from './user.ts'

const app = createHttpApp()

app.get('/invoices/:id(\\d+)', async () => {
  await requireUser() // throws a 401
  const { id } = useRouteParams<{ id: string }>().params
  return serveFile(`${id}.pdf`, {
    baseDir: './invoices',
    cacheControl: { private: true, noCache: true },
    headers: { 'content-disposition': `attachment; filename="invoice-${id}.pdf"` },
  })
})
```

## Caching and ranges {#conditional-requests-ranges}

Each file has an `ETag` and a `Last-Modified`. If the browser has the current version, the answer is a [`304`](./caching#conditional-get-304) without a body. With `maxAge` in `cacheControl`, the browser does not even ask during that time.

::: warning Several servers
The `ETag` is made of the number of the file on its disk, its size and its date. Copies of a file on two servers have different tags, so a browser that changes from one to the other loads the file again.
:::

For a `GET` with a `Range` header, only that part is read and sent:

| `Range` | Answer |
|---|---|
| `bytes=0-99`, `bytes=100-`, `bytes=-50` (the last 50 bytes) | `206` with this part and `Content-Range` |
| begins after the end of the file, `bytes=-0`, or any range of an empty file | `416` with the size in `Content-Range` |
| several ranges, another unit, not valid | the whole file, `200` |

- With `If-Range`, the part is sent only if the file has not changed, otherwise the whole file. It takes the exact `ETag` or the exact date of `Last-Modified`.
- `304` and `412` are decided before the range.
- The errors `404`, `412` and `416` are never cached, whatever `cacheControl` says.

Files are streams, so they are not [compressed](./compression). For a busy site, let a proxy or a CDN do that.

## Next

- [Caching and 304](./caching)
- [File uploads](./uploads)
- [Security headers](./headers)
