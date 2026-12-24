# @wooksjs/event-cli -- CLI adapter reference

## Contents

- [App Setup](#app-setup) — `createCliApp`, `TWooksCliOptions`
- [Command Routing](#command-routing) — `app.cli`, parametric paths
- [Running and Response Handling](#running-and-response-handling) — `app.run`, return type → stdout mapping
- [Command Metadata](#command-metadata) — `TWooksCliEntry`, option/example entries
- [Composables](#composables) — `useCliOptions`, `useCliOption`, `useCliHelp`, `useAutoHelp`, `useCommandLookupHelp`
- [Patterns](#patterns) — auto-help, boolean/value flags, shared CLI+HTTP router
- [Rules & Gotchas](#rules--gotchas)
- [Event Kind Slots](#event-kind-slots) — `cliKind`, `flagsKey`, `cliShortcuts`, `TCliHelpCustom`
- [Key Imports](#key-imports)
- [See Also](#see-also)

## App Setup

### `createCliApp(opts?, wooks?): WooksCli`

Create a CLI application instance. Optionally attach to an existing `Wooks` or adapter instance (for shared routing with HTTP).

```ts
import { createCliApp } from '@wooksjs/event-cli'

const app = createCliApp()
```

**`TWooksCliOptions` fields:**

| Option             | Type                                  | Description                                               |
| ------------------ | ------------------------------------- | --------------------------------------------------------- |
| `logger`           | `TConsoleBase`                        | Logger for `useLogger()` and warnings; results and errors go to `console` |
| `onError`          | `(e: Error) => void`                  | Gets what a handler or `onUnknownCommand` throws (or a handler returns as `Error`). Default: print + `process.exit(1)`. Replaces the default completely: print and set `process.exitCode = 1` yourself |
| `onNotFound`       | `TWooksHandler`                       | Handler for every input that is no command; its result is printed, exit code 0. `onUnknownCommand` is not called then |
| `onUnknownCommand` | `(params: string[], raiseError: () => void) => unknown` | Runs instead of the default "Unknown command" (print + exit 1). May be async; what it throws goes to `onError` |
| `cliHelp`          | `TCliHelpRenderer \| TCliHelpOptions` | Help renderer instance or help options                    |
| `router`           | `TWooksOptions['router']`             | Only for the first app on the shared router — [router.md](router.md#configuration) |
| `eventOptions` | `Partial<EventContextOptions>` | options of every command's event context, e.g. `{ parent }` |

Second argument `wooks` accepts a `Wooks` or `WooksAdapterBase` instance to share routing with another adapter (e.g., HTTP).

---

## Command Routing

### `app.cli(path, handler | options)`

Register a CLI command. Returns the router path handle. Register each command once: with two handlers on one path, **both run**, one after the other.

**Path syntax** uses `@prostojs/router`. Segments separated by `/` or space (equivalent):

```ts
app.cli('deploy staging', handler)
app.cli('deploy/staging', handler)   // identical
```

**Parametric routes:**

```ts
// Required parameter
app.cli('build/:target', handler)        // $ mycli build production

// Optional parameter
app.cli('test/:suite?', handler)         // $ mycli test        (suite = undefined)
                                         // $ mycli test unit   (suite = 'unit')

// Multiple parameters
app.cli('generate/:type/:name', handler) // $ mycli generate component Header

// One or more arguments; '' is the program without words
app.cli('add/*', handler)                // read them from useCliOptions()._
```

Too few or too many arguments make an unknown command.

**Route params** accessed via `useRouteParams()`:

```ts
import { useRouteParams } from '@wooksjs/event-cli'

app.cli('generate/:type/:name', () => {
  const { params } = useRouteParams<{ type: string; name: string }>()
  return `Generating ${params.type}: ${params.name}`
})
```

> `useRouteParams` and `useLogger` are re-exported from `@wooksjs/event-core`.

---

## Running and Response Handling

### `app.run(argv?, minimistOpts?): Promise<unknown>`

Start command processing. Defaults to `process.argv.slice(2)`.

```ts
await app.run(undefined, {              // process.argv
  boolean: ['verbose', 'v', 'help'],    // every flag that takes no value, short names too
  string: ['id', 'tag', 't'],           // keep as text: '007', '1.10'
})
await app.run(['build', 'production'])  // override argv
```

**A flag that is not in `boolean` swallows the next word**: `my-cli deploy -d staging` gives `d: 'staging'` and a command without its argument. `options` of the command do NOT tell the parser this; they only name aliases and feed the help.

Resolves to the `Error` on handler failure or unknown command, otherwise `undefined`. Handler return values are printed to stdout (see table below), never returned — do not rely on `await app.run()` for command output.

### Response handling table

| Return type | Behavior                                          |
| ----------- | ------------------------------------------------- |
| `string`    | `console.log(value)`                              |
| `array`     | Each item logged (strings as-is, objects as JSON) |
| `object`, non-zero number, `true` | JSON                        |
| `Error`     | Passed to `onError` handler                       |
| `undefined`, `null`, `false`, `0`, `''` | Nothing printed       |

---

## Command Metadata

### `TWooksCliEntry<T>`

Pass as the second argument to `app.cli()` instead of a bare handler to attach help metadata.

| Field         | Type                                                        | Description                                              |
| ------------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| `handler`     | `TWooksHandler<T>`                                          | The command handler function (required)                  |
| `description` | `string`                                                    | Command description for help output                      |
| `args`        | `Record<string, string>`                                    | Argument descriptions (auto-populated from route params) |
| `options`     | `TWooksCliEntry<unknown>['options']`                                 | Flag/option definitions (inline shapes, no named type)   |
| `aliases`     | `string[]`                                                  | Alternative command names, without the arguments         |
| `examples`    | `TWooksCliEntry<unknown>['examples']`                                | Usage examples shown in help (inline shapes)             |
| `onRegister`  | `(path: string, aliasType: number, route?) => void`         | Callback when command/alias is registered                |

`aliasType` values: 0 = direct command, 1 = direct alias, 3 = computed alias (combinations derived from registered aliases). For computed aliases the `route` argument is `undefined`, and the callback fires lazily on the first `run()` call, not at `app.cli()` time.

### Option entries (`TWooksCliEntry<unknown>['options']`)

```ts
{ keys: ['verbose', 'v'], description: 'Enable verbose output' }            // flag: also list both names in run()'s `boolean`
{ keys: ['config', 'c'], description: 'Config file path', value: 'file' }   // value flag
```

- `keys` -- array of flag names; first is primary, rest are aliases
- `description` -- help text for the flag
- `value` -- only a hint for the help (`--config=file`), neither a default nor parsed

### Example entries (`TWooksCliEntry<unknown>['examples']`)

```ts
{
  description: 'Deploy to production with verbose output',
  cmd: 'production --verbose', // what follows the command: `my-cli deploy` is put in front
}
```

---

## Composables

### `useCliOptions(): Record<string, boolean | string>`

Return all parsed CLI flags from `minimist`. Positional args are in the `_` property, always as strings (`007` stays `'007'`); numeric-looking option values become numbers unless listed in `string` of the `run()` minimist options.

```ts
import { useCliOptions } from '@wooksjs/event-cli'

app.cli('build', () => {
  const opts = useCliOptions()
  // $ mycli build --verbose --target=production
  // names as typed: with `-v` it is opts.v, not opts.verbose
  // opts = { _: ['build'], verbose: true, target: 'production' }
})
```

### `useCliOption(name: string): boolean | string | undefined`

Return a single option value. Resolves aliases from the command's option definitions automatically.

```ts
import { useCliOption } from '@wooksjs/event-cli'

app.cli('deploy', {
  options: [{ keys: ['verbose', 'v'], description: 'Verbose output' }],
  handler: () => {
    const verbose = useCliOption('verbose')
    // finds --verbose and -v, because both are in `keys`
  },
})
```

| Typed | Result |
|---|---|
| `--region=us`, `--region us`, `-r us` | `'us'` |
| `--dry-run` / `--no-dry-run` | `true` / `false` |
| `--id=007` | the number `7`; with `string: ['id']` `'007'` |
| `--tag a --tag b` | `['a', 'b']` |
| `--region` without a value | `true`; in `string`: `''` |
| nothing | `undefined`; in `boolean`: `false` |

Nothing is validated. Set defaults in the handler (`useCliOption('region') ?? 'eu'`), not with `default` of `run()`: `-r us` would lose against it.

### `useCliHelp()`

Access the help renderer for the current command context.

```ts
import { useCliHelp } from '@wooksjs/event-cli'

const { print, render, getEntry, getCliHelp } = useCliHelp()
```

| Method                        | Return type            | Description                                |
| ----------------------------- | ---------------------- | ------------------------------------------ |
| `print(withColors?: boolean)` | `void`                 | Print help to stdout                       |
| `render(width?, withColors?)` | `string[]`             | Render help as an array of lines           |
| `getEntry()`                  | `TCliEntry`            | Get the help entry for the current command |
| `getCliHelp()`                | `CliHelpRenderer`      | Get the full `CliHelpRenderer` instance    |

### `useAutoHelp(keys?, colors?): boolean | undefined`

Check if `--help` (or custom flag) was passed. If so, print help and return `true`. Otherwise return `undefined`.

```ts
import { useAutoHelp } from '@wooksjs/event-cli'

app.cli('build', {
  description: 'Build the project',
  handler: () => {
    if (useAutoHelp()) return       // prints help for --help
    return 'Building...'
  },
})
```

**Parameters:**

- `keys` (default: `['help']`) -- option names that trigger help
- `colors` (default: `true`) -- use ANSI colors in output

Custom trigger flags:

```ts
if (useAutoHelp(['help', 'h'], false)) return  // -h or --help, no colors
```

### `useCommandLookupHelp(lookupDepth?: number): void`

Provide "did you mean?" suggestions for unknown commands. Throws an error with suggestions if a partial match is found. Best used in `onUnknownCommand`. What that callback throws goes to `onError` (default: print the message, exit 1).

```ts
import { createCliApp, useAutoHelp, useCommandLookupHelp } from '@wooksjs/event-cli'

const app = createCliApp({
  onUnknownCommand: (params, raiseError) => {
    if (useAutoHelp()) return // `my-cli --help`, `my-cli deploy --help` without its argument
    useCommandLookupHelp()    // throws with suggestions if found -> onError
    raiseError()              // prints "Unknown command", exits 1; does not call onError
  },
})
```

**Lookup strategy** for command `run test:drive dir`:

1. `run test:drive dir` (depth 0)
2. `run test:drive` (depth 1)
3. `run test` (depth 2)
4. `run` (depth 3)

If a match has children, suggest them. If a match expects args, report which args are expected. Shows up to 7 suggestions. Default `lookupDepth` is 3. It finds commands that BEGIN with what was typed; typing mistakes are not corrected.

---

## Patterns

### Auto-help

Nothing answers `--help` by itself. Call `useAutoHelp()` first in every handler AND in `onUnknownCommand` (above), and list `help` in `boolean`: otherwise `my-cli --help deploy` takes `deploy` as its value. `my-cli` without words is an unknown command too: `if (params.length === 0) return useCliHelp().print(true)`.

```ts
app.cli('serve', {
  description: 'Start the development server',
  options: [{ keys: ['port', 'p'], description: 'Port number', value: 'number' }],
  handler: () => {
    if (useAutoHelp()) return
    const port = Number(useCliOption('port') ?? 3000)
    if (!(port > 0)) throw new Error('--port needs a number')
    return `Server running on port ${port}`
  },
})
```

### Testing

`run()` resolves with the error, the result goes to `console.log`. Always pass `onError` (the default ends the test process) and a router of its own:

```ts
import { Wooks } from 'wooks'

const log = vi.spyOn(console, 'log').mockImplementation(() => {})
const app = createCliApp({ onError: () => {} }, new Wooks())
// … register the commands, best in a createApp() that the program uses too
const error = await app.run(['deploy', 'staging'], { boolean: ['dry-run'] })
expect(error).toBeUndefined()
expect(log).toHaveBeenCalledWith('Deploying to staging')
```

Exit codes and unknown commands (they exit the process): `spawnSync(process.execPath, ['cli.ts', …])`.

### Shared CLI and HTTP router

Both adapters can share the same `Wooks` instance; commands and routes never collide:

```ts
import { createCliApp } from '@wooksjs/event-cli'
import { createHttpApp } from '@wooksjs/event-http'

const httpApp = createHttpApp()
const cliApp = createCliApp({}, httpApp)

// CLI commands and HTTP routes share the same router
cliApp.cli('start', async () => {
  await httpApp.listen(3000)
  return 'Listening on http://localhost:3000'
})
```

---

## Rules & Gotchas

| #   | Rule                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `app.run()` is async — `await` it.                                                                                                                                  |
| 2   | Default error handling `process.exit(1)` — override `onError` for tests.                                                                                            |
| 3   | Use `useRouteParams()` for positional args, `useCliOptions()`/`useCliOption()` for flags.                                                                           |
| 4   | `useCliOption(name)` resolves aliases from the command's `options` definitions; `useCliOptions()[name]` does NOT.                                                   |
| 5   | `useCliOptions()` is raw minimist output (`_` = positional args, rest = flags). Its declared type omits `_` — cast to `string[]` for typed access to positionals.    |
| 6   | `useAutoHelp()` returns `true` when help was printed, else `undefined` (not `false`). Triggers only on strict boolean `true` — `--help=x` does not trigger.          |
| 7   | `useCliHelp().getEntry()`/`render()`/`print()` throw if no help entry matches the current command — try/catch in `onNotFound`/`onUnknownCommand` paths.             |
| 8   | `onNotFound` replaces unknown-command handling — `onUnknownCommand` never fires when `onNotFound` is set.                                                           |
| 9   | `useCommandLookupHelp()` **throws** on match; lines after it do not run. `useAutoHelp()` throws too when the words lead to no command (`my-cli nope --help`).         |
| 10  | Aliases take the command's arguments exactly as written (`:id?`, `*`, patterns) — alias `'cmd'` for `'command/:arg'` registers `'cmd/:arg'`. The alias of a group counts for its longer commands: `r list` runs `release list`. |
| 11  | Escape colons in command paths: `app.cli('use\\:dev', handler)` matches `$ mycli use:dev`.                                                                          |
| 12  | Command paths accept space or `/` as segment separator — equivalent. A `/` or `?` inside an argument value (e.g. a URL) stays part of that one argument.              |
| 13  | Prefer options-object form of `app.cli()` — enables auto-help; required `description`/`options` for production CLIs.                                                |
| 14  | An unknown option is ignored. To refuse it, pass `unknown: (word) => …` to `run()`.                                                                                 |
| 15  | For npm, compile to JavaScript: Node.js runs no TypeScript from `node_modules`.                                                                                     |

---

## Event Kind Slots

The CLI adapter defines its slots via `cliKind = defineEventKind('CLI', ...)`. Both `cliKind` and `flagsKey` are public exports — read them with `current()`:

```ts
import { cliKind, flagsKey } from '@wooksjs/event-cli'
import { current } from '@wooksjs/event-core'

const command = current().get(cliKind.keys.command)
const flags = current().get(flagsKey) // parsed minimist flags, seeded by run()
```

| Slot         | Type                       | Description                       |
| ------------ | -------------------------- | --------------------------------- |
| `argv`       | `string[]`                 | Raw argv array                    |
| `pathParams` | `string[]`                 | Positional command segments       |
| `command`    | `string`                   | Resolved command string           |
| `opts`       | `minimist.Opts \| undefined` | Minimist parse options          |
| `cliHelp`    | `TCliHelpRenderer`         | Help renderer instance            |

For building a CLI context manually with `createCliContext`, see the Custom adapters section in [event-core.md](./event-core.md).

## Key Imports

```ts
import {
  createCliApp,
  useCliOptions,
  useCliOption,
  useCliHelp,
  useAutoHelp,
  useCommandLookupHelp,
  useRouteParams, // re-exported from @wooksjs/event-core
  useLogger,      // re-exported from @wooksjs/event-core
  cliKind,
  flagsKey,
  createCliContext,
  cliShortcuts,
} from '@wooksjs/event-cli'
import type {
  TWooksCliOptions,
  TWooksCliEntry,
  TCliHelpCustom,
  TCliHelpRenderer,
  EventContext,        // re-exported from @wooksjs/event-core
  EventContextOptions, // re-exported from @wooksjs/event-core
} from '@wooksjs/event-cli'
```

## See Also

- [event-core.md](./event-core.md) — `EventContext`, `useRouteParams`, `useLogger`, `createCliContext` (Custom adapters section)
- [router.md](./router.md) — path syntax, parametric routes, wildcards
- https://wooks.moost.org/cliapp/ — guides and API
