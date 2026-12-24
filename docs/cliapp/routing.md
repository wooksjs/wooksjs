# Commands and Arguments

`app.cli()` adds a command. Its first argument is the pattern: the words that the user types, and names for the arguments.

```ts
import { createCliApp, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('release list', () => ['1.0.0', '1.1.0'])

app.cli('release delete :version', () => {
  const { version } = useRouteParams<{ version: string }>().params
  return `Deleted ${version}`
})

app.run()
```

```bash
my-cli release list           # 1.0.0
                              # 1.1.0
my-cli release delete 1.0.0   # Deleted 1.0.0
```

You can separate the words with spaces or with slashes: `release/delete/:version` is the same command. Upper and lower case matter.

## Patterns

| Pattern | Matches |
|---|---|
| `release list` | exactly these words |
| `copy :from :to` | two arguments, both required |
| `build :target?` | `build` and `build web`. Without the argument, `target` is `undefined` |
| `order show :id(\\d+)` | an argument that fits a regular expression |
| `add/*` | one or more arguments |
| `app build\\:dev` | the words `app build:dev`. A colon in a name needs a backslash, which is written twice in a string |
| `''` | no words at all: the program itself is the command |
| `:file` | any single word. A command without arguments that has this name comes first |

Commands use the same patterns as [HTTP routes](/webapp/routing).

A command with too few or too many arguments is an [unknown command](./errors#unknown-commands).

## Read the arguments

`useRouteParams()` gives you the arguments by their names. They are always strings, exactly as typed: `007` stays `'007'`, and a path such as `./a/b.txt` or an address with `?` is one argument.

With `*` you do not know how many there are. Take the list of all words:

```ts
import { createCliApp, useCliOptions } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('add/*', () => {
  const words = useCliOptions()._ as unknown as string[]
  const files = words.slice(1) // without "add"
  return files.map((file) => `Added ${file}`)
})

app.run()
```

`my-cli add a.txt src/b.txt` prints two lines.

An argument that begins with a dash looks like an option. The user can put `--` before it: `my-cli add -- -draft.txt`.

## Aliases

An alias is a second name for a command. It takes the same arguments and options, and `--help` shows it.

```ts
import { createCliApp, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('install :package', {
  aliases: ['i', 'add'],
  handler: () => `Installing ${useRouteParams().get('package')}`,
})

app.run()
```

Write only the name, without the arguments. An alias also counts for the longer commands: if there is a command `release` with the alias `r`, then `my-cli r list` runs `release list`.

## One program with an HTTP server

Commands and HTTP routes never get in each other's way, so one program can have both:

```ts
import { createCliApp, useCliOption } from '@wooksjs/event-cli'
import { createHttpApp } from '@wooksjs/event-http'

const http = createHttpApp()
http.get('/', () => 'Hello')

const cli = createCliApp()
cli.cli('serve', async () => {
  const port = Number(useCliOption('port') ?? 3000)
  await http.listen(port)
  return `Listening on http://localhost:${port}`
})

cli.run()
```

The program runs as long as the server does. See [Several apps in one process](/wooks/shared-router).

::: warning Register each command once
If you register the same command twice, both handlers run, one after the other.
:::

## Next

- [Options](./options)
- [Help](./cli-help): describe commands and arguments
- [Results and errors](./errors)
