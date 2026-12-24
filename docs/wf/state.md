# Store Paused State

While a run waits, its state must be kept somewhere, and the client gets a token for it. In a [trigger](./outlets) the option `state` decides how. There are two ways:

| | `HandleStateStrategy` | `EncapsulatedStateStrategy` |
|---|---|---|
| The state is | in your store | encrypted inside the token |
| The token is | a random id | the state itself, a long text |
| A used token | is dead, or stands at the next step | works again until it expires |
| You can revoke it | yes | no |
| You need | Redis or a database | nothing |

::: danger When in doubt, store the state
Use `HandleStateStrategy` for everything that has an effect: a login, a password, a payment, a permission, an invitation. An encrypted token can be used again and again, and each time the steps after it run again.
:::

## Store the state on the server

```ts
// state.ts
import { HandleStateStrategy } from '@wooksjs/event-wf'
import { redis } from './redis.ts'
import { RedisStateStore } from './redis-store.ts'

export const state = new HandleStateStrategy({
  store: new RedisStateStore(redis),
  defaultTtl: 30 * 60_000, // 30 minutes; without it a state never expires
  hashHandles: true, // see below
})
```

`WfStateStoreMemory` is the store for development. It is lost on a restart, and a second process does not see it. It also keeps the objects themselves, so it does not show you that a `Date` in the context comes back from a real store as a string.

### Write a store

A store is a class with four methods. This one uses the `redis` package:

```ts
// redis-store.ts
import type { WfState, WfStateStore } from '@wooksjs/event-wf'
import type { RedisClientType } from 'redis'

export class RedisStateStore implements WfStateStore {
  private redis: RedisClientType

  constructor(redis: RedisClientType) {
    this.redis = redis
  }

  async set(key: string, state: WfState, expiresAt?: number) {
    const expiry = expiresAt ? { expiration: { type: 'PXAT', value: expiresAt } as const } : {}
    await this.redis.set(`wf:${key}`, JSON.stringify(state), expiry)
  }

  async get(key: string) {
    return this.entry(await this.redis.get(`wf:${key}`))
  }

  async getAndDelete(key: string) {
    return this.entry(await this.redis.getDel(`wf:${key}`)) // one atomic command
  }

  async delete(key: string) {
    await this.redis.del(`wf:${key}`)
  }

  private entry(json: string | null) {
    return json ? { state: JSON.parse(json) as WfState } : null
  }
}
```

The security of the tokens depends on these rules:

- **`getAndDelete()` is one atomic operation**: `GETDEL` in Redis, `DELETE … RETURNING` in SQL, `findOneAndDelete` in MongoDB. With a read and a separate delete, two requests can use the same token, and the step runs twice.
- **Keys are compared exactly**, with upper and lower case and spaces. The default text comparison of MySQL and SQL Server is not exact: use a `VARBINARY(64)` column there.
- **An expired state is never returned**, by `get()` or by `getAndDelete()`.
- **`get()` changes nothing**, and `set()` replaces the state and its expiry.
- **`expiresAt` comes back exactly as it was given**, or is left out as above.
- **The whole state is kept**, with its field `meta`.

Check your store in a test. The function returns what is wrong with it, so you expect an empty list. It waits a second or more in real time:

```ts
import { checkWfStateStoreContract } from '@prostojs/wf/testing'

expect(await checkWfStateStoreContract(() => new RedisStateStore(redis))).toEqual([])
```

It needs `npm install -D @prostojs/wf`. The parallel requests of this check come from one process, so it cannot prove that several servers are safe. That depends on the atomic operation.

### Hash the tokens in the store

By default the key in the store is what the client holds. Whoever can read the store, or a backup of it, can go on with every waiting run. With `hashHandles: true` the store has only a hash of it, and the hash does not work as a token.

- You can turn it on later: runs that are already waiting go on as before. Turn it on for all servers at once, because a server without it cannot find the hashed keys.
- Turning it off again ends all waiting runs.
- The key has 48 characters and is text, so a column of type UUID does not fit.

If the handles come from your own `generateHandle`, or could be guessed, read about the [options of `hashHandles`](./outlets-api#handlestatestrategy) first.

### Revoke a token

A token is `<strategy>.<handle>`. Give the part after the first dot to `consume()`:

```ts
const handle = token.slice(token.indexOf('.') + 1)
await state.consume(handle)
```

The next request with this token answers 410. Other tokens stay valid. This also works for a state that was stored before you turned on `hashHandles`.

### Find the record behind a link

A trigger answers 410 for a wrong link and for one that has expired. To tell them apart, or to read other columns of the record, look into your store. `storeKeysFor()` gives the keys to look for. Do not build them yourself: with `hashHandles` they are not the handle.

```ts
const handle = token.slice(token.indexOf('.') + 1)
const keys = state.storeKeysFor(handle)
const [row] = await db.query('SELECT expires_at FROM wf_states WHERE key = ANY($1)', [keys])
if (!row) throw new HttpError(404, 'This link is wrong or was already used')
if (row.expires_at && row.expires_at < Date.now()) throw new HttpError(410, 'This link has expired')
```

This works only if your store keeps expired records until you clean them up. Redis, a TTL index in MongoDB and `WfStateStoreMemory` drop them, and then an expired link looks like a wrong one. To delete the record, call `consume(handle)`.

## Keep the state in the token

```ts
import { EncapsulatedStateStrategy } from '@wooksjs/event-wf'

const sealed = new EncapsulatedStateStrategy({
  secret: process.env.WF_SECRET!, // 32 bytes: 64 hexadecimal characters
  defaultTtl: 30 * 60_000,
})
```

Make the secret once, with `openssl rand -hex 32`, and give the same one to all servers. A secret that is created at the start of the process makes all open tokens useless at every restart. A secret of another length throws.

The client cannot read or change the state. This is good for a form of several pages that only collects data. Know the limits:

- A copy of the token works until it expires, also after the run has finished. `consume()` does not revoke it.
- The token changes with every answer, and it grows with the context. In a cookie it can reach the limit of the browser, 4096 bytes: use a stored state there.
- Its length shows the size of the state in steps of 256 bytes, which adds up to 340 characters. Even a small difference can cross a step. Keep out of the context what the holder must not learn, for example whether an account exists.
- A counter in the context, such as failed tries, does not protect anything: the client can send the older token again.

## Use several strategies

Give each strategy a name, and choose one for each workflow:

```ts
import { normalizeWfId } from '@wooksjs/event-wf'

handle({
  allow: ['login', 'survey'],
  state: {
    strategies: { stored: state, sealed },
    default: (wfid, flowId) => (normalizeWfId(flowId) === 'survey' ? 'sealed' : 'stored'),
  },
  outlets: [createHttpOutlet()],
})
```

::: warning Decide by `flowId`
The first argument is the id as the client has written it. `login` and `/login` start the same workflow, so a check of that text can be tricked into the weaker strategy. The second argument is the registered id of the workflow that runs. `normalizeWfId()` removes a leading `/`.
:::

A step can change the strategy, for example before a long wait:

```ts
import { swapStrategy } from '@wooksjs/event-wf'

wf.step('ask-manager', {
  handler: (run, input?: { approved?: boolean }) => {
    if (input) {
      run.approved = input.approved === true
      return
    }
    swapStrategy('stored') // from this pause on // [!code focus]
    return outletHttp({ form: 'approve' })
  },
})
```

The run stays with this strategy, because its name is the first part of the token. A name with other characters than letters, digits, `_` and `-` throws at once. A name that the trigger does not know fails at the pause, with a 500.

## Next

- [Token rules](./tokens): when a token changes, ends or can be used again.
- [Restrict a trigger](./access): who may start and resume what.
- [Failed requests](./failures): keep the token, or put everything into one transaction.
- [Outlets API](./outlets-api): all options of the strategies.
