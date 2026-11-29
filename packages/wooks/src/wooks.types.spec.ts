import type { ProstoRouter } from '@prostojs/router'
import type { TWooksCliOptions } from '@wooksjs/event-cli'
import type { TWooksHttpOptions } from '@wooksjs/event-http'
import type { TWooksWfOptions } from '@wooksjs/event-wf'
import { describe, expectTypeOf, it } from 'vitest'

import { getGlobalWooks } from './index'
import type { TProstoRouterOptions, TWooksOptions, WooksAdapterBase } from './index'

type TRouterOpts = TWooksOptions['router']

/*
 * Type contract (checked by `tsc`, see vitest.config.js): `router` takes what `new ProstoRouter()`
 * takes, and every place that accepts router options uses that one type.
 */
describe('router options typing', () => {
  it('takes what the router takes: the five documented options', () => {
    expectTypeOf<TRouterOpts>().toEqualTypeOf<ConstructorParameters<typeof ProstoRouter>[0]>()
    // Fails when the router adds or drops an option: update the Router options tables too.
    expectTypeOf<keyof TProstoRouterOptions>().toEqualTypeOf<
      'ignoreTrailingSlash' | 'ignoreCase' | 'cacheLimit' | 'disableDuplicatePath' | 'silent'
    >()
  })

  it('getGlobalWooks, adapters and adapter options share the type', () => {
    expectTypeOf(getGlobalWooks).parameter(1).toEqualTypeOf<TRouterOpts>()
    expectTypeOf<ConstructorParameters<typeof WooksAdapterBase>[2]>().toEqualTypeOf<TRouterOpts>()
    expectTypeOf<TWooksHttpOptions['router']>().toEqualTypeOf<TRouterOpts>()
    expectTypeOf<TWooksCliOptions['router']>().toEqualTypeOf<TRouterOpts>()
    expectTypeOf<TWooksWfOptions['router']>().toEqualTypeOf<TRouterOpts>()
  })
})
