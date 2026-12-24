# Event Context

Each event has an `EventContext`: it holds the data of this event while it is handled. Composables read from it and write to it. You need this page when you [write composables](/wooks/custom-composables) or an [adapter](/wooks/advanced/wooks-adapter). All functions here come from `@wooksjs/event-core`.

```ts
import { createEventContext, current, defineEventKind, key, slot } from '@wooksjs/event-core'

const jobKind = defineEventKind('JOB', { id: slot<string>() })
const progress = key<number>('progress')

createEventContext({ logger: console }, jobKind, { id: '7' }, () => {
  const ctx = current()
  ctx.set(progress, 50)
  console.log(ctx.get(jobKind.keys.id), ctx.get(progress)) // 7 50
})
```

The context stays the same after an `await` and in all functions that are called during the event. Node.js keeps track of it with `AsyncLocalStorage`.

## Get the context

| Function | |
|---|---|
| `current()` | the context of the current event. Throws `[Wooks] No active event context` outside of events |
| `tryGetCurrent()` | the same, or `undefined` outside of events |

A composable made with `defineWook()` gets the context as the argument of your function.

## Slots

A slot is one typed place in the context. Create slots once, at the top of a module, not during an event.

| Function | |
|---|---|
| `key<T>(name)` | a value that you set. The name appears only in error messages: two keys with the same name are two slots |
| `cached<T>(fn)` | a value that `fn(ctx)` calculates when it is first read. The result is kept for the event, an error too |
| `cachedBy<K, V>(fn)` | returns a function `(argument, ctx?)` that keeps one result of `fn(argument, ctx)` per argument. If `fn` throws, nothing is kept |
| `defineWook<T>(fn)` | returns a composable `(ctx?) => T`. Its slot is available as `_slot` |

When to use which: [Write your own composables](/wooks/custom-composables#which-one-to-use).

## `EventContext`

| Member | |
|---|---|
| `get(slot)` | the value: of this event, else of the nearest [parent](/wooks/child-events) that has it. A `cached` slot is calculated if nobody has it. A key without a value throws `Key "…" is not set` |
| `set(slot, value)` | sets the value. If this event has none but a parent has one, it is replaced **in the parent**. Also works for a `cached` slot and replaces its result |
| `has(slot)` | whether this event or a parent has a value. `undefined` counts as a value if it was set. Does not calculate a `cached` slot |
| `getOwn(slot)`, `setOwn(slot, value)`, `hasOwn(slot)` | the same for this event only |
| `seed(kind, values)` | sets the start values of an [event kind](#event-kinds), in this event only |
| `logger` | the logger of the event, see [Logging](/wooks/advanced/logging) |
| `parent` | the context of the parent, or `undefined` |

## Create an event

### `createEventContext(options, kind, values, fn)`

Creates a context, sets the start values of the kind, and runs `fn` inside. It returns what `fn` returns.

| Option | |
|---|---|
| `logger` | required: an object with `info`, `warn`, `error` and `debug` |
| `parent` | the context of the event that starts this one |

`createEventContext(options, fn)` does the same without a kind. Use it in tests only: such an event has no type and no start values, and [tracing](/wooks/observability) does not see it.

### `run(ctx, fn)`

Runs `fn` with a context that you have already, for example from `new EventContext(options)`. It returns what `fn` returns.

## Event kinds

`defineEventKind(name, slots)` describes one kind of event: its name and the values it starts with.

```ts
import { defineEventKind, slot } from '@wooksjs/event-core'

export const jobKind = defineEventKind('JOB', {
  id: slot<string>(),
  payload: slot<unknown>(),
})
```

- `slot<T>()` gives a value its type.
- `jobKind.keys.id` is the key for reading the value: `ctx.get(jobKind.keys.id)`.
- When you create the event, the compiler checks that all values are there and have the right type.

## Standard keys

| Key | Value |
|---|---|
| `eventTypeKey` | the name of the event kind: `'http'`, `'CLI'`, `'WF'`, `'ws:connection'`, `'ws:message'`, or your own |
| `routeParamsKey` | the parameters of the route. Read them with [`useRouteParams()`](/wooks/generic-wooks#userouteparams) |

```ts
import { eventTypeKey, tryGetCurrent } from '@wooksjs/event-core'

export function isHttp() {
  const ctx = tryGetCurrent()
  return ctx?.has(eventTypeKey) === true && ctx.get(eventTypeKey) === 'http'
}
```

## Load it only once

The context works only if the process has one copy of `@wooksjs/event-core`. The messages about this are explained in [Version and duplicate errors](/wooks/one-runtime).
