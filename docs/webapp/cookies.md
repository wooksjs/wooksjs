# Cookies

Read cookies with `useCookies()`, and set them on the response.

```ts
import { randomUUID } from 'node:crypto'
import { createHttpApp, HttpError, useCookies, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()
const sessions = new Set<string>()

app.post('/login', () => {
  const id = randomUUID()
  sessions.add(id)
  useResponse().setCookie('session', id, {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    maxAge: '14d',
  })
})

app.get('/account', () => {
  const session = useCookies().getCookie('session')
  if (!session || !sessions.has(session)) throw new HttpError(401, 'Log in first')
  return 'Welcome back'
})
```

::: warning
A client can change its cookies. Wooks does not sign or encrypt them, so keep a random id in the cookie and the data on the server.
:::

## Read

`getCookie(name)` gives the decoded value, or `null` when the cookie is missing or empty. Names are case-sensitive: `session` and `Session` are two cookies. `raw` is the whole `Cookie` header, or `undefined`.

## Set

`setCookie(name, value, attributes)` encodes the value for you. An attribute that you leave out is not sent, and then the rules of the browser apply. There are no safe defaults: set `httpOnly` and `secure` yourself.

| Attribute | Type | Meaning |
|---|---|---|
| `path` | `string` | The cookie is sent to this path and below. Without it: only to addresses next to the one that set it, so nearly always write `'/'` |
| `httpOnly` | `boolean` | Scripts on the page cannot read it |
| `secure` | `boolean` | Sent over HTTPS only |
| `sameSite` | `'Lax'`, `'Strict'`, `'None'`, `boolean` | Whether requests that come from other sites carry it. `true` is `'Strict'`, `false` sends nothing |
| `maxAge` | seconds, or a string such as `'14d'` | How long the browser keeps it, see [Durations](#durations) |
| `expires` | `Date`, a date as a string, or milliseconds | Until when the browser keeps it. `maxAge` wins if both are set |
| `domain` | `string` | Send it to this domain and its subdomains |

An unknown attribute, or a name with a space or another character that is not allowed, answers with a `500`.

`setCookieRaw('a=1; Path=/')` adds a finished `Set-Cookie` line.

## Delete

To delete a cookie in the browser, set it again with `maxAge: 0`. `path` and `domain` must be the same as when you set it:

```ts
import { createHttpApp, useResponse } from '@wooksjs/event-http'

const app = createHttpApp()

app.post('/logout', () => {
  useResponse().setCookie('session', '', { path: '/', maxAge: 0 })
})
```

This deletes the cookie in this browser only. Delete the session on the server too, or a copy of the cookie still works.

The other methods only change what this answer is about to send. They delete nothing in the browser:

| Method of `useResponse()` | |
|---|---|
| `getCookie(name)` | the cookie that you have set in this answer: `{ value, attrs }`, or `undefined` |
| `removeCookie(name)` | take back a `setCookie()` |
| `clearCookies()` | take back all, those of `setCookieRaw()` too |

An [error answer](./errors) keeps the cookies that you have set before the error.

## Durations

`maxAge` of a cookie, `maxAge` and `sMaxage` of [`setCacheControl()`](./caching), and `setAge()` take the same values:

- **A number is seconds.** `86400` is one day. Do not multiply by 1000.
- **A string has units**: `'1d'`, `'1h 30m'`, `'1.5h'`. The units are `ms`, `s`, `m`, `h`, `d`, `w`, `M` (30 days) and `Y` (365 days).
- The result is rounded down to whole seconds and kept between `0` and `2147483648`. So a negative number is `0`, and a cookie with `0` is deleted.
- Anything else throws a `TypeError`, and the client gets a `500`: `'15x'`, `''`, a string without a unit such as `'3600'`, `NaN`, `Infinity`.

Points in time are different: `expires` and `setExpires()` take milliseconds, like `Date.now()`.

## Next

- [Read the request](./composables/request)
- [Refuse requests without a login](./composables/request#authorization)
- [Caching and 304](./caching)
