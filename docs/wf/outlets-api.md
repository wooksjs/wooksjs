# Outlets API

Everything that `@wooksjs/event-wf` exports for [forms](./outlets), [email links](./email-links) and [stored state](./state). The rest is in the [API](./api).

## The trigger

### `createOutletHandler(wf)`

Returns the function `handle(config)`. Call it in an HTTP handler and return its result. It reads the token or the workflow id from the request, resumes or starts the run, stores the state if the run waits, and returns the answer. A request that has a token resumes, also if it has a workflow id too ([exception: cookies](./tokens#which-request-continues-the-run)).

| Option of `config` | Default | Meaning |
|---|---|---|
| `state` | required | a strategy, or `{ strategies, default }` with several [named ones](./state#use-several-strategies). `default` is a name or `(wfid, flowId) => name`. A name may have letters, digits, `_` and `-` |
| `outlets` | required | the outlets that the steps use |
| `allow` | all | workflows this route may start and resume. `[]`: none. See [the lists](./access#the-lists) |
| `resumeOnly` | | workflows it may only resume |
| `startOnly` | | workflows it may only start |
| `block` | | workflows it refuses |
| `token.read` | `['body', 'query', 'cookie']` | where the token is looked for, in this order |
| `token.write` | `'body'` | `'cookie'`: send it as a [cookie](./tokens#the-token-in-a-cookie) |
| `token.name` | `'wfs'` | the name of the field, query parameter or cookie |
| `token.secure` | by the request | the `Secure` attribute of the cookie. Default: set over HTTPS |
| `wfidName` | `'wfid'` | the name of the field or query parameter with the workflow id |
| `initialContext` | `{}` | `(body, wfid, flowId) => context`: the [first context](./outlets#fill-the-context-at-the-start). Decide by `flowId`, not by `wfid` |
| `onFinished` | | `({ context, schemaId }) => body`: the [last answer](./outlets#finish). Replaces `useWfFinished()` |
| `beforeResume` | | `(state, { strategy }) => void`: throw to [refuse a run](./access#refuse-a-single-run) |
| `beforePersist` | | `(state, pause) => void`: throw to [stop before a state is stored](./failures#check-a-state-before-it-is-stored) |
| `renderEnvelope` | | `(body, info) => body`: [change the answers](./outlets#translate-the-answers). If it returns something else than an object, the answer has no token |
| `restoreOnError` | `false` | `true` or `(error) => boolean`: [keep the token](./failures#keep-the-token) if a request fails |
| `maxRestores` | `3` | how often one token can be kept in this way |
| `around` | | `(run) => Promise`: wrap the request, for example in a [transaction](./failures#one-transaction) |

The function in `restoreOnError` and the one in `state.default` must not be `async`. The other callbacks may be. With a [list](./access#the-lists) set, `flowId` is certainly the workflow that runs. Without one, it is what `onNotFound` answered a moment before.

Types: `WfOutletTriggerConfig`, `WfOutletTokenConfig` for `token`, `WfEnvelopeInfo` for `info`, `WfPauseRequest` for `pause`.

### `handleWfOutletRequest(config, deps)`

The function behind `createOutletHandler()`. `deps` is the workflow app, or an object of your own with `start`, `resume` and [`resolveSchemaId`](./access#a-trigger-with-functions-of-your-own). Types: `WfOutletTriggerDeps`, `WfStartRunner`.

### `mintWfToken(wf, options)`

Starts a workflow on the server and resolves to a token for its first pause, to [send as a link](./email-links#send-a-link-from-the-server). No outlet is called and no list is checked.

| Option | Default | Meaning |
|---|---|---|
| `wfid` | required | the workflow to start |
| `state` | required | the same as in the trigger that takes the link |
| `context` | `{}` | the first context |
| `input` | | the input for the first step |
| `ttl` | the `expires` of the step, else `defaultTtl` | how long the token lives, in milliseconds. `0`: for ever. If the step sets an earlier end, that one counts. A negative number is a `TypeError` |
| `meta` | | data of your own, kept in `state.meta` for the whole run. The keys `outlet`, `restores` and those that begin with `__wf` are dropped |
| `eventContext` | | the event the run belongs to, usually `current()` |

| Field of the result | Meaning |
|---|---|
| `token` | the token, or `undefined` if the run did not stop at a question |
| `expiresAt` | when it ends, in milliseconds. `0`: never. `undefined`: not known, or no token |
| `inputRequired` | what the step asked for |
| `output` | the whole result of the run |

Types: `WfMintTokenOptions`, `WfMintTokenResult`.

### `WF_TRIGGER_ERRORS`

The status and the English message of [each error code](./access#the-errors-of-a-trigger): `{ WF_EXPIRED: { status: 410, message: '…' }, … }`. Types: `WfTriggerErrorCode`, `WfTriggerErrorBody`.

### `normalizeWfId(id)`

Removes the leading slashes of a workflow id, to compare two of them.

## In a step

### `outletHttp(form, context?)`

Return it to ask the client. `form` must be an object, or the answer has no token and nobody can go on with the run. The fields of `context` are added to the answer.

### `outletEmail(target, template, context?)`

Return it to send an email. The three values arrive in your [send function](#createemailoutlet-send).

### `outlet(name, data?)`

Return it to use an outlet of your own. `data` is `{ payload?, target?, template?, context? }`.

To give one of these questions an [end of its own](./tokens#expiry), add `expires`, a time in milliseconds: `return { ...outletHttp(form), expires }`.

### `useWfFinished()`

`set({ type, value, status?, cookies? })` sets the [last answer](./outlets#finish), `get()` returns it. Type: `WfFinishedResponse`.

### `renewStateToken()`

The next pause gets a [new token](./tokens#give-out-a-new-token), and the old one stops working.

### `swapStrategy(name)`

From the next pause on, the state is kept with the [strategy of this name](./state#use-several-strategies).

### `useWfStrategy()`

`current()` returns the name of the strategy. `swap(name)` and `renewToken()` do the same as the two functions above. All of them throw outside a run, and act on the innermost one if a step has started another run. `current()` also throws in a run that was started without a strategy.

### `useWfOutlet()`

`getOutlets()` returns a `Map` with the outlets of the trigger, `getOutlet(name)` one of them or `null`. Rarely needed.

## Outlets

### `createHttpOutlet(options?)`

Answers the request with the form. Its name is `http`.

`options.transform` is `(payload, context) => body` and changes the body. The default is `{ ...payload, ...context }`: if you replace it, keep `context`, which has the error text of a form.

```ts
createHttpOutlet({
  transform: (payload, context) => ({ ...(payload as object), ...context, version: 2 }),
})
```

### `createEmailOutlet(send)`

Calls `send({ target, template, context, token })` and waits for it. Its name is `email`, and the answer to the client is `{ "sent": true, "outlet": "email" }`.

### `WfOutlet`

```ts
interface WfOutlet {
  readonly name: string
  readonly tokenDelivery?: 'caller' | 'out-of-band' // default: 'caller'
  deliver(request: WfOutletRequest, token: string): Promise<WfOutletResult | void>
}
```

- `request` is `{ outlet, payload?, target?, template?, context? }`.
- With [`'out-of-band'`](./email-links#another-channel) the client does not get the token. Set it for every channel that delivers the token itself.
- `deliver()` returns the answer to the client (`WfOutletResult`):

| Field | Meaning |
|---|---|
| `response` | the body. The token is added only to an object. Without a `response` the body is `{ "waiting": true }`, and it has **no** token |
| `status` | the HTTP status |
| `headers` | `{ name: value }` |
| `cookies` | `{ name: { value, options } }` |

## State strategies

### `HandleStateStrategy`

Keeps the state [in your store](./state#store-the-state-on-the-server).

| Option | Default | Meaning |
|---|---|---|
| `store` | required | a `WfStateStore` |
| `defaultTtl` | never expires | how long a state lives, in milliseconds |
| `hashHandles` | `false` | `true` or an object: store a [hash of the handle](./state#hash-the-tokens-in-the-store) instead of the handle |
| `generateHandle` | a random UUID, or 22 random characters with `hashHandles` | makes a handle. It must be impossible to guess |

`hashHandles` as an object (`WfHandleHashOptions`):

| Option | Default | Meaning |
|---|---|---|
| `secret` | | use a keyed hash (HMAC). Needed if your own handles could be guessed. A new secret ends all waiting runs. An empty or `undefined` secret throws, so that a missing environment variable is noticed |
| `rawFallback` | `true` | accept states that were stored before hashing was turned on. `false`: do not |
| `legacyHandle` | | `(handle) => boolean`: tells which handles your own generator made at that time |

With your own `generateHandle`, states from before hashing are accepted only if `legacyHandle` is there. `rawFallback: true` without it throws. Handles that contain `wfh` or `wfk` are never accepted in this way.

`storeKeysFor(handle)` returns the keys under which the state may be stored, to [find the record behind a link](./state#find-the-record-behind-a-link).

### `EncapsulatedStateStrategy`

Keeps the state [encrypted in the token](./state#keep-the-state-in-the-token), with AES-256-GCM.

| Option | Default | Meaning |
|---|---|---|
| `secret` | required | 32 bytes, as a `Buffer` or as 64 hexadecimal characters. Anything else throws |
| `defaultTtl` | never expires | how long a token works, in milliseconds |

### `WfStateStrategy`

Both classes have these methods. A strategy of your own needs the first three.

| Method | Meaning |
|---|---|
| `persist(state, options?, { handle }?)` | store the state, return the handle. `options` (`WfPersistOptions`): `ttl` or `expiresAt` (a time in milliseconds); of the two, the earlier counts. `0`: never. A negative `ttl` also means never, a negative `expiresAt` is a `TypeError`. `handle`: the one to use again, if possible |
| `retrieve(handle)` | read the state, or `null`. It must not change anything: the trigger calls it before `consume()` |
| `consume(handle)` | read the state and make the handle useless, in one atomic operation. Also the way to [revoke](./state#revoke-a-token) |
| `expiresAtFor?(options?, now?)` | [when a state stored now would end](./tokens#show-the-end-to-a-person). `0`: never. `undefined`: not known |
| `consumeEntry?(handle)` | as `consume()`, but returns `{ state, expiresAt }` |
| `persistEntry?(state, options?, { handle }?)` | as `persist()`, but returns `{ token, expiresAt }` |

[`restoreOnError`](./failures#keep-the-token) needs the last two. In them, `expiresAt` is `0` for never and `undefined` if it is not known. Types: `WfConsumedEntry`, `WfPersistedEntry`.

Both classes have `defaultTtl` as a property. In a subclass that replaces `persist()` or `consume()`, the end is not known.

`resolveExpiresAt(options, defaultTtl, now?)` applies the rules of `persist()` in your own strategy. It returns `undefined` for never.

### `WfStateStore`

| Method | Meaning |
|---|---|
| `set(key, state, expiresAt?)` | store or replace |
| `get(key)` | `{ state, expiresAt? }` or `null` |
| `getAndDelete(key)` | the same, and delete, in one atomic operation |
| `delete(key)` | delete |
| `cleanup?()` | delete what has expired, return how many. Wooks never calls it: do it yourself, from a timer |

The [rules of a store](./state#write-a-store) matter for security. `WfStateStoreMemory` is the one for development. Types: `WfState` for a state, `WfStateStoreEntry` for what `get()` returns.

### `hashWfHandle(handle, secret?)`

The key under which `hashHandles` stores a handle, for code that has the store but not the strategy: `wfh1_…`, or `wfk1_…` with a `secret`. States from before hashing was turned on are stored under the handle itself, so `storeKeysFor()` is the better choice where you have the strategy.

## Store the state without a trigger

If you call [`start()` and `resume()`](./input-and-resume) yourself, for example in a job, and use the same strategies, name the strategy at the start and look at the result:

```ts
const strategies = { sealed, stored }
const output = await wf.start('approval', { orderId }, { strategy: { name: 'sealed' } })

if (!output.finished && output.inputRequired) {
  const { stateStrategy } = output.inputRequired // changed by swapStrategy()
  const strategy = strategies[stateStrategy as keyof typeof strategies]
  const handle = await strategy.persist(output.state)
}
```

- To resume, take the state with `consume(handle)` and call `wf.resume(state, { input, strategy: { name } })`.
- Always store a new pause under a new handle, or use the old one again only if `output.inputRequired.renewStateToken` is not `true` and the token goes to the same person as before.
- A pause that sets its own end has it in `output.expires`. Pass it on: `persist(state, { expiresAt })`.
