import type { AddressInfo } from 'net'
import { deserialize, serialize } from 'v8'

import { createHttpApp } from '../../../event-http/src'
import { expect, it } from 'vitest'
import { Wooks } from 'wooks'

import { createWsClient } from '../../../ws-client/src'
import { createWsApp, useWsConnection, useWsMessage } from '../index'

it('a binary format works in both directions', async () => {
  const http = createHttpApp({}, new Wooks())
  const ws = createWsApp(http, {
    messageParser: (raw) => deserialize(raw as Buffer),
    messageSerializer: (msg) => serialize(msg),
  })
  http.upgrade('/ws', () => ws.upgrade())
  ws.onMessage('add', '/', () => {
    const { data } = useWsMessage<Map<string, bigint>>()
    useWsConnection().send('added', '/', data.get('n'))
    return data.get('n')! + 1n
  })
  await http.listen(0, '127.0.0.1')
  const { port } = http.getServer()!.address() as AddressInfo

  const client = createWsClient(`ws://127.0.0.1:${port}/ws`, {
    messageParser: (raw) => deserialize(new Uint8Array(raw as ArrayBuffer)),
    messageSerializer: (msg) => new Uint8Array(serialize(msg)),
  })
  const pushed = new Promise((resolve) => client.on('added', '/', ({ data }) => resolve(data)))
  await new Promise<void>((resolve) => client.onOpen(resolve))
  expect(await client.call('add', '/', new Map([['n', 41n]]))).toBe(42n)
  expect(await pushed).toBe(41n)
  client.close()
  await http.close()
})
