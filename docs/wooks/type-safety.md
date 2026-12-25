# Type Safety

You rarely write a type for a composable: TypeScript takes it from the code. This page says what the compiler checks, and where a type is only your statement about the data.

## Checked by the compiler

```ts
import { cachedBy, current, defineWook, key } from '@wooksjs/event-core'

const userId = key<string>('userId')
const orderTitle = cachedBy((id: number) => `Order ${id}`)
const useOwner = defineWook((ctx) => ({ isOwner: (id: string) => ctx.get(userId) === id }))

export function example() {
  const ctx = current()
  ctx.set(userId, 'u1')
  const id = ctx.get(userId) // string
  const { isOwner } = useOwner() // (id: string) => boolean

  // @ts-expect-error: the key holds a string
  ctx.set(userId, 1)
  // @ts-expect-error: the argument is a number
  orderTitle('5')

  return isOwner(id)
}
```

| | The compiler knows |
|---|---|
| `key<T>(name)` | what you may set, and what you get |
| `cached(fn)`, `defineWook(fn)` | the result, from what `fn` returns |
| `cachedBy(fn)` | the argument and the result |
| `defineEventKind(name, slots)` | the [start values](/wooks/advanced/wooks-adapter) of an event: a missing or wrong one is an error |

One thing it cannot know is whether a key **was set**. `ctx.get(userId)` has the type `string`, but throws if nobody has set a value. For an optional value ask `ctx.has(userId)` first.

## Only declared by you

Data from outside has no type until you give it one. These type arguments are not checked, neither by the compiler nor at run time:

| | Your statement is about |
|---|---|
| `useRouteParams<{ id: string }>()` | the pattern of the route |
| `useBody().parseBody<Order>()` | what the client sent |
| `useWsMessage<Order>()` | what the client sent |
| `useWfState().ctx<State>()`, `.input<Input>()` | the state of a [workflow](/wf/) and what was sent to it |

A client can send anything. Check the data before you use it, by hand or with a validation library such as [Atscript](https://atscript.dev/packages/typescript/validation):

```ts
import { HttpError } from '@wooksjs/event-http'
import { useBody } from '@wooksjs/http-body'

export async function readQuantity() {
  const body = await useBody().parseBody<{ quantity?: unknown } | undefined>()
  const quantity = body?.quantity
  if (typeof quantity !== 'number' || quantity < 1) {
    throw new HttpError(400, 'quantity must be a number, at least 1')
  }
  return quantity // number
}
```

With `unknown` for the fields, the compiler reminds you of every check you forgot.

## Next

- [Write your own composables](/wooks/custom-composables)
- [Event context](/wooks/advanced/wooks-context): the signatures
