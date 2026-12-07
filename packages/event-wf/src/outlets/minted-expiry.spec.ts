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
 * A minted token keeps the expiry it was minted with for as long as the trigger re-uses its
 * handle: a form asked again after invalid input, or the next step, neither extends the link
 * nor shortens it (the strategy default does not apply); only a step `expires` can shorten it.
 * A new token (renewal, out-of-band delivery, strategy swap) and a flow started through the
 * trigger get their own lifetime on every pause.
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
        return outletEmail('a@b.c', 'confirm')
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
    ['renewStateToken()', { renew: true, password: 'x' }],
    ['out-of-band delivery', { email: true }],
    ['a strategy swap', { swap: 'other', password: 'x' }],
  ] as const)(
    'a new token from %s gets its own lifetime, without the minted bound',
    async (_how, input) => {
      const { app, state, post, stored, emailed } = setup(DAY)
      const minted = await mintWfToken(app, { wfid: 'invite', state, ttl: DAY })
      vi.setSystemTime(NOW + HOUR)
      const res = await post({ wfs: minted.token, input })
      // out of band: emailed, not in the body
      const token: string = res.body?.wfs ?? emailed[0]
      expect(token).toEqual(expect.any(String))
      expect(token).not.toBe(minted.token)
      expect(await stored(token)).toEqual({ expiresAt: NOW + HOUR + DAY, minted: undefined })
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
