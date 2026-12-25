# Locale

Decide in one place which language a request wants, and read it anywhere with `useLocale()`. Wooks does not translate: for the texts, use an i18n library or a map of your own.

```ts
import { createHttpApp, useAcceptLanguage, useCookies, useLocale, useResponse } from '@wooksjs/event-http'

const languages = ['en', 'de', 'pt-BR']
const hello: Record<string, string> = { en: 'Hello', de: 'Hallo', 'pt-BR': 'Olá' }

const app = createHttpApp({
  resolveLocale: () => {
    useResponse().vary('Cookie')
    const chosen = useCookies().getCookie('lang')
    return languages.find((language) => language === chosen) // a choice made before
      ?? useAcceptLanguage().negotiate(languages, 'en') // or the settings of the browser
  },
})

app.get('/hello', () => hello[useLocale().get() ?? 'en'])
```

Always compare a value from a cookie or the query with your list, as here. The client can send any text.

`resolveLocale` runs when a handler asks for the locale, once per request. A request that never asks does not run it, and its answer gets no `Vary` header from it.

`vary('Cookie')` tells caches that the answer depends on the cookie, so that one visitor does not get the language of another. For the `Accept-Language` header, `negotiate()` does it for you.

## Read and change it

| Call | |
|---|---|
| `useLocale().get()` | The locale, or `undefined` if there is none |
| `.set('de')` | Set it for this event and its [child events](/wooks/child-events) |
| `.set(() => …)` | Set a function that runs at the first `get()`. Its result is kept. If it throws, the next `get()` runs it again |
| `.set(undefined)` | Clear it for this event |

`useLocale()` works for every kind of event. An event started by another one, for example a workflow started in a handler, has the locale of the request, and so has a request made with [`app.fetch()`](./fetch) in a handler. A change in the child does not reach the parent.

## Choose from your languages

`useAcceptLanguage().negotiate(available, fallback?)` compares the `Accept-Language` header with your list. It returns the language as you wrote it, or `fallback`, or `undefined`.

| Header | `available` | Result |
|---|---|---|
| `de-DE,de;q=0.9,en;q=0.8` | `['en', 'de']` | `de` |
| `de-CH` | `['en', 'de']` | `de`: the region is dropped |
| `en` | `['en-US', 'en-GB']` | `en-US`: the first one that fits |
| `fr;q=0.5, en;q=0.9` | `['fr', 'en']` | `en`: the higher `q` wins, then the order in the header |
| `ru;q=0, *` | `['ru', 'en']` | `en`: `q=0` means "not this one" |

- Upper and lower case do not matter, and malformed entries are skipped.
- `q=0` excludes everything below it: `en;q=0, en-US` excludes `en-US` too.
- With an empty list and no fallback the result is `undefined`.

`languages()` lists what the client accepts, the preferred one first. `acceptLanguage` is the header itself.

## Error messages in the language of the client

Throw errors with a [`code` and `params`](./errors#error-codes-and-params), and translate them in one place. `MIN_LENGTH` is one of the [codes](https://atscript.dev/packages/typescript/validation-reference#error-codes) that Atscript gives its validation errors:

```ts
import { createHttpApp, HttpError, useAcceptLanguage, useLocale } from '@wooksjs/event-http'

const german: Record<string, (params?: Record<string, unknown>) => string> = {
  MIN_LENGTH: (params) => `Mindestens ${params?.min} Zeichen`,
}

const app = createHttpApp({
  resolveLocale: () => useAcceptLanguage().negotiate(['en', 'de'], 'en'),
  transformErrorBody: (body) => {
    const text = useLocale().get() === 'de' && body.code ? german[body.code] : undefined
    return text ? { ...body, message: text(body.params) } : body
  },
})

app.post('/users', () => {
  throw new HttpError(422, {
    message: 'At least 3 characters', // for clients without a translation
    code: 'MIN_LENGTH',
    params: { min: 3 },
  })
})
```

The forms of workflows are translated in another place: see [Translate the answers](/wf/outlets#translate-the-answers).

## Next

- [Change every error](./errors#transforming-every-error-body)
- [Caching and `Vary`](./caching#vary)
