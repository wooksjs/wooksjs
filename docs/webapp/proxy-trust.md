# Behind a Proxy

Behind a load balancer, a reverse proxy or a CDN, the connection comes from the proxy and not from the client. Tell the app which proxies to trust, and `getIp()`, `protocol()` and `host()` are those of the client:

```ts
import { createHttpApp, useRequest } from '@wooksjs/event-http'

const app = createHttpApp({ trustProxy: 1 }) // one reverse proxy in front

app.get('/whoami', () => {
  const { getIp, protocol, host } = useRequest()
  return { ip: getIp(), secure: protocol() === 'https', host: host() }
})
```

Proxies pass the address of the client on in a header. A client can send the same header with any address in it, so Wooks reads it only from proxies that you trust. By default it trusts none.

## Which proxies

| `trustProxy` | Trusts |
|---|---|
| `false` (default) | Nobody. The headers are ignored |
| `1`, `2`, … | So many proxies in a row, counted from your app. `1` is a single reverse proxy |
| `['10.0.0.0/8', '192.0.2.7']` | Proxies with these addresses: IPs, ranges, and the names `'loopback'`, `'linklocal'` and `'uniquelocal'`. Also as one string: `'loopback, 10.0.0.0/8'` |
| `{ addresses: '10.0.0.0/8', hops: 1 }` | Proxies with these addresses, but at most so many |
| `(address, hop) => boolean` | Your own rule. `hop` 0 is the one connected to your app. If the function throws, nobody is trusted for this request, `getIp()` is `''`, and the error is logged once |

`'uniquelocal'` stands for the private ranges `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16` and `fc00::/7`. `true` and an address that does not parse throw when the app is created.

Prefer addresses when those of your proxies are stable. A number is right only if every request takes the same way.

IPv4 addresses always have their plain form: `10.0.0.5`, not `::ffff:10.0.0.5`. That goes for the list, the function and `getIp()`.

::: danger
- Count only proxies that every request passes. If the number is higher than that, the client chooses its own address.
- Do not trust a proxy if clients can also reach the app without it, for example through an open port. They could send the same headers.
:::

## Which headers

| `proxyHeaders` | Reads |
|---|---|
| `'x-forwarded'` (default) | `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host` |
| `'forwarded'` | `Forwarded` with `for=`, `proto=`, `host=` (RFC 7239) |

Only one kind is read. If both were, a client could use the kind that your proxies do not manage.

With several proxies and `'x-forwarded'`, let the outermost one set `X-Forwarded-Proto` and `X-Forwarded-Host`, and the inner ones pass them on. If the inner ones write their own, use `'forwarded'`. [How the client is found](./client-address) has the exact rules.

## Clients in the same network

A list of addresses cannot tell a proxy from a client in the same range, for example another service in your private network. Such a client would be trusted like a proxy and could choose its address. Limit the number of proxies too:

```ts
import { createHttpApp } from '@wooksjs/event-http'

// one load balancer; services in the same network call it too
createHttpApp({ trustProxy: { addresses: '10.0.0.0/8', hops: 1 } })
```

Say the service `10.2.3.4` calls the load balancer and sends `X-Forwarded-For: 10.6.6.6`. The app gets `10.6.6.6, 10.2.3.4`. With the list alone, `getIp()` would be the invented `10.6.6.6`. With `hops: 1` it is `10.2.3.4`.

## Behind a CDN

A CDN in front of a load balancer makes two proxies: the CDN adds the address of the visitor, and the load balancer that of the CDN.

```ts
import { createHttpApp } from '@wooksjs/event-http'

createHttpApp({ trustProxy: 2 })
```

::: danger Let only the CDN reach the load balancer
A client that calls the load balancer directly writes the entry that the app takes for the CDN's. Close the way on the network level: allow only the address ranges that the CDN publishes, or let the CDN prove itself with a client certificate.
:::

You can also check the address of the CDN with a function. Load the ranges from the list that the CDN publishes, and keep them current:

```ts
import { compileTrustProxy, createHttpApp } from '@wooksjs/event-http'
import { cdnRanges } from './cdn-ranges.ts'

const isLoadBalancer = compileTrustProxy(['10.0.0.0/16'])!
const isCdn = compileTrustProxy(cdnRanges)!

createHttpApp({
  trustProxy: (address, hop) =>
    (hop === 0 && isLoadBalancer(address, hop)) || (hop === 1 && isCdn(address, hop)),
})
```

Then somebody who goes around the CDN counts as the client and cannot choose an address. Close the way on the network level all the same: all customers of a CDN share its addresses.

CDNs also send the address in a header of their own, such as `CF-Connecting-IP` or `True-Client-IP`. Wooks has no option for these headers, because anybody who reaches your server without the CDN can send them. Use `getIp()`. If you do read such a header, make sure that only the CDN can reach you, and fall back to `getIp()` when it is missing.

## Requests without a connection {#programmatic-fetch}

- `app.fetch()` and `app.request()` [inside a handler](./fetch) take over the client, protocol and host of the request being handled.
- Otherwise the address is unknown. `getIp()` is `''`, protocol and host come from the URL, and nobody is trusted, whatever the list or function says.
- If your runtime knows the address, pass it on as `app.fetch(request, { remoteAddress })`. Then `trustProxy` works as usual: see [Bun and Deno](./custom-server#bun-and-deno).

A number in `trustProxy` applies even when the address is unknown. In such a runtime, use it only if a proxy of yours is always in front.

## Outside a handler

A rate limiter or a logger that has only the request of Node.js can use the same rules:

```ts
import type { IncomingMessage } from 'node:http'
import { compileTrustProxy, resolveForwarded } from '@wooksjs/event-http'

const trust = compileTrustProxy(['10.0.0.0/8'])

export const clientOf = (req: IncomingMessage) => resolveForwarded(req, trust, 'x-forwarded')
// { ip, protocol, host }
```

## Next

- [How the client is found](./client-address)
- [Client IP, protocol and host](./composables/request#client-ip-protocol-and-host): `host()` is chosen by the client
