# CLI Quick Start

You write a program with one command, an option and a help text, and call it by its name. It takes about five minutes.

You need Node.js 24 or newer. With Node.js 22, take at least 22.18. These versions run TypeScript files directly, so there is nothing to build.

## 1. Create a project

```bash
mkdir my-cli
cd my-cli
npm init -y
npm pkg set type=module
npm install @wooksjs/event-cli
```

## 2. Write a command

Create the file `cli.ts` in the folder `my-cli`:

```ts
#!/usr/bin/env node
// cli.ts
import { createCliApp, useCliOption, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('deploy/:env', () => {
  const { env } = useRouteParams<{ env: string }>().params
  if (env !== 'staging' && env !== 'production') {
    throw new Error(`Unknown environment: ${env}`)
  }
  return useCliOption('dry-run') ? `Would deploy to ${env}` : `Deploying to ${env}...`
})

app.run(undefined, { boolean: ['dry-run'] })
```

```bash
node cli.ts deploy staging             # Deploying to staging...
node cli.ts deploy --dry-run staging   # Would deploy to staging
node cli.ts deploy mars                # ERROR: Unknown environment: mars
```

- `deploy` is the name of the command, `:env` is an argument. `useRouteParams()` reads it.
- `useCliOption()` reads an option. `boolean` tells that `--dry-run` takes no value. Without it, `staging` would become its value.
- What the handler returns is printed. An error that you throw is printed too, and the program ends with exit code 1.

## 3. Add help

Describe the command, and answer `--help`. This is the whole file again:

```ts
#!/usr/bin/env node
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
    if (useAutoHelp()) return // --help without a complete command
    useCommandLookupHelp() // "Wrong command, did you mean: …"
    raiseError() // "Unknown command: …"
  },
})

app.cli('deploy/:env', {
  description: 'Deploys the app',
  args: { env: 'staging or production' },
  options: [{ keys: ['dry-run', 'd'], description: 'Only show what would happen' }],
  handler: () => {
    if (useAutoHelp()) return // --help was typed, and the help is printed
    const { env } = useRouteParams<{ env: string }>().params
    if (env !== 'staging' && env !== 'production') {
      throw new Error(`Unknown environment: ${env}`)
    }
    return useCliOption('dry-run') ? `Would deploy to ${env}` : `Deploying to ${env}...`
  },
})

app.run(undefined, { boolean: ['dry-run', 'd', 'help'] })
```

```bash
node cli.ts deploy --help
```

```txt
DESCRIPTION
  Deploys the app

USAGE
  $ my-cli deploy <env>

ARGUMENTS
  <env>                             • staging or production

OPTIONS
  --dry-run, -d                     • Only show what would happen
```

The option has a short name now: `deploy staging -d` works too.

## 4. Call it by its name

```bash
npm pkg set bin.my-cli=cli.ts
npm link
```

Now this works in every folder of your computer:

```bash
my-cli deploy staging -d   # Would deploy to staging
my-cli --help              # the list of all commands
my-cli deploy              # ERROR: Arguments expected: <env>
```

A change in `cli.ts` counts at once. `npm rm -g my-cli` removes the command.

To publish the program on npm, compile it to JavaScript first: Node.js does not run TypeScript files from `node_modules`.

## Next steps

- [Commands and arguments](./routing) and [Options](./options): everything a command can take.
- [Results and errors](./errors): exit codes, and one format for all errors.
- [Core Concepts](/wooks/): the words the documentation uses, on one page.
