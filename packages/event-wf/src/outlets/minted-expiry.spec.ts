import { randomBytes } from 'node:crypto'

import { StepRetriableError } from '@prostojs/wf'
import {
  EncapsulatedStateStrategy,
  HandleStateStrategy,
  WF_MINTED_EXPIRY_KEY,
  WfStateStoreMemory,
  outletEmail,
  outletHttp,
} from '@prostojs/wf/outlets'
import type { WfStateStrategy } from '@prostojs/wf/outlets'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearGlobalWooks } from 'wooks'

import { useWfState } from '../composables'
import { createWfApp } from '../wf-adapter'
import type { WooksWf } from '../wf-adapter'

import { createOutletHandler } from './create-handler'
import { createEmailOutlet, createHttpOutlet } from './create-outlet'
import { mintWfToken } from './mint'
import { postJson, quietLogger, rawHandle } from './test-utils'
import type { WfOutletTriggerConfig } from './types'
import { renewStateToken, swapStrategy } from './use-wf-strategy'

/*
 * A link — a minted token, or one delivered out of band — keeps the expiry it was issued with for
 * as long as the trigger re-uses its handle: a form asked again after invalid input, or the next
 * step, neither extends the link nor shortens it (the strategy default does not apply); only a
 * step `expires` can shorten it. A new token (renewal, out-of-band delivery, strategy swap) has its
 * own lifetime; a flow started through the trigger gets one on every pause.
 */

const NOW = 1_700_000_000_000
const HOUR = 3_600_000
const DAY = 24 * HOUR

beforeEach(() => {
  clearGlobalWooks()
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

interface Input {
  password?: string
  /** asked again with this step `expires` (ms from now) */
  expiresIn?: number
  renew?: boolean
  swap?: string
  email?: boolean
  /** emailed with this step `expires` (ms from now) */
  emailExpiresIn?: number
  fail?: boolean
  /** the step runs this long (ms) before answering */
  slow?: number
}

/**
 * Flow `invite`: `password` (asked again through `StepRetriableError` while no password is
 * given) → `profile`.
 */
function makeApp(): WooksWf<Record<string, unknown>> {
  const app = createWfApp<Record<string, unknown>>({ logger: quietLogger })
  app.step('password', {
    handler: () => {
      const input = useWfState().input<Input>()
      if (!input) {
        return outletHttp({ step: 'password' })
      }
      if (input.fail) {
        throw new Error('db hiccup')
      }
      if (input.slow) {
        vi.setSystemTime(Date.now() + input.slow)
      }
      if (input.renew) {
        renewStateToken()
      }
      if (input.swap) {
        swapStrategy(input.swap)
      }
      if (input.email) {
        const sent = outletEmail('a@b.c', 'confirm')
        return input.emailExpiresIn ? { ...sent, expires: Date.now() + input.emailExpiresIn } : sent
      }
      if (!input.password) {
        const ask = outletHttp({ step: 'password', error: 'required' }).inputRequired
        const expires = input.expiresIn ? Date.now() + input.expiresIn : undefined
        throw new StepRetriableError(new Error('required'), undefined, ask, expires)
      }
    },
  })
  app.step('profile', {
    handler: () => (useWfState().input() ? undefined : outletHttp({ step: 'profile' })),
  })
  app.flow('invite', ['password', 'profile'])
  return app
}

/**
 * A built-in subclass written against `ttl` only: it keeps persistEntry() (which folds into
 * `ttl` for it) but cannot report its expiry.
 */
class TtlOnlyStrategy extends HandleStateStrategy {
  override persist(...[state, options, overrides]: Parameters<WfStateStrategy['persist']>) {
    return super.persist(state, options?.ttl ? { ttl: options.ttl } : undefined, overrides)
  }
}

/** Two handle strategies (`default`, `other`) with `defaultTtl`, an HTTP and an email outlet. */
function setup(defaultTtl?: number, extra?: Partial<WfOutletTriggerConfig>) {
  const app = makeApp()
  const stores = { default: new WfStateStoreMemory(), other: new WfStateStoreMemory() }
  const strategies = {
    default: new HandleStateStrategy({ store: stores.default, defaultTtl }),
    other: new HandleStateStrategy({ store: stores.other, defaultTtl }),
  }
  const state = { strategies, default: 'default' }
  const emailed: string[] = []
  const cfg: WfOutletTriggerConfig = {
    state,
    outlets: [
      createHttpOutlet(),
      createEmailOutlet(async ({ token }) => {
        emailed.push(token)
      }),
    ],
    ...extra,
  }
  const post = (body: unknown) => postJson(() => createOutletHandler(app)(cfg), body)
  /** The expiry stored behind a token, and the minted expiry its state carries. */
  const stored = async (token: string) => {
    const name = token.slice(0, token.indexOf('.')) as keyof typeof strategies
    const raw = rawHandle(token)
    const meta = (await strategies[name].retrieve(raw))?.meta
    return {
      expiresAt: (await stores[name].get(raw))?.expiresAt,
      minted: meta?.[WF_MINTED_EXPIRY_KEY],
    }
  }
  return { app, state, post, stored, emailed }
}

describe('a minted token keeps the expiry it was minted with', () => {
  it('across re-pauses under the same handle (form asked again, next step), then expires', async () => {
    const { app, state, post, stored } = setup(DAY)
    const minted = await mintWfToken(app, { wfid: 'invite', state, ttl: DAY })
    expect(minted.expiresAt).toBe(NOW + DAY)
    expect(await stored(minted.token!)).toEqual({ expiresAt: NOW + DAY, minted: NOW + DAY })

    vi.setSystemTime(NOW + HOUR)
    const retry = await post({ wfs: minted.token, input: {} })
    expect(retry.body).toMatchObject({ step: 'password', wfs: minted.token })
    // not NOW + HOUR + DAY: the failed attempt does not extend the link
    expect(await stored(minted.token!)).toEqual({ expiresAt: NOW + DAY, minted: NOW + DAY })

    vi.setSystemTime(NOW + 2 * HOUR)
    const next = await post({ wfs: minted.token, input: { password: 'x' } })
    expect(next.body).toMatchObject({ step: 'profile', wfs: minted.token })
    expect(await stored(minted.token!)).toEqual({ expiresAt: NOW + DAY, minted: NOW + DAY })

    vi.setSystemTime(NOW + DAY + 1)
    const late = await post({ wfs: minted.token, input: {} })
    expect(late.error?.body).toMatchObject({ statusCode: 410, code: 'WF_EXPIRED' })
  })

  it.each([
    // [label, defaultTtl, step expiresIn, expected expiry]
    ['a shorter step `expires` wins', DAY, 10 * 60_000, NOW + 2 * HOUR + 10 * 60_000],
    ['a shorter strategy default does not apply: the minted one', HOUR, undefined, NOW + 7 * DAY],
    ['no expiry of its own: the minted one', undefined, undefined, NOW + 7 * DAY],
    ['a longer default: the minted one', 30 * DAY, undefined, NOW + 7 * DAY],
    ['a longer step `expires`: the minted one', DAY, 30 * DAY, NOW + 7 * DAY],
  ] as const)(
    'a re-pause keeps the minted expiry, which only a shorter step `expires` beats: %s',
    async (_label, defaultTtl, expiresIn, expected) => {
      const { app, state, post, stored } = setup(defaultTtl)
      const minted = await mintWfToken(app, { wfid: 'invite', state, ttl: 7 * DAY })
      vi.setSystemTime(NOW + 2 * HOUR)
      await post({ wfs: minted.token, input: { expiresIn } })
      expect(await stored(minted.token!)).toEqual({ expiresAt: expected, minted: NOW + 7 * DAY })
    },
  )

  it.each([
    ['renewStateToken()', { renew: true, password: 'x' }, undefined],
    ['out-of-band delivery', { email: true }, NOW + HOUR + DAY],
    ['a strategy swap', { swap: 'other', password: 'x' }, undefined],
  ] as const)(
    'a new token from %s gets its own lifetime, without the minted bound',
    async (_how, input, bound) => {
      const { app, state, post, stored, emailed } = setup(DAY)
      const minted = await mintWfToken(app, { wfid: 'invite', state, ttl: DAY })
      vi.setSystemTime(NOW + HOUR)
      const res = await post({ wfs: minted.token, input })
      // out of band: emailed, not in the body
      const token: string = res.body?.wfs ?? emailed[0]
      expect(token).toEqual(expect.any(String))
      expect(token).not.toBe(minted.token)
      expect(await stored(token)).toEqual({ expiresAt: NOW + HOUR + DAY, minted: bound })
    },
  )

  it('a flow started through the trigger still gets a fresh lifetime on every pause', async () => {
    const { post, stored } = setup(DAY)
    const started = await post({ wfid: 'invite' })
    const token: string = started.body.wfs
    expect(await stored(token)).toEqual({ expiresAt: NOW + DAY, minted: undefined })

    vi.setSystemTime(NOW + HOUR)
    const retry = await post({ wfs: token, input: {} })
    expect(retry.body.wfs).toBe(token)
    expect(await stored(token)).toEqual({ expiresAt: NOW + HOUR + DAY, minted: undefined })
  })

  it('restoreOnError restores it with its consumed expiry and bound; the retry keeps both', async () => {
    const { app, state, post, stored } = setup(DAY, { restoreOnError: true })
    const minted = await mintWfToken(app, { wfid: 'invite', state, ttl: DAY })

    vi.setSystemTime(NOW + HOUR)
    const failed = await post({ wfs: minted.token, input: { fail: true } })
    expect(failed.error?.message).toBe('db hiccup')
    expect(await stored(minted.token!)).toEqual({ expiresAt: NOW + DAY, minted: NOW + DAY })

    vi.setSystemTime(NOW + 2 * HOUR)
    const retry = await post({ wfs: minted.token, input: {} })
    expect(retry.body.wfs).toBe(minted.token)
    expect(await stored(minted.token!)).toEqual({ expiresAt: NOW + DAY, minted: NOW + DAY })
  })

  it('EncapsulatedStateStrategy: the token re-issued for the same run keeps the bound', async () => {
    const strategy = new EncapsulatedStateStrategy({ secret: randomBytes(32), defaultTtl: DAY })
    const app = makeApp()
    const minted = await mintWfToken(app, { wfid: 'invite', state: strategy, ttl: DAY })

    vi.setSystemTime(NOW + HOUR)
    const retry = await postJson(
      () => createOutletHandler(app)({ state: strategy, outlets: [createHttpOutlet()] }),
      { wfs: minted.token, input: {} },
    )
    expect(retry.body.wfs).not.toBe(minted.token)
    const entry = await strategy.consumeEntry(rawHandle(retry.body.wfs))
    expect(entry?.expiresAt).toBe(NOW + DAY)
    expect(entry?.state.meta?.[WF_MINTED_EXPIRY_KEY]).toBe(NOW + DAY)
  })

  it('a persist() that reads only `ttl` gets the time left as a ttl', async () => {
    const store = new WfStateStoreMemory()
    const strategy = new TtlOnlyStrategy({ store, defaultTtl: DAY })
    const app = makeApp()
    const minted = await mintWfToken(app, { wfid: 'invite', state: strategy, ttl: DAY })

    vi.setSystemTime(NOW + HOUR)
    await postJson(
      () => createOutletHandler(app)({ state: strategy, outlets: [createHttpOutlet()] }),
      { wfs: minted.token, input: {} },
    )
    const raw = rawHandle(minted.token)
    expect((await strategy.retrieve(raw))?.meta?.[WF_MINTED_EXPIRY_KEY]).toBe(NOW + DAY)
    expect((await store.get(raw))?.expiresAt).toBe(NOW + DAY) // not NOW + HOUR + DAY
  })
})

describe('a token delivered out of band keeps the expiry it was sent with', () => {
  const MIN = 60_000

  /** Start, then email the link at NOW + HOUR; returns the emailed token. */
  async function sendLink(kit: ReturnType<typeof setup>, input: Input = {}): Promise<string> {
    const started = await kit.post({ wfid: 'invite' })
    vi.setSystemTime(NOW + HOUR)
    await kit.post({ wfs: started.body.wfs, input: { email: true, ...input } })
    return kit.emailed.at(-1)!
  }

  it.each([
    // [label, defaultTtl, step expiresIn of the email, lifetime the link was sent with]
    ['a short link does not grow to the default', DAY, 15 * MIN, 15 * MIN],
    ['a long link does not shrink to the default', DAY, 7 * DAY, 7 * DAY],
    ['a link with no default to fall back to', undefined, 7 * DAY, 7 * DAY],
    ['a link sent with the default does not slide', DAY, undefined, DAY],
  ] as const)('%s', async (_label, defaultTtl, emailExpiresIn, life) => {
    const kit = setup(defaultTtl)
    const link = await sendLink(kit, { emailExpiresIn })
    const sent = { expiresAt: NOW + HOUR + life, minted: NOW + HOUR + life }
    expect(await kit.stored(link)).toEqual(sent)

    vi.setSystemTime(NOW + HOUR + 5 * MIN)
    // the form opens, is asked again, and the flow moves on: always the lifetime it was sent with
    for (const input of [{}, {}, { password: 'x' }]) {
      const page = await kit.post({ wfs: link, input })
      expect(page.body.wfs).toBe(link)
      expect(await kit.stored(link)).toEqual(sent)
    }

    vi.setSystemTime(NOW + HOUR + life + 1)
    expect((await kit.post({ wfs: link })).error?.body?.code).toBe('WF_EXPIRED')
  })

  it('a link that never expires stays so', async () => {
    const kit = setup(undefined)
    const link = await sendLink(kit)
    expect(await kit.stored(link)).toEqual({ expiresAt: undefined, minted: undefined })
    await kit.post({ wfs: link, input: {} })
    expect(await kit.stored(link)).toEqual({ expiresAt: undefined, minted: undefined })
  })

  it('a later step `expires` can shorten a pause, never extend the link', async () => {
    const kit = setup(DAY)
    const link = await sendLink(kit, { emailExpiresIn: 30 * MIN })
    const minted = NOW + HOUR + 30 * MIN
    await kit.post({ wfs: link, input: { expiresIn: 10 * MIN } })
    expect(await kit.stored(link)).toEqual({ expiresAt: NOW + HOUR + 10 * MIN, minted })
    await kit.post({ wfs: link, input: { expiresIn: 7 * DAY } })
    expect(await kit.stored(link)).toEqual({ expiresAt: minted, minted })
  })

  it('a resend is a new link with the lifetime of its own email; the old link is dead', async () => {
    const kit = setup(DAY)
    const first = await sendLink(kit, { emailExpiresIn: 15 * MIN })
    vi.setSystemTime(NOW + HOUR + 10 * MIN)
    await kit.post({ wfs: first, input: { email: true, emailExpiresIn: 15 * MIN } })
    const second = kit.emailed.at(-1)!
    expect(second).not.toBe(first)
    const at = NOW + HOUR + 25 * MIN
    expect(await kit.stored(second)).toEqual({ expiresAt: at, minted: at })
    await kit.post({ wfs: second, input: {} })
    expect(await kit.stored(second)).toEqual({ expiresAt: at, minted: at })
    expect((await kit.post({ wfs: first })).error?.body?.code).toBe('WF_EXPIRED')
  })

  it('a renewed token leaves the bound behind', async () => {
    const kit = setup(DAY)
    const link = await sendLink(kit, { emailExpiresIn: 15 * MIN })
    const page = await kit.post({ wfs: link, input: { renew: true, password: 'x' } })
    expect(page.body.wfs).not.toBe(link)
    expect(await kit.stored(page.body.wfs)).toEqual({
      expiresAt: NOW + HOUR + DAY,
      minted: undefined,
    })
  })

  it('a strategy that cannot report its default keeps at least a step `expires`', async () => {
    const store = new WfStateStoreMemory()
    const strategy = new TtlOnlyStrategy({ store, defaultTtl: DAY })
    const emailed: string[] = []
    const app = makeApp()
    const post = (body: unknown) =>
      postJson(
        () =>
          createOutletHandler(app)({
            state: strategy,
            outlets: [
              createHttpOutlet(),
              createEmailOutlet(async ({ token }) => {
                emailed.push(token)
              }),
            ],
          }),
        body,
      )
    const started = await post({ wfid: 'invite' })
    await post({ wfs: started.body.wfs, input: { email: true, emailExpiresIn: 15 * MIN } })
    await post({ wfs: emailed[0], input: {} })
    expect((await store.get(rawHandle(emailed[0])))?.expiresAt).toBe(NOW + 15 * MIN)
  })
})

describe('a minted bound that passed while the step ran persists as already expired', () => {
  /** Mint (bound NOW + DAY), resume at NOW + HOUR into a step that runs a DAY, then asks again. */
  async function slowRetry(strategy: WfStateStrategy) {
    const app = makeApp()
    const minted = await mintWfToken(app, { wfid: 'invite', state: strategy, ttl: DAY })
    const post = (body: unknown) =>
      postJson(
        () => createOutletHandler(app)({ state: strategy, outlets: [createHttpOutlet()] }),
        body,
      )
    vi.setSystemTime(NOW + HOUR)
    const retry = await post({ wfs: minted.token, input: { slow: DAY } })
    expect(retry.body.wfs).toBe(minted.token)
    return { raw: rawHandle(minted.token), resume: () => post({ wfs: minted.token, input: {} }) }
  }

  it('a built-in strategy stores the passed bound as its `expiresAt`', async () => {
    const store = new WfStateStoreMemory()
    const { raw, resume } = await slowRetry(new HandleStateStrategy({ store, defaultTtl: DAY }))
    // saved at NOW + HOUR + DAY with expiresAt NOW + DAY: gone at once, not kept forever
    expect(await store.get(raw)).toBeNull()
    expect((await resume()).error?.body).toMatchObject({ statusCode: 410, code: 'WF_EXPIRED' })
  })

  it('a persist() that reads only `ttl` gets 1 ms, never a ttl ≤ 0 ("never expires")', async () => {
    const store = new WfStateStoreMemory()
    const { raw, resume } = await slowRetry(new TtlOnlyStrategy({ store, defaultTtl: DAY }))
    expect((await store.get(raw))?.expiresAt).toBe(NOW + HOUR + DAY + 1)
    vi.setSystemTime(NOW + HOUR + DAY + 2)
    expect((await resume()).error?.body).toMatchObject({ statusCode: 410, code: 'WF_EXPIRED' })
  })
})
