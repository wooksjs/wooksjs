# CLI

`@wooksjs/event-cli` runs your functions as commands in the terminal. It finds the function for the words that were typed, gives you the arguments and options, prints the result, and writes the `--help` texts.

```ts
// cli.ts
import { createCliApp, useCliOption, useRouteParams } from '@wooksjs/event-cli'

const app = createCliApp()

app.cli('deploy/:env', () => {
  const { env } = useRouteParams<{ env: string }>().params
  return useCliOption('dry-run') ? `Would deploy to ${env}` : `Deploying to ${env}...`
})

app.run()
```

```bash
node cli.ts deploy staging             # Deploying to staging...
node cli.ts deploy staging --dry-run   # Would deploy to staging
```

A command is an event like any other in Wooks. So [your own composables](/wooks/custom-composables) and [`useLogger()`](/wooks/advanced/logging) work in it, and code that does not touch the request can be shared with your HTTP server.

For a script with one or two options you do not need this package: `parseArgs()` from `node:util` is enough.

## Pages

- [Quick Start](./quick-start): from an empty folder to a program that you can call by its name.
- [Commands and Arguments](./routing): names, arguments, aliases.
- [Options](./options): flags, texts, numbers.
- [Help](./cli-help): descriptions, examples, `--help` everywhere.
- [Results and Errors](./errors): what is printed, exit codes, unknown commands.
- [Testing](./testing): run a command in a test.
- [CLI API](./api): all options and exports.

If you prefer classes and decorators for commands, use the [CLI of Moost](https://moost.org/cliapp/).
