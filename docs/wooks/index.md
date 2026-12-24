# Core Concepts

These are the words the rest of the documentation uses. Each has its own page with the details.

## Event

An event is anything your app reacts to: an HTTP request, a WebSocket message, a command in the terminal, a workflow.

## Handler

A handler is the function you register for an event. It needs no arguments. What it returns is the answer, and what it throws is an error answer.

```ts
import { createHttpApp, useRouteParams } from '@wooksjs/event-http'

const app = createHttpApp()
app.get('/hello/:name', () => `Hello ${useRouteParams().get('name')}!`)
app.listen(3000)
```

## Composable

A composable is a function that reads or changes the current event, such as `useRouteParams()`, `useCookies()` or `useLogger()`. You can call it in the handler and in every function the handler calls, also after an `await`. Outside an event it throws.

A few composables work for [every kind of event](/wooks/generic-wooks). The others come with the package for that kind. With `defineWook()` you [write your own](/wooks/custom-composables).

## Event context

Each event has a context: the place where its data is kept until the event is over. Composables read from it and write to it, so you rarely see it yourself. Two events at the same time have two contexts and never see each other's data. See [Event context](/wooks/advanced/wooks-context).

## Slot

A slot is one typed place in the context. There are two kinds:

- `key<T>('name')` holds a value that you set.
- `cached(fn)` holds a value that is calculated when somebody first asks for it, and then kept for the rest of the event. The built-in composables work like this, so nothing is parsed before you ask for it.

See [Write your own composables](/wooks/custom-composables#which-one-to-use).

## Adapter

An adapter connects one kind of event to Wooks. `createHttpApp()` gives you the adapter for HTTP; it starts the server, creates a context for each request, finds the handler and sends the answer. There are adapters for [HTTP](/webapp/), [WebSocket](/wsapp/), the [command line](/cliapp/) and [workflows](/wf/). For other events, such as jobs from a queue, you can [write one](/wooks/advanced/wooks-adapter).

## Router

The router finds the handler for a path such as `/orders/:id`. The same patterns work for requests, messages, commands and workflow steps. See [Routing](/webapp/routing).

Apps that you create without a further argument share one router. That matters in tests, and when one process runs two HTTP apps. See [Several apps in one process](/wooks/shared-router).

## Child event

An event can start another one: a WebSocket connection receives messages, a request starts a workflow. The child event can read what its parent knows. So `useCookies()` works in a message handler, and a user that was loaded for the connection is not loaded again for each message. See [Child events](/wooks/child-events).
