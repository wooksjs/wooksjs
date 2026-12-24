# How the Client Is Found

This page has the exact rules behind [`trustProxy`](./proxy-trust). You need it when `getIp()` gives an address that you did not expect, or none.

## The address

Each proxy adds the address it was called from at the right end of the header. Wooks starts with the connection itself and then reads the header from the right. For `trustProxy: 2` and the header `6.6.6.6, 203.0.113.9, 198.51.100.7`:

```
connection from      10.0.0.1       the load balancer   trusted
X-Forwarded-For  ┌─  198.51.100.7   the CDN             trusted
(read from the   │   203.0.113.9    the client          ← getIp()
right end)       └─  6.6.6.6        written by the client, never reached
```

It goes on as long as the address is trusted. The first address that is not trusted is the client. What the client itself wrote stands further to the left.

| Case | `getIp()` |
|---|---|
| All addresses are trusted | the leftmost one |
| A trusted proxy sends no header, or one with only empty entries in `Forwarded` | the address of that proxy: a call from inside your network |
| An entry of a trusted proxy is empty, malformed, no address, or has no `for=` | `''`, the client is unknown |
| `Forwarded` with `for=unknown` or a hidden name such as `for=_a1` | that text, as it is |

An unknown client is never replaced by the address of a proxy. If you limit requests per address, decide what to do with `''`.

If the proxy that is connected to your app writes a malformed entry, `getIp()` is `''` for all of its clients, and a warning is logged once. Correct the configuration of the proxy.

## Protocol and host

| `proxyHeaders` | Taken from |
|---|---|
| `'x-forwarded'` | the last entry of `X-Forwarded-Proto` and `X-Forwarded-Host`, if the proxy connected to your app is trusted |
| `'forwarded'` | the outermost trusted entry that has `proto=` or `host=` |

Otherwise the connection decides (`https` with TLS) and the `Host` header. A protocol other than `http` and `https` is ignored, and so is a malformed host in these headers. If the `Host` header itself is malformed, `host()` is `''`.

## The `Forwarded` header

- It is read from the right, so nothing that a client puts in front, such as an open quote or an extra comma, can move the entries of your proxies.
- Each entry must follow RFC 7239: `for`, `proto` and `host` at most once, special characters in quotes.
- One exception, because many proxies write it so: `for=` may hold an address without quotes or brackets, such as `for=192.0.2.43:4711`, `for=2001:db8::1` or `for="2001:db8::1"`.

::: warning If your proxy writes `host=`
It must escape the `Host` header of the client, or leave `host` out. A `Host` with a quote in it, copied as it is, lets the client end the text and add an entry of its own.
:::

## Next

- [Behind a proxy](./proxy-trust)
