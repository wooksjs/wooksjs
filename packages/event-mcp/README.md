# @wooksjs/event-mcp

<p align="center">
<img src="../../wooks-logo.png" width="450px"><br>
<a  href="https://github.com/wooksjs/wooksjs/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" />
</a>
</p>

MCP adapter for Wooks: offers functions of your app to AI assistants as tools and prompts, on a route of `@wooksjs/event-http`. The Model Context Protocol itself comes from the official package `@modelcontextprotocol/server`.

## Installation

```sh
npm install @wooksjs/event-mcp @wooksjs/event-http @modelcontextprotocol/server
```

## Usage

```ts
import { createHttpApp } from '@wooksjs/event-http'
import { createMcpApp, useMcpCall } from '@wooksjs/event-mcp'

const http = createHttpApp()
const mcp = createMcpApp({ name: 'My app' }, http)

mcp.tool(
  'greet',
  {
    description: 'Greets a person by name.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } } },
  },
  () => `Hello, ${useMcpCall().input.name}!`,
)

http.all('/mcp', () => mcp.handle())
http.listen(3000)
```

## Documentation

For full documentation, visit [wooks.moost.org](https://wooks.moost.org/mcp/).

## License

MIT
