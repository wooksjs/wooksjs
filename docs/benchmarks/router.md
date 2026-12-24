<script setup>
// Source data (generated 2026-12-06; values = per-test median, op/ms, rounded):
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/router-benchmark/results/results.json
//     variants.<short|long|mixed>.summary[router]           → summary consts
//     variants.long.perTest[test][router].median             → longDetailed
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/router-benchmark/results/results-scale.json
//     variants.<shape>.<routerKey>.points[routeCount].median → scaling consts

// ── Router summary (by route type) ────────────────────────────────

const routerByType = {
  'Short routes': {
    'ProstoRouter': 40509,
    'Rou3 (compiled)': 124591,
    'Hono (RegExpRouter)': 51900,
    'Rou3': 58559,
    'FindMyWay': 35096,
    'Express': 2427,
  },
  'Long routes': {
    'ProstoRouter': 8993,
    'Rou3 (compiled)': 39850,
    'Hono (RegExpRouter)': 8867,
    'Rou3': 6592,
    'FindMyWay': 10625,
    'Express': 1129,
  },
  'Mixed routes': {
    'ProstoRouter': 27386,
    'Rou3 (compiled)': 58348,
    'Hono (RegExpRouter)': 47972,
    'Rou3': 31590,
    'FindMyWay': 27730,
    'Express': 2112,
  },
}

// ── Individual summary bars ────────────────────────────────────────

const summaryShort = {
  'Rou3 (compiled)': 124591,
  'Rou3': 58559,
  'Hono (RegExpRouter)': 51900,
  'ProstoRouter': 40509,
  'FindMyWay': 35096,
  'Express': 2427,
}

const summaryLong = {
  'Rou3 (compiled)': 39850,
  'FindMyWay': 10625,
  'ProstoRouter': 8993,
  'Hono (RegExpRouter)': 8867,
  'Rou3': 6592,
  'Express': 1129,
}

const summaryMixed = {
  'Rou3 (compiled)': 58348,
  'Hono (RegExpRouter)': 47972,
  'Rou3': 31590,
  'FindMyWay': 27730,
  'ProstoRouter': 27386,
  'Express': 2112,
}

// ── Long route breakdown ───────────────────────────────────────────

const longDetailed = {
  'Short static': {
    'ProstoRouter': 57823,
    'Rou3 (compiled)': 149428,
    'Hono (RegExpRouter)': 53313,
    'Rou3': 232486,
    'FindMyWay': 41080,
    'Express': 3968,
  },
  'Long static': {
    'ProstoRouter': 44513,
    'Rou3 (compiled)': 142906,
    'Hono (RegExpRouter)': 55540,
    'Rou3': 90962,
    'FindMyWay': 13861,
    'Express': 1864,
  },
  'Single param': {
    'ProstoRouter': 11257,
    'Rou3 (compiled)': 36421,
    'Hono (RegExpRouter)': 8434,
    'Rou3': 9449,
    'FindMyWay': 14145,
    'Express': 1867,
  },
  'Two params': {
    'ProstoRouter': 9013,
    'Rou3 (compiled)': 33427,
    'Hono (RegExpRouter)': 7058,
    'Rou3': 7742,
    'FindMyWay': 9283,
    'Express': 1148,
  },
  'Two params + suffix': {
    'ProstoRouter': 8177,
    'Rou3 (compiled)': 32437,
    'Hono (RegExpRouter)': 6973,
    'Rou3': 7042,
    'FindMyWay': 8157,
    'Express': 962,
  },
  'Four params': {
    'ProstoRouter': 6405,
    'Rou3 (compiled)': 29676,
    'Hono (RegExpRouter)': 5348,
    'Rou3': 4508,
    'FindMyWay': 6966,
    'Express': 781,
  },
  'Wildcard': {
    'ProstoRouter': 10304,
    'Rou3 (compiled)': 27855,
    'Hono (RegExpRouter)': 12973,
    'Rou3': 6057,
    'FindMyWay': 21245,
    'Express': 1278,
  },
  'POST with params': {
    'ProstoRouter': 7439,
    'Rou3 (compiled)': 32297,
    'Hono (RegExpRouter)': 8394,
    'Rou3': 5714,
    'FindMyWay': 8853,
    'Express': 763,
  },
  'PUT with params': {
    'ProstoRouter': 8310,
    'Rou3 (compiled)': 33070,
    'Hono (RegExpRouter)': 8463,
    'Rou3': 6362,
    'FindMyWay': 11061,
    'Express': 826,
  },
  '404 not found': {
    'ProstoRouter': 12274,
    'Rou3 (compiled)': 47604,
    'Hono (RegExpRouter)': 42032,
    'Rou3': 10098,
    'FindMyWay': 28629,
    'Express': 1688,
  },
}

// ── Scaling data ───────────────────────────────────────────────────
// results-scale.json keeps Hono as one series and labels the active backend
// per point (`points[n].backend`); it is split into two series here.

const scalingShort = {
  'ProstoRouter': { '22': 41398, '50': 14047, '100': 13979, '200': 12741 },
  'Rou3 (compiled)': { '22': 129718, '50': 40787, '100': 40553, '200': 38502 },
  'Hono (RegExpRouter)': { '22': 51999, '50': 14066, '100': 10734, '200': 6957 },
  'Rou3': { '22': 55209, '50': 17843, '100': 17399, '200': 14083 },
  'FindMyWay': { '22': 35512, '50': 19975, '100': 19267, '200': 15287 },
  'Express': { '22': 2316, '50': 1006, '100': 667, '200': 319 },
}

const scalingLong = {
  'ProstoRouter': { '22': 8925, '50': 8010, '100': 6713, '200': 5248 },
  'Rou3 (compiled)': { '22': 36827, '50': 29551, '100': 31588, '200': 31501 },
  'Hono (RegExpRouter)': { '22': 8875, '50': 7651 },
  'Hono (TrieRouter)': { '100': 4106, '200': 4035 },
  'Rou3': { '22': 4103, '50': 6254, '100': 6251, '200': 6397 },
  'FindMyWay': { '22': 10709, '50': 10796, '100': 10166, '200': 10517 },
  'Express': { '22': 1123, '50': 1054, '100': 913, '200': 722 },
}

const scalingMixed = {
  'ProstoRouter': { '20': 27361, '48': 11605, '98': 9351, '198': 8712 },
  'Rou3 (compiled)': { '20': 55030, '48': 40703, '98': 36728, '198': 37277 },
  'Hono (RegExpRouter)': { '20': 49897, '48': 15518, '98': 7827 },
  'Hono (TrieRouter)': { '198': 4219 },
  'Rou3': { '20': 28304, '48': 14259, '98': 11789, '198': 10574 },
  'FindMyWay': { '20': 28802, '48': 15508, '98': 14563, '198': 14229 },
  'Express': { '20': 2146, '48': 1003, '98': 604, '198': 290 },
}

</script>

# Router Benchmark

How fast can each router match a URL to a handler and pull out parameters? This benchmark isolates just the routing layer — no HTTP, no middleware, just pure matching.

Full source code: [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark)

## Routers Tested

| Router | Used by | Type |
|---|---|---|
| **[@prostojs/router](https://github.com/prostojs/router)** (ProstoRouter) | Wooks | Regex-based, indexed |
| **find-my-way** | Fastify | Radix trie |
| **rou3** | h3 / Nitro | Radix trie (`findRoute()`) |
| **rou3 (compiled)** | — | rou3's JIT compiler (`compileRouter()` from `rou3/compiler`) |
| **Hono SmartRouter** | Hono | RegExpRouter, falls back to TrieRouter when the route set cannot be compiled |
| **Express** | Express | Linear scan (baseline) |

## Methodology

Each router registers the same set of routes and resolves the same request mix. Every lookup performs **full parameter extraction** — not just matching — so routers that defer param processing get no advantage. Before measuring, all routers must return identical matches and params; each router runs in a fresh Node.js process.

The tests cover three route shapes: **short** paths (2–5 segments), **long** paths (5–10 segments), and a **mixed** 50/50 combination. The workload includes statics, parametric routes with up to 4 params, wildcards, multiple HTTP methods, and 404 misses.

Results are in **operations per millisecond** — higher is better.

::: info Indicative estimate
Single round on a laptop, run on 2026-12-06: Apple M4 MacBook Air (fanless), Node.js 26.14, 1 round × 5 samples per test. Treat differences of a few percent as noise.
:::

## Overview by Route Type

<ClientOnly>
  <BenchmarkChart :data="routerByType" mode="stacked" unit="ops/ms" title="All route types combined (ops/ms, stacked)" />
</ClientOnly>

::: tip Key takeaway
**Compiled rou3** is the fastest router on every route shape. **ProstoRouter** is mid-pack: 4th on short routes, 3rd on long routes (behind find-my-way) and 5th on mixed routes (level with find-my-way), well ahead of Express everywhere.
:::

### Short Routes (22 routes)

Typical REST APIs with 2–5 segment paths.

<ClientOnly>
  <BenchmarkBars :data="summaryShort" unit="ops/ms" title="Short routes — all tests combined" />
</ClientOnly>

Compiled rou3 is 2.1x ahead of the next router. Plain rou3 is second and Hono's RegExpRouter third; ProstoRouter is 3.1x behind the leader, 15% ahead of find-my-way.

### Long Routes (22 routes)

Deep, nested paths with shared prefixes and multiple parameters, such as `/api/v1/orgs/:orgId/teams/:teamId/projects/:projectId/tasks/:taskId`.

<ClientOnly>
  <BenchmarkBars :data="summaryLong" unit="ops/ms" title="Long routes — all tests combined" />
</ClientOnly>

Compiled rou3 leads by 3.8x. find-my-way is second, 18% ahead of ProstoRouter; Hono (level with ProstoRouter) and plain rou3 follow.

### Mixed Routes (20 routes)

50/50 combination of short and long routes.

<ClientOnly>
  <BenchmarkBars :data="summaryMixed" unit="ops/ms" title="Mixed routes — all tests combined" />
</ClientOnly>

Compiled rou3 leads, 1.2x ahead of Hono's RegExpRouter. Plain rou3 is third; find-my-way and ProstoRouter are level (1% apart), about 2.1x behind the leader.

## Long Route Breakdown

A closer look at individual long-route test patterns:

<ClientOnly>
  <BenchmarkChart :data="longDetailed" mode="stacked" unit="ops/ms" title="Long routes — per-test breakdown (ops/ms)" />
</ClientOnly>

**Static lookups:** plain rou3 is the fastest on the short static path, compiled rou3 on the long one. ProstoRouter's static lookups (45–58k ops/ms) are several times faster than its parametric ones (6–11k ops/ms).

**Parametric routes:** compiled rou3 leads every row by a wide margin. find-my-way is ahead of ProstoRouter on every parametric row except two params + suffix, where the two are level. ProstoRouter is ahead of plain rou3 on every one of these rows and of Hono on all but the POST and PUT rows.

**Wildcards:** compiled rou3, find-my-way and Hono are ahead of ProstoRouter.

**404 handling:** compiled rou3 and Hono's RegExpRouter reject non-matching URIs fastest; find-my-way follows. ProstoRouter and plain rou3 are well behind them.

## Scaling: 22 → 200 Routes {#scaling}

How throughput changes as the route table grows.

### Short Routes

<ClientOnly>
  <ScalingChart :data="scalingShort" title="Short routes — scaling by route count" />
</ClientOnly>

### Long Routes

<ClientOnly>
  <ScalingChart :data="scalingLong" title="Long routes — scaling by route count" />
</ClientOnly>

### Mixed Routes

<ClientOnly>
  <ScalingChart :data="scalingMixed" title="Mixed routes — scaling by route count" :labels="['20', '48', '98', '198']" />
</ClientOnly>

::: warning Hono switches routers as the route set grows
Hono's SmartRouter uses RegExpRouter while it can compile the route set, and TrieRouter otherwise. In this run it switched to TrieRouter from 100 long routes and at 198 mixed routes. Hono loses the most throughput as routes are added: 11.8x on mixed routes from the smallest to the largest set, and 7.5x on short routes, about as much as Express (7.3x).
:::

This is a single-round run, and one point is out of line with its neighbours and with the basic benchmark above: plain rou3 at 22 long routes (4,103 ops/ms here, 6,592 in the basic benchmark and 6.3–6.4k at 50–200 routes). Treat single points with caution.

| Router | Scaling behavior (smallest → largest route set) |
|---|---|
| **rou3 (compiled)** | Fastest at every size; drops 3.4x on short routes (most of it between 22 and 50 routes), 1.2x on long, 1.5x on mixed |
| **find-my-way** | Flat on long routes (10.2–10.8k); drops 2.0–2.3x on short and mixed |
| **rou3** | Flat on long routes from 50 routes on (6.3–6.4k); drops 2.7–3.9x on short and mixed |
| **ProstoRouter** | Drops 3.2x on short (mostly between 22 and 50 routes), 1.7x on long, 3.1x on mixed |
| **Hono** | 7.5x on short, 2.2x on long, 11.8x on mixed (the largest drop) |
| **Express** | Far behind at every size; drops 7.3x on short, 1.6x on long, 7.4x on mixed |

At 200 routes ProstoRouter is behind find-my-way and both rou3 variants on all three shapes, and ahead of Hono and Express.

## Feature Comparison

Raw lookup speed is only part of the picture. This is what each router matches, some of it with an option that is off by default:

| Feature | @prostojs/router | find-my-way | Rou3 | Hono |
|---|:---:|:---:|:---:|:---:|
| Parametric routes | ✅ | ✅ | ✅ | ✅ |
| Regex constraints on params | ✅ | ✅ | ✅ | ✅ |
| Multiple wildcards per path | ✅ | ❌ | ❌ | matches, without the values |
| Regex constraints on wildcards | ✅ | ❌ | ❌ | ✅ (`:rest{…}`) |
| Optional parameters | ✅ | ✅ | ✅ | ✅ |
| Case-insensitive matching | ✅ (option) | ✅ (option) | ❌ | ❌ |
| Trailing slash normalization | ✅ (option) | ✅ (option) | ✅ | ✅ (option) |
| URL decoding | ✅ | ✅ | ❌ | ✅ |
| Same-name param arrays | ✅ | ❌ | ❌ | ❌ |

In a full HTTP server, routing is a small part of the per-request cost — see the [HTTP framework benchmark](/benchmarks/wooks-http).

---

*Benchmark source: [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark). Results generated 2026-12-06 on Node.js 26.14 (indicative estimate, single round on a laptop).*
