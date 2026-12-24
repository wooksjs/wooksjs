# Results and Errors

What a handler returns is printed. An error is printed too, and the program ends with exit code 1, so scripts and CI servers notice it.

```ts
// cli.ts
import { createCliApp, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('deploy/:env', async () => {
  const env = useRouteParams().get('env')
  if (env === 'mars') throw new Error(`Unknown environment: ${env}`)
  return `Deployed to ${env}`
})

app.run()
```

```bash
my-cli deploy staging   # Deployed to staging
my-cli deploy mars      # ERROR: Unknown environment: mars
echo $?                 # 1
```

## What is printed

| The handler returns | Printed |
|---|---|
| a string | the string |
| an array | one line for each item. Items that are not strings are printed as JSON |
| an object, a number, `true` | JSON |
| `undefined`, `null`, `false`, `0` | nothing |
| an `Error` | the same as if you had thrown it |

Results go to `stdout`, errors to `stderr`. For messages during the work, use `console.log()` or the [logger](/wooks/advanced/logging).

## Errors in your own format

`onError` gets every error that a handler throws or returns. It replaces the default completely: nothing is printed and the program does not end, unless you do it.

```ts
import { createCliApp } from '@wooksjs/event-cli'

class UsageError extends Error {
  exitCode = 2
}

const app = createCliApp({
  onError: (error) => {
    console.error(`my-cli: ${error.message}`)
    process.exitCode = error instanceof UsageError ? error.exitCode : 1
  },
})

app.cli('login', () => {
  throw new UsageError('--token is missing')
})

app.run()
```

`process.exitCode` sets the code and lets the program finish what is still running. The default calls `process.exit(1)`, which ends it at once.

`app.run()` never rejects because of a handler. It resolves with the error, or with `undefined` if all went well. The result of the handler is only printed, `run()` does not return it.

## Unknown commands

Without further settings, a command that does not exist, or that has too few or too many arguments, prints `ERROR: Unknown command: …` and ends with exit code 1. `onUnknownCommand` lets you say more:

```ts
import { createCliApp, useAutoHelp, useCommandLookupHelp } from '@wooksjs/event-cli'

const app = createCliApp({
  onUnknownCommand: (words, raiseError) => {
    if (useAutoHelp()) return
    useCommandLookupHelp()
    raiseError()
  },
})
```

- `words` are the typed words without the options.
- [`useAutoHelp()`](./cli-help) prints the help if `--help` was typed.
- `useCommandLookupHelp()` **throws** an error with a suggestion if it finds one. The error goes to `onError`, and the last line does not run.
- `raiseError()` prints the usual message and ends the program with exit code 1. It does not call `onError`.

If a program has the commands `deploy/:env`, `release list` and `release delete`:

| Typed | Message |
|---|---|
| `my-cli deploy` | `Arguments expected: <env>` |
| `my-cli release` | `Wrong command, did you mean:` with both commands |
| `my-cli depl` | `Wrong command, did you mean:` with `deploy` |
| `my-cli depoly` | `Unknown command: depoly` |

It finds commands that begin with what was typed, up to seven. It does not correct typing mistakes. If the whole input leads nowhere, it drops up to three words from the end and tries again. `useCommandLookupHelp(0)` drops none.

### Handle every other input

`onNotFound` is an ordinary handler for everything that is not a command. Its result is printed, and the exit code is 0. If it is set, `onUnknownCommand` is not called.

```ts
import { createCliApp, useCliOptions } from '@wooksjs/event-cli'

const app = createCliApp({
  onNotFound: () => `You typed ${JSON.stringify(useCliOptions()._)}`,
})
```

## Next

- [Help](./cli-help)
- [Testing](./testing): check output and exit code
