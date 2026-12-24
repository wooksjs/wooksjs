# Options

An option is a word with one or two dashes, such as `--region=eu` or `-d`. Its place does not matter. `useCliOption()` reads it:

```ts
import { createCliApp, useCliOption, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('deploy/:env', {
  options: [
    { keys: ['region', 'r'], description: 'Region to deploy to', value: '<eu>' },
    { keys: ['dry-run', 'd'], description: 'Only show what would happen' },
  ],
  handler: () => {
    const env = useRouteParams().get('env')
    const region = useCliOption('region') ?? 'eu'
    return `${useCliOption('dry-run') ? 'Would deploy' : 'Deploying'} to ${env} in ${region}`
  },
})

app.run(undefined, {
  boolean: ['dry-run', 'd'], // take no value
  string: ['region', 'r'], // always text
})
```

```bash
my-cli deploy staging --region us   # Deploying to staging in us
my-cli deploy -d staging -r=us      # Would deploy to staging in us
```

There are two lists, and they do different things:

- **`options` of the command** gives an option its names. `useCliOption('region')` finds `-r` only if both are listed here. The list is also printed by [`--help`](./cli-help). An option that is not listed can be read by the name that was typed.
- **The second argument of `run()`** tells how the words are read. It counts for all commands. List the short names here too.

::: warning Name every flag in `boolean`
A flag is an option without a value. If it is not in `boolean`, it takes the next word: in `deploy -d staging`, the word `staging` becomes the value of `-d`, and the command has no argument.
:::

## What you get

| Typed | `useCliOption()` gives |
|---|---|
| `--region=us`, `--region us`, `-r=us`, `-r us` | `'us'` |
| `--dry-run` | `true` |
| `--no-dry-run` | `false` |
| `-abc` | `true` for each of `a`, `b` and `c` |
| `--id=007` | the number `7`. If `id` is in `string`: `'007'` |
| `--tag a --tag b` | an array: `['a', 'b']` |
| `--region` without a value | `true`. If `region` is in `string`: `''` |
| nothing | `undefined`. If the option is in `boolean`: `false` |

Everything that looks like a number becomes one, unless it is in `string`. So put ids, versions and names into `string`, and convert a number yourself:

```ts
import { useCliOption } from '@wooksjs/event-cli'

export function readPort() {
  const port = Number(useCliOption('port') ?? 3000)
  if (!(port > 0)) throw new Error('--port needs a number')
  return port
}
```

Nothing checks the values for you.

::: tip Set defaults in the handler
Write `useCliOption('region') ?? 'eu'`. With `default: { region: 'eu' }` in `run()`, an option that is typed as `-r us` would lose against the default of `--region`.
:::

## All options at once

`useCliOptions()` returns everything that was typed. The words without a dash are in `_`. For `my-cli deploy staging -r us` it is:

```json
{ "_": ["deploy", "staging"], "dry-run": false, "d": false, "r": "us" }
```

The names are as typed: here `r` is set and `region` is not. Everything after `--` belongs to `_`.

## Refuse unknown options

An option that nobody reads is ignored. That can hurt: `--dry-rn` with a typing mistake deploys for real. With `unknown` you can refuse every option that is not in one of the two lists of `run()`:

```ts
import { createCliApp } from '@wooksjs/event-cli'

const app = createCliApp()

app.run(undefined, {
  boolean: ['dry-run', 'd', 'help'],
  string: ['region', 'r'],
  unknown: (word: string) => {
    if (!word.startsWith('-')) return true // a command or an argument
    console.error(`Unknown option: ${word}`)
    process.exit(1)
  },
})
```

`run()` passes this object to [minimist](https://www.npmjs.com/package/minimist), which has a few more settings.

## Next

- [Help](./cli-help)
- [Testing](./testing)
