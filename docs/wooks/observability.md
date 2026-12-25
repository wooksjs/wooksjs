# Trace Events

A `ContextInjector` is called at the start of every event and when its route is found. With it you create spans for tracing, count events, or measure how long they take. This one makes a span of [OpenTelemetry](https://opentelemetry.io) for each request, message, command and workflow:

```bash
npm install @wooksjs/event-core @wooksjs/event-http @opentelemetry/api
```

```ts
// tracing.ts
import { type Attributes, type Span, SpanStatusCode, trace } from '@opentelemetry/api'
import { ContextInjector, eventTypeKey, replaceContextInjector, tryGetCurrent } from '@wooksjs/event-core'
import { useResponse } from '@wooksjs/event-http'

const tracer = trace.getTracer('my-app')

function finish(span: Span, result: unknown) {
  const isHttp = tryGetCurrent()?.get(eventTypeKey) === 'http'
  const status = (isHttp && useResponse()?.status) || 0
  if (status) span.setAttribute('http.response.status_code', status)
  if (result instanceof Error) span.recordException(result)
  const failed = isHttp ? status >= 500 : result instanceof Error
  if (failed) span.setStatus({ code: SpanStatusCode.ERROR })
  span.end()
}

class Tracing extends ContextInjector<string> {
  override with<T>(name: string, attributes: Attributes | (() => T), callback?: () => T): T {
    const run = typeof attributes === 'function' ? attributes : callback!
    return tracer.startActiveSpan(name, (span) => {
      if (typeof attributes !== 'function') span.setAttributes(attributes)
      try {
        const result = run()
        if (result instanceof Promise) {
          result.then((value) => finish(span, value), (error) => finish(span, error))
        } else finish(span, result)
        return result
      } catch (error) {
        finish(span, error)
        throw error
      }
    })
  }

  override hook(method: string, _name: string, route?: string) {
    if (method === 'WF_STEP') return // steps are parts of the workflow's span
    trace.getActiveSpan()?.updateName(`${method} ${route ?? '(no route)'}`)
  }
}

replaceContextInjector(new Tracing())
```

Import this file before you start the app. You also need an OpenTelemetry SDK that sends the spans somewhere: see [its documentation](https://opentelemetry.io/docs/languages/js/).

::: warning Wait for the promise
Most handlers are `async`: `callback()` returns a promise long before the event is over. If you end the span right after the call, it shows only the time until the first `await`.
:::

## What is called

| Method | When | Arguments |
|---|---|---|
| `with(name, attributes, callback)` | around each event | `'Event:start'` and `{ eventType }`. You must call `callback()` and return its result |
| `hook(method, name, route)` | after the route was looked up | for example `'GET'`, `'Handler:routed'` and `'/orders/:id'`, or `'Handler:not_found'` without a route |

The event types are `'http'`, `'CLI'`, `'WF'`, `'ws:connection'`, `'ws:message'`, and the name of each [event kind of your own](/wooks/advanced/wooks-adapter).

- Both run inside the event, so you can use composables, for example `useEventId()`.
- Code of yours can call `with()` too, to measure a part of an event. Then `attributes` may be left out.
- An error of an HTTP handler is not thrown here, because the answer has already been made from it. Look at the status of the answer, as the example does. A failed command gives its error as the result. For the other kinds the error is thrown.
- For a workflow, `hook()` is called for the workflow (`'WF_FLOW'`) and for every step (`'WF_STEP'`).
- A request that Wooks passes on to another server because [no route matched](/webapp/custom-server) is no event, so nothing is called.

There is one injector per process. `getContextInjector()` returns it, or `null`. `resetContextInjector()` removes it, for example after a test.

## With Moost

An app with [Moost](https://moost.org/moost/what) needs none of this. [`@moostjs/otel`](https://moost.org/otel/) creates the spans and the metrics, also for interceptors and handlers.
