<script setup>
// Source data (generated 2026-12-06):
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/wooks-benchmark/results/results.json
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/wooks-benchmark/results/results-db.json

// ── HTTP framework benchmark data ──────────────────────────────────
// httpSummary / httpWithDb = summary[framework].mixRps (traffic-mix req/s,
// weighted harmonic mean); per-test groups = perTest[test].frameworks[fw].medianRps

const httpSummary = {
  'Fastify': 131034,
  'Wooks': 128172,
  'Hono': 107889,
  'h3': 96037,
  'Express': 66498,
}

const httpPublic = {
  'Short static': {
    'Wooks': 236644,
    'Fastify': 238744,
    'h3': 201802,
    'Hono': 229187,
    'Express': 115677,
  },
  'Login (set-cookie)': {
    'Wooks': 108315,
    'Fastify': 121740,
    'h3': 100533,
    'Hono': 86055,
    'Express': 71078,
  },
  'Wildcard + cache': {
    'Wooks': 205969,
    'Fastify': 228739,
    'h3': 153970,
    'Hono': 155220,
    'Express': 102445,
  },
  'Wildcard deep': {
    'Wooks': 199026,
    'Fastify': 228665,
    'h3': 152146,
    'Hono': 155618,
    'Express': 98716,
  },
}

const httpHeaderAuth = {
  'Static': {
    'Wooks': 224634,
    'Fastify': 235986,
    'h3': 197104,
    'Hono': 192561,
    'Express': 107269,
  },
  'Param': {
    'Wooks': 207885,
    'Fastify': 228802,
    'h3': 178529,
    'Hono': 184699,
    'Express': 105238,
  },
  'Long static + cache': {
    'Wooks': 214053,
    'Fastify': 221681,
    'h3': 170635,
    'Hono': 144820,
    'Express': 101218,
  },
  'POST small body': {
    'Wooks': 112991,
    'Fastify': 133816,
    'h3': 116213,
    'Hono': 105338,
    'Express': 70044,
  },
  'FAIL (401)': {
    'Wooks': 164605,
    'Fastify': 231285,
    'h3': 109014,
    'Hono': 192527,
    'Express': 107680,
  },
}

const httpCookieAuth = {
  'Param + suffix': {
    'Wooks': 184265,
    'Fastify': 167879,
    'h3': 111724,
    'Hono': 128255,
    'Express': 71708,
  },
  'Two params': {
    'Wooks': 183094,
    'Fastify': 165475,
    'h3': 111647,
    'Hono': 130582,
    'Express': 69859,
  },
  'Four params': {
    'Wooks': 175107,
    'Fastify': 163744,
    'h3': 106846,
    'Hono': 126883,
    'Express': 66627,
  },
  'POST small body': {
    'Wooks': 99455,
    'Fastify': 104790,
    'h3': 76785,
    'Hono': 80033,
    'Express': 48117,
  },
  'PUT small body': {
    'Wooks': 99333,
    'Fastify': 104783,
    'h3': 77014,
    'Hono': 80236,
    'Express': 48584,
  },
  'POST large body': {
    'Wooks': 14909,
    'Fastify': 14390,
    'h3': 15242,
    'Hono': 15436,
    'Express': 14356,
  },
  'FAIL (401)': {
    'Wooks': 157920,
    'Fastify': 231157,
    'h3': 108692,
    'Hono': 188575,
    'Express': 99824,
  },
}

const httpErrors = {
  '404 short': {
    'Wooks': 194769,
    'Fastify': 220601,
    'h3': 117096,
    'Hono': 210222,
    'Express': 112246,
  },
  '404 deep': {
    'Wooks': 187917,
    'Fastify': 216536,
    'h3': 112279,
    'Hono': 202963,
    'Express': 108815,
  },
  'Large body + bad header-auth': {
    'Wooks': 75979,
    'Fastify': 91115,
    'h3': 59654,
    'Hono': 80003,
    'Express': 62211,
  },
  'Large body + bad cookie-auth': {
    'Wooks': 72288,
    'Fastify': 91024,
    'h3': 57038,
    'Hono': 77263,
    'Express': 56060,
  },
}

// ── With simulated Redis calls ───────────────────────────────────────

const httpWithDb = {
  'Fastify': 100083,
  'Wooks': 90208,
  'h3': 75852,
  'Hono': 72514,
  'Express': 53567,
}

</script>

# HTTP Framework Benchmark

How does Wooks compare with Express, Fastify, h3 and Hono? This isn't a "hello world" test — it exercises the full HTTP request lifecycle of a realistic API.

Full source code: [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark)

## Why Not "Hello World"?

Most framework benchmarks test a single `GET /` route returning a string. That tells you little about real-world performance, where every request involves routing, header inspection, cookie parsing, auth checks, body parsing, and response serialization.

This benchmark simulates a **project management SaaS API** with 22 routes across three authentication tiers.

## Frameworks Tested

| Framework | Router |
|---|---|
| **Wooks** | @prostojs/router |
| **Fastify** | find-my-way |
| **h3** | rou3 |
| **Hono** | SmartRouter (RegExpRouter / TrieRouter) |
| **Express** | Express router (baseline) |

## Methodology

Load is generated with [autocannon](https://github.com/mcollina/autocannon) (100 connections, pipelining 10) across 20 test scenarios. Each framework runs in its own server process, started fresh for each round.

Every request goes through the full HTTP lifecycle — routing, header inspection, cookie parsing (a realistic ~20-cookie jar), auth checks, body parsing, and response serialization. Before measuring, a pre-flight check verifies that every server returns the same status codes, bodies and headers. Every framework checks auth before parsing the request body, and handlers are synchronous unless they read the body.

::: info Indicative estimate
On a laptop, run on 2026-12-06: Apple M4 MacBook Air (fanless), Node.js 26.14, 1 s warmup + 2 s measured per test, 3 rounds (each result is the median of the three); the DB-mode run measured 1 s per test, also over 3 rounds. Treat differences of a few percent as noise.
:::

### Traffic Distribution

Tests are weighted to reflect what a SaaS app typically sees:

| Traffic type | Weight |
|---|---|
| Cookie-auth reads (browser) | 42% |
| Cookie-auth writes (browser) | 18% |
| Header-auth (API clients) | 16% |
| Public / static | 10% |
| Auth failures | 5% |
| 404 responses | 5% |
| Bot / scanner traffic | 4% |

The headline number is the **traffic-mix throughput**: the weighted *harmonic* mean of the per-test results, i.e. the req/s of a server receiving this request mix. Unlike an arithmetic average, it gives slow tests their real share of server time.

## Overall Throughput

Traffic-mix throughput across all 20 test scenarios:

<ClientOnly>
  <BenchmarkBars :data="httpSummary" title="Traffic-mix throughput (req/s)" />
</ClientOnly>

**Fastify has the highest throughput, with Wooks 1.02x behind** — a 2% gap — followed by Hono (1.21x slower), h3 (1.36x) and Express (1.97x).

::: tip Key insight
The [router benchmark](/benchmarks/router) shows differences of up to 51x between routers; in the full framework benchmark the fastest-to-slowest ratio is 1.97x. Routing is a small fraction of what an HTTP server does — the rest is TCP, HTTP parsing, headers, cookies, bodies, and serialization. Wooks' router is mid-pack in the router benchmark, yet Wooks is second here.
:::

## Public & Static Routes

Static responses, wildcard routing, login with `set-cookie`.

<ClientOnly>
  <BenchmarkChart :data="httpPublic" mode="stacked" unit="req/s" title="Public & static routes (req/s)" />
</ClientOnly>

Fastify is ahead on every test in this group: by 1% over Wooks on the short static route, 11% on the wildcard-with-cache route, 12% on login and 15% on the deep wildcard. Wooks is second on all four, ahead of Hono, h3 and Express.

## Header-Auth API Routes

Bearer-token authenticated endpoints — typical API client traffic.

<ClientOnly>
  <BenchmarkChart :data="httpHeaderAuth" mode="stacked" unit="req/s" title="Header-auth API routes (req/s)" />
</ClientOnly>

Fastify leads every test in this group. Wooks is second on the GET routes (Fastify is 4–10% ahead) and third on the small POST, where Fastify is 18% ahead and h3 3%. On the auth failure (401), Fastify and Hono are ahead of Wooks.

## Cookie-Auth Browser Routes

The biggest traffic category in a SaaS app — browser requests with ~20 cookies per request.

<ClientOnly>
  <BenchmarkChart :data="httpCookieAuth" mode="stacked" unit="req/s" title="Cookie-auth browser routes (req/s)" />
</ClientOnly>

**Wooks has the highest throughput on all three cookie-authenticated GET routes** — 7–11% ahead of Fastify and 38–44% ahead of Hono.

Wooks parses cookies **lazily**: the `useCookies()` composable doesn't touch the cookie header until you call `getCookie()`.

On the small POST/PUT bodies Fastify is 5% ahead of Wooks. On the large (~25 KB) JSON body all five are close (14,356–15,436 req/s): Hono and h3 lead, Wooks is third (14,909), ahead of Fastify and Express.

## Error Responses & Edge Cases

404s and large POST bodies with bad credentials (bot traffic).

<ClientOnly>
  <BenchmarkChart :data="httpErrors" mode="stacked" unit="req/s" title="Error responses & edge cases (req/s)" />
</ClientOnly>

**404 handling:** Fastify leads, 13–15% ahead of Wooks; Hono is second, 8% ahead of Wooks on both. h3 and Express are well behind.

**Large body + auth failure:** every framework in this benchmark checks auth before parsing the body, so none of them parses these bodies. Fastify is the fastest here (91k req/s), followed by Hono (77–80k) and Wooks (72–76k); Express and h3 (56–62k) are behind.

## Where Wooks Leads

**Cookie-authenticated reads.** In the largest traffic category (42% of the mix), Wooks has the highest throughput of the five frameworks on all three GET routes, helped by lazy cookie parsing.

**Consistently near the top.** Wooks is first or second on 12 of the 20 tests, third on the other eight, and 1.02x behind Fastify on the traffic mix; Hono, h3 and Express are further behind.

## Where Wooks Trails

**Auth failures, 404s and login.** Fastify handles these faster than Wooks (by 40–46% on the 401s, 13–15% on the 404s, 12% on login), and Hono is ahead of Wooks on the 401s and 404s.

**Fastify** leads 16 of the 20 tests: everything except the three cookie-auth reads, where Wooks leads, and the large JSON body, where Hono and h3 lead (all five are within 8% of each other there).

## The Real-World Perspective

These benchmarks measure raw framework throughput — the theoretical ceiling. In a real application, your handlers make database queries, call external APIs, and process business logic, and those take far longer than the framework's own work.

With a simulated Redis call in every authenticated handler, the gap between the fastest and the slowest framework narrows:

<ClientOnly>
  <BenchmarkBars :data="httpWithDb" title="With simulated Redis calls — traffic-mix throughput (req/s)" />
</ClientOnly>

The fastest-to-slowest ratio drops from 1.97x to 1.87x. Fastify has the highest throughput; Wooks stays second (1.11x slower), followed by h3 (1.32x), Hono (1.38x) and Express (1.87x). With the DB call Fastify is 7–12% ahead of Wooks on the cookie-auth reads and 13–21% on the header-auth GETs and the wildcard routes, while Wooks stays more than 30% ahead of h3, Hono and Express on the cookie-auth reads. h3 and Hono are 5% apart and h3's three traffic-mix rounds range from 67.9k to 77.1k req/s, so their order is not settled.

::: info The bottom line
Performance alone shouldn't drive your framework choice. All five frameworks tested here handle tens of thousands of requests per second on a single process. Pick the one that gives you the best abstractions, developer experience, and ecosystem for your problem, and measure your own workload if speed matters.
:::

## What Wooks Offers

**Composable API.** No `(req, res)` threading, no middleware ordering puzzles. Just composable functions — `useRequest()`, `useBody()`, `useCookies()` — that work anywhere in your call stack.

**Lazy by default.** Cookies aren't parsed until you read one. Bodies aren't deserialized until you ask. Route params aren't extracted until accessed. If a handler rejects early, it never pays for the data it didn't read.

**Type-safe from the ground up.** Every composable returns typed data. No `req.user as User` casts, no runtime type assertions.

**One pattern beyond HTTP.** The same composable pattern powers [CLI apps](/cliapp/), [WebSocket servers](/wsapp/), and [workflow engines](/wf/). Learn one abstraction, apply it everywhere.

**Built-in context management.** `AsyncLocalStorage`-backed event context with `cached()` slots, typed storage, and composable factories. Every composable you write gets per-request caching, type safety, and zero-argument access.

**A feature-rich router.** `@prostojs/router` supports regex constraints, multiple wildcards, optional parameters, case-insensitive matching, and trailing slash normalization. See the [router benchmark](/benchmarks/router) for its lookup speed.

---

*Benchmark source: [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark). Results generated 2026-12-06 on Node.js 26.14 (indicative estimate on a laptop: 3 rounds, in both modes).*
