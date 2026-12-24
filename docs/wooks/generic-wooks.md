# Composables for Every Event

These composables work in all kinds of events: HTTP requests, WebSocket messages, commands, workflow steps, and [events of your own](/wooks/advanced/wooks-adapter).

```ts
import { useEventId } from '@wooksjs/event-core'
import { createHttpApp, useLogger, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()

app.get('/orders/:id', () => {
  const { id } = useRouteParams<{ id: string }>().params
  useLogger('orders').info(`Request ${useEventId().getId()} reads order ${id}`)
  return { id }
})

app.listen(3000)
```

| Composable | Gives |
|---|---|
| [`useRouteParams()`](#userouteparams) | the parameters of the path |
| [`useLogger(topic?)`](#uselogger) | the logger |
| [`useEventId()`](#useeventid) | a unique id of the event |
| [`useLocale()`](#uselocale) | the language |

All are in `@wooksjs/event-core`. Each adapter package, such as `@wooksjs/event-http`, exports them too, except `useEventId`.

## `useRouteParams()`

```ts
const { params, get } = useRouteParams<{ id: string }>()
params.id // '42'
get('id') // '42'
```

For the route `/orders/:id` these are the parts of the path, for the command `deploy :env` its arguments. Values are strings, or a list of strings when the pattern uses a name more than once. The type is your statement about the pattern: nothing checks it.

If no route was looked up for this event, it throws `Key "routeParams" is not set`.

## `useLogger()`

```ts
useLogger().warn('Stock is low')
useLogger('orders').warn('Stock is low') // with a topic
```

The logger has the methods `error`, `warn`, `info` and `debug`. [Logging](/wooks/advanced/logging) explains topics, levels, and how to use a logger of your own.

## `useEventId()`

```ts
const id = useEventId().getId() // '8f14e45f-…'
```

A random UUID, created when you first ask for it. It stays the same for the whole event.

A [child event](/wooks/child-events) has an id of its own. To find the messages of one WebSocket connection in the log, write the id of the connection too: `useEventId(currentConnection()).getId()`.

## `useLocale()`

```ts
useLocale().set('de') // for this event and its child events
useLocale().set(() => pickLocale()) // your function, called once on the first get()
useLocale().get() // 'de', or undefined if nothing was set
```

Wooks only keeps the language. It does not translate. A child event reads the language of its parent, and a language set in the child does not change the parent. For HTTP, you choose the language of all requests in one place: see [Locale](/webapp/locale).

## In code that has the context

Each of these composables also takes the [event context](/wooks/advanced/wooks-context) as its last argument: `useRouteParams(ctx)`, `useLogger('orders', ctx)`. You need it to ask about [another event](/wooks/child-events) or [in a callback](/wooks/custom-composables#callbacks-of-other-events).
