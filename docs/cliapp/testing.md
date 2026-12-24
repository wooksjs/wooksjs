# Testing

Run a command inside the test and look at what it printed, or start the whole program and look at its exit code. The examples use [Vitest](https://vitest.dev).

```bash
npm install -D vitest
npm install wooks
```

## Run a command in the test

Create the app in a function, so that each test gets its own. Leave `app.run()` to a second file, or the import would already run a command.

```ts
// app.ts
import { createCliApp, useCliOption, useRouteParams } from '@wooksjs/event-cli'
import type { TWooksCliOptions } from '@wooksjs/event-cli'
import { Wooks } from 'wooks'

export const flags = { boolean: ['dry-run', 'd'] }

export function createApp(options?: TWooksCliOptions) {
  const app = createCliApp(options, new Wooks())
  app.cli('deploy/:env', {
    options: [{ keys: ['dry-run', 'd'], description: 'Only show what would happen' }],
    handler: () => {
      const env = useRouteParams().get('env')
      if (env === 'mars') throw new Error(`Unknown environment: ${env}`)
      return `${useCliOption('dry-run') ? 'Would deploy' : 'Deploying'} to ${env}`
    },
  })
  return app
}
```

```ts
// cli.ts
import { createApp, flags } from './app.ts'

createApp().run(undefined, flags)
```

```ts
// app.spec.ts
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, flags } from './app.ts'

const log = vi.spyOn(console, 'log').mockImplementation(() => {})
afterEach(() => log.mockClear())

const run = (...words: string[]) => createApp({ onError: () => {} }).run(words, flags)

it('knows the short name of --dry-run', async () => {
  await run('deploy', '-d', 'staging')
  expect(log).toHaveBeenCalledWith('Would deploy to staging')
})

it('refuses an unknown environment', async () => {
  const error = await run('deploy', 'mars')
  expect(error).toMatchObject({ message: 'Unknown environment: mars' })
  expect(log).not.toHaveBeenCalled()
})
```

- `run()` takes the typed words as an array.
- `run()` resolves with the error of the handler, not with its result. The result goes to `console.log()`.
- Set `onError`. The default ends the process, and with it the test run. An unknown command does the same: set `onUnknownCommand`, or test it as below.
- `new Wooks()` keeps the commands of one test away from the next. See [Several apps in one process](/wooks/shared-router#start-fresh-in-tests).

## Start the whole program

This also tests exit codes and unknown commands:

```ts
// cli.spec.ts
import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

const cli = (...words: string[]) =>
  spawnSync(process.execPath, ['cli.ts', ...words], { encoding: 'utf8' })

it('deploys', () => {
  const { stdout, status } = cli('deploy', 'staging')
  expect(stdout).toBe('Deploying to staging\n')
  expect(status).toBe(0)
})

it('fails for an unknown command', () => {
  const { stderr, status } = cli('depoly')
  expect(stderr).toMatch('Unknown command: depoly')
  expect(status).toBe(1)
})
```

Errors contain color codes, so compare only a part of the text.

## Test a composable

`createCliContext()` runs a function as if a command had been typed:

```ts
// region.spec.ts
import { CliHelpRenderer } from '@prostojs/cli-help'
import { createCliContext, useCliOption } from '@wooksjs/event-cli'
import { expect, it } from 'vitest'

const useRegion = () => useCliOption('region') ?? 'eu'

function withCommand<T>(argv: string[], fn: () => T) {
  const values = { argv, pathParams: [], command: '', opts: undefined, cliHelp: new CliHelpRenderer() }
  return createCliContext({ logger: console }, values as never, fn)
}

it('takes the region from the option', () => {
  expect(withCommand(['--region=us'], useRegion)).toBe('us')
  expect(withCommand([], useRegion)).toBe('eu')
})
```

It needs `npm install -D @prostojs/cli-help`. The names from the `options` of a command are not known here: `-r` is only `r`.

## Next

- [Results and errors](./errors)
- [CLI API](./api)
