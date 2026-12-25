# Version and Duplicate Errors

All parts of an app must use the same copy of `@wooksjs/event-core`, because the current event is kept there. If a second copy is loaded, you see one of these messages.

## Incompatible versions

```text
[wooks] Incompatible versions of @wooksjs/event-core detected: existing v…, loading v…. All packages must use the same @wooksjs/event-core version.
```

The program stops: two versions are installed. See which package brings the second one:

```bash
npm ls @wooksjs/event-core
```

`wooks` and all `@wooksjs/*` packages of the main repository are released together with the same version. Update them in one step:

```bash
npm install wooks@latest @wooksjs/event-core@latest @wooksjs/event-http@latest
```

Name all of them that are in your `package.json`. If a library still brings the old version, update that library.

## A second copy

```text
[wooks] A second copy of @wooksjs/event-core v… was loaded (first: …, now: …).
```

The same version was loaded from two places. The program goes on, but often fails later with an error that does not look related:

- `Key "http.req" is not set`
- `Cannot read properties of undefined (reading 'headers')`

The usual cause is a bundler, mostly in a build for server-side rendering: it puts one part of these packages into the bundle and leaves another part in `node_modules`. The two paths in the message show where the copies are.

**Keep them all on one side.** Either everything goes into the bundle or everything stays outside: `wooks`, all `@wooksjs/*` packages, [Moost](https://moost.org/moost/what) if you use it, and every library that depends on them. In Vite, to bundle them:

```ts
// vite.config.ts
import { defineConfig } from 'vite'

export default defineConfig({
  ssr: {
    noExternal: ['wooks', /^@wooksjs\//], // add your libraries that use them
  },
})
```

To leave them outside, list all of them in `ssr.external` instead, and have each of them in the `dependencies` of your own `package.json`.

For an app with Moost, its Vite plugin does this for you: see [Bundling](https://moost.org/webapp/bundling).
