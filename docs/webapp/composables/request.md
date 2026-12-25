# Read the Request

Composables give you the parts of the request. Call them in the handler, or in any function that it calls.

```ts
import { createHttpApp, useRequest, useUrlParams } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders', () => {
  const { method, url, getIp } = useRequest()
  const status = useUrlParams().params().get('status')
  return { method, url, ip: getIp(), status }
})

app.listen(3000)
```

```bash
curl 'http://localhost:3000/orders?status=open'
# {"method":"GET","url":"/orders?status=open","ip":"::1","status":"open"}
```

The parameters of the path come from [`useRouteParams()`](../routing), cookies from [`useCookies()`](../cookies), and the body from [`useBody()`](../body).

## Query parameters

`useUrlParams()` has three functions:

| Function | Gives |
|---|---|
| `params()` | the standard `URLSearchParams`, with one more method, `toJson()` |
| `toJson()` | all parameters as an object |
| `raw()` | the text with its question mark, for example `?status=open`, or `''` |

A key with `[]` at its end is a list. The brackets stay in the key:

```ts
import { createHttpApp, useUrlParams } from '@wooksjs/event-http'

const app = createHttpApp()

// GET /search?status=open&tags[]=urgent&tags[]=api
app.get('/search', () => useUrlParams().toJson())
// { "status": "open", "tags[]": ["urgent", "api"] }
```

`toJson()` answers with a `400` when a key without `[]` occurs twice, and when a key is called `__proto__`, `constructor` or `prototype`. To read a repeated key, use `params().getAll('key')`. All values are strings, and the object has no prototype.

## Method, address and headers

| Member of `useRequest()` | |
|---|---|
| `method` | for example `'POST'` |
| `url` | the path with the query, as sent |
| `headers` | the headers, with names in lower case |
| `getIp()`, `protocol()`, `host()` | the client, see below |
| `reqId()` | a UUID for this request, the same as `useEventId().getId()` |
| `rawBody()`, `bodyStream()` | the bytes of the body, see [Parse the body](../body) and [File uploads](../uploads) |
| `onLateBody(check)` | runs `check` again once a slow body is in, see [Check rights again](../body#late-body) |
| `isCompressed()` | whether the body arrives with gzip, deflate or brotli |
| `raw` | the `IncomingMessage` of Node.js |

`useHeaders()` is the short way to the headers:

```ts
import { createHttpApp, useHeaders } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/agent', () => {
  const { 'user-agent': agent } = useHeaders()
  return agent ?? 'unknown'
})
```

## Client IP, protocol and host

`getIp()` is the address of the client, `protocol()` is `'https'` or `'http'`, and `host()` is the host with its port, as the client asked for it.

They come from the connection and the `Host` header. Behind a load balancer or another proxy, that is the proxy and not the client, until you set [`trustProxy`](../proxy-trust).

::: warning
The client chooses `host()`. Compare it with a list of your own hosts before you build a link or a redirect with it.

`getIpList()` gives `{ remoteIp, forwarded }`: the address of the connection and every entry of `X-Forwarded-For`, unchecked. A client can write anything there, so never decide by it.
:::

## Authorization

`useAuthorization()` takes the `Authorization` header apart:

```ts
import { createHttpApp, HttpError, useAuthorization, useResponse } from '@wooksjs/event-http'
import { findUserByToken, listOrders } from './orders.ts'

const app = createHttpApp()

app.get('/orders', async () => {
  const { is, credentials } = useAuthorization()
  const user = is('bearer') ? await findUserByToken(credentials()!) : undefined
  if (!user) {
    useResponse().setHeader('www-authenticate', 'Bearer')
    throw new HttpError(401, 'Log in first')
  }
  return listOrders(user.id)
})
```

| Member | |
|---|---|
| `authorization` | the whole header, or `undefined` |
| `type()` | the scheme as the client wrote it, for example `'Bearer'`. `null` without a header, and when the header has no scheme |
| `credentials()` | what follows the scheme. Without a scheme: the whole value. `null` without a header |
| `is(type)` | compares the scheme, upper or lower case does not matter |
| `basicCredentials()` | `{ username, password }` for the scheme `Basic`, otherwise `null`. Read as UTF-8; the password may contain colons |

::: warning
These functions only read the header. Whether the token or the password is right is for you to check, or for a library such as [Aooth](https://aooth.moost.org/auth/credentials#check-a-request).
:::

To use the same check in many handlers, put it into a [composable of your own](../more-hooks).

## Accept header

`useAccept().has(type)` tells whether a type occurs in the `Accept` header. It knows the short names `'json'`, `'html'`, `'xml'` and `'text'`; write any other type in full, for example `'image/webp'`.

```ts
import { createHttpApp, useAccept, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders/1', () => {
  const order = { id: 1, product: 'Keyboard' }
  useResponse().vary('Accept') // for caches: the answer depends on this header
  if (!useAccept().has('html')) return order
  useResponse().setContentType('text/html; charset=utf-8')
  return `<h1>${order.product}</h1>`
})
```

It is a simple search in the text, not a negotiation:

- Preferences are not read: `application/json;q=0`, which means "not JSON", counts as JSON.
- `*/*` accepts everything only when it is the whole header. `text/*` accepts nothing.

`accept` is the header itself, if you need more. For languages there is a real negotiation: [Locale](../locale).

## Next

- [Parse the body](../body)
- [Cookies](../cookies)
- [Send a response](./response)
