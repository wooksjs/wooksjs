# Help

Describe your commands, and the program can print a help text for each of them.

```ts
// cli.ts
import {
  createCliApp,
  useAutoHelp,
  useCliOption,
  useCommandLookupHelp,
  useRouteParams,
} from '@wooksjs/event-cli'

const app = createCliApp({
  cliHelp: { name: 'my-cli' },
  onUnknownCommand: (words, raiseError) => {
    if (useAutoHelp()) return
    useCommandLookupHelp()
    raiseError()
  },
})

app.cli('deploy/:env', {
  description: 'Deploys the app',
  args: { env: 'staging or production' },
  options: [
    { keys: ['region', 'r'], description: 'Region to deploy to', value: '<eu>' },
    { keys: ['help'], description: 'Shows this help' },
  ],
  aliases: ['ship'],
  examples: [{ description: 'Deploy to staging in the US', cmd: 'staging -r us' }],
  handler: () => {
    if (useAutoHelp()) return
    return `Deploying to ${useRouteParams().get('env')} in ${useCliOption('region') ?? 'eu'}`
  },
})

app.run(undefined, { boolean: ['help'], string: ['region', 'r'] })
```

`my-cli deploy --help` prints:

```txt
DESCRIPTION
  Deploys the app

USAGE
  $ my-cli deploy <env>

ARGUMENTS
  <env>                             • staging or production

OPTIONS
  --help                            • Shows this help
  --region=<eu>, -r=…               • Region to deploy to

EXAMPLES
  # Deploy to staging in the US
  $ my-cli deploy staging -r us

ALIASES
  $ my-cli ship
```

| Property | Where it appears |
|---|---|
| `description` | `DESCRIPTION`, and in the list of all commands |
| `args` | next to the arguments. The keys are the names in the pattern |
| `options` | `OPTIONS`, sorted by name. `keys` are the names, `value` is shown after the first one. `value` is only a hint, not a default |
| `examples` | `EXAMPLES`. `cmd` is what comes after the command: `my-cli deploy` is added for you |
| `aliases` | `ALIASES`. They [work as commands](./routing#aliases) too |

## Where `--help` must be answered

Nothing is printed by itself. `useAutoHelp()` looks for `--help`. If it was typed, it prints the help and returns `true`. You call it in two places:

- **At the start of each handler.** Return right after it, or the command runs as well.
- **In `onUnknownCommand`.** `my-cli --help` and `my-cli deploy --help` are not complete commands, so no handler runs. With words that lead to no command, such as `my-cli nope --help`, `useAutoHelp()` throws `Unknown command "nope"`, which ends the program like any other [error](./errors).

`my-cli` without any word is an unknown command too. To show the list of all commands then, begin `onUnknownCommand` with `if (words.length === 0) return useCliHelp().print(true)`.

What the three lines in `onUnknownCommand` do without `--help` is explained in [Unknown commands](./errors#unknown-commands).

With many commands, put the check into a function:

```ts
import { createCliApp, useAutoHelp } from '@wooksjs/event-cli'

function withHelp<T>(handler: () => T) {
  return () => (useAutoHelp() ? undefined : handler())
}

const app = createCliApp()

app.cli('status', {
  description: 'Shows what is deployed',
  handler: withHelp(() => 'staging: 1.1.0'),
})
```

::: warning List `help` in `boolean`
Without `boolean: ['help']` in `run()`, `my-cli --help deploy` takes `deploy` as the value of `--help`, and the program answers `Unknown command`.
:::

## Add `-h`

Name both options wherever you call `useAutoHelp()`, and in `run()`:

```ts
import { createCliApp, useAutoHelp } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('status', () => {
  if (useAutoHelp(['help', 'h'])) return
  return 'staging: 1.1.0'
})

app.run(undefined, { boolean: ['help', 'h'] })
```

`useAutoHelp(['help', 'h'], false)` prints without colors.

## Print the help yourself

`useCliHelp()` gives you the help of the current command, for example to show it with an error:

```ts
import { createCliApp, useCliHelp, useCliOption } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('login', {
  options: [{ keys: ['token'], description: 'Your access token', value: '<token>' }],
  handler: () => {
    if (!useCliOption('token')) {
      useCliHelp().print(true) // true: with colors
      throw new Error('--token is missing')
    }
    return 'Logged in'
  },
})
```

`render(80, false)` returns the text as an array of lines, here 80 characters wide and without colors. All methods are in the [API](./api#useclihelp), and so are the [settings for the look](./api#help-settings), such as a title.

## Next

- [Options](./options)
- [Results and errors](./errors)
