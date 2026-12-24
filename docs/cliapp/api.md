# CLI API

Everything that `@wooksjs/event-cli` exports. It also exports `useRouteParams()`, `useLogger()` and `useLocale()`, which work in [every kind of event](/wooks/generic-wooks).

## The app

### `createCliApp(options?, wooks?)`

Creates an app: an instance of `WooksCli`. The second argument is a `Wooks` or another app, to [share its router](/wooks/shared-router).

| Option | Default | Meaning |
|---|---|---|
| `onError` | prints the message, exit code 1 | `(error) => void`: gets what a handler or `onUnknownCommand` [throws](./errors#errors-in-your-own-format) |
| `onUnknownCommand` | prints `Unknown command`, exit code 1 | `(words, raiseError) => void`: runs for [unknown commands](./errors#unknown-commands). May be `async` |
| `onNotFound` | | a handler for [every other input](./errors#handle-every-other-input). Then `onUnknownCommand` is not called |
| `cliHelp` | | the [help settings](#help-settings), or a `CliHelpRenderer` that you have created |
| `logger` | the console | the [logger](/wooks/advanced/logging). Results and errors are printed without it |
| `router` | | the [router options](/webapp/routing#router-options) |
| `eventOptions` | | options for the context of each command, for example `{ parent }` for a [parent event](/wooks/child-events) |

Type: `TWooksCliOptions`.

### `app.cli(pattern, handler)` {#app-cli}

Adds a [command](./routing). The second argument is the handler, or an object:

| Property | Type | Meaning |
|---|---|---|
| `handler` | `() => unknown` | required |
| `description` | `string` | for the [help](./cli-help) |
| `args` | `Record<string, string>` | descriptions of the arguments |
| `options` | `{ keys, description?, value? }[]` | the [options](./options) |
| `aliases` | `string[]` | [other names](./routing#aliases) |
| `examples` | `{ cmd, description? }[]` | for the help |
| `onRegister` | `(path, type, route?) => void` | runs for each path that is added: `type` is `0` for the command, `1` for an alias, `3` for a name that uses the alias of a group. The last kind is added at the first `run()` and has no `route` |

Type: `TWooksCliEntry<T>`.

### `app.run(words?, settings?)` {#app-run}

Runs one command. `words` is an array, by default what was typed: `process.argv.slice(2)`. `settings` are the options of [minimist](https://www.npmjs.com/package/minimist), such as [`boolean` and `string`](./options).

Resolves with an `Error` if the command failed or is unknown, also after a help text of `onUnknownCommand`. Otherwise resolves with `undefined`.

### Other methods

`app.getLogger(topic)` and the other methods of every app are in the [Core API](/wooks/api#wooksadapterbase).

## Composables

| Function | |
|---|---|
| [`useCliOption(name)`](./options) | the value of an option, under any of its names |
| [`useCliOptions()`](./options#all-options-at-once) | all options as typed, with the words in `_` |
| [`useAutoHelp(keys?, colors?)`](./cli-help#where-help-must-be-answered) | prints the help and returns `true`, if one of `keys` was typed. Defaults: `['help']`, `true`. Otherwise returns `undefined` |
| [`useCommandLookupHelp(depth?)`](./errors#unknown-commands) | throws a suggestion if it finds one. `depth` is the number of words that may be dropped, by default `3` |

### `useCliHelp()`

| Method of the result | |
|---|---|
| `print(colors?)` | prints the help of the current command. Without colors if you leave out the argument |
| `render(width?, colors?)` | returns it as an array of lines |
| `getEntry()` | what you passed to `app.cli()`: `command`, `description`, `options` and so on |
| `getCliHelp()` | the `CliHelpRenderer` with all commands |

`print()`, `render()` and `getEntry()` throw if the input is no known command.

## Help settings

The object `cliHelp` of `createCliApp()`:

| Setting | Default | Meaning |
|---|---|---|
| `name` | the name of the started file | the name of your program in the help and in suggestions |
| `title` | | a title in a box above every help text |
| `maxWidth` | `100` | width of the text in characters |
| `maxLeft` | `35` | width of the left column |
| `mark` | `•` | the sign before each description |
| `fallbackWidth` | `100` | the width if the terminal does not tell its own |

They belong to [`@prostojs/cli-help`](https://github.com/prostojs/cli-help), which writes the help texts.

## The event

For [tests](./testing#test-a-composable) and [adapters](/wooks/advanced/wooks-adapter):

| Export | |
|---|---|
| `createCliContext(options, values, fn)` | runs `fn` in the context of a command. `values` are the fields of `cliKind` |
| `cliKind` | the event kind `CLI` with the slots `argv`, `pathParams`, `command`, `opts` and `cliHelp` |
| `flagsKey` | the slot behind `useCliOptions()` |
| `cliShortcuts` | `{ cli: 'CLI' }`: the method name of commands in the router |

Types: `TCliHelpRenderer`, `TCliHelpCustom`, `EventContext`, `EventContextOptions`.
