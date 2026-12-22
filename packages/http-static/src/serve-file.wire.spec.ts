import { createHttpApp, useRouteParams } from '@wooksjs/event-http'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { headerValues, listenLocal, rawRequest } from '../../../test-utils/raw-http'
import { serveFile } from './serve-file'

let dir: string
let port: number
const app = createHttpApp()
const wildcard = () => useRouteParams<{ '*': string }>().get('*')

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wooks-static-wire-'))
  fs.mkdirSync(path.join(dir, 'docs'))
  fs.writeFileSync(path.join(dir, 'docs/index.html'), 'index')
  fs.writeFileSync(path.join(dir, 'a.txt'), 'hello')
  fs.writeFileSync(path.join(dir, 'empty.txt'), '')
  for (const [name, broken] of [
    ['one', 1],
    ['three', 3],
  ] as const) {
    fs.mkdirSync(path.join(dir, name))
    fs.writeFileSync(path.join(dir, name, 'real.txt'), 'x')
    for (let i = 0; i < broken; i++) {
      fs.symlinkSync(path.join(dir, 'missing'), path.join(dir, name, `broken-${i}`))
    }
  }
  const relative = path.relative(process.cwd(), dir)
  app.get('/list/*', () => serveFile(wildcard(), { baseDir: dir, listDirectory: true }))
  app.get('/relative/*', () => serveFile(`/${wildcard()}`, { baseDir: relative }))
  app.get('/root/*', () => serveFile(path.join(dir, wildcard()), { baseDir: '/' }))
  app.get('/*', () => serveFile(wildcard(), { baseDir: dir, index: 'index.html' }))
  port = await listenLocal(app)
})
afterAll(async () => {
  await app.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('serveFile: redirect to the directory URL', () => {
  it.each([
    ['/docs', '/docs/'],
    ['/docs?v=1', '/docs/?v=1'],
    ['/docs?next=/', '/docs/?next=/'],
    // never another host
    ['//evil.example/..%2fdocs', '/evil.example/..%2fdocs/'],
    ['///evil.example/..%2fdocs?a', '/evil.example/..%2fdocs/?a'],
    ['/\\evil.example/..%2fdocs', '/evil.example/..%2fdocs/'],
  ])('%s -> %s', async (url, location) => {
    const res = await rawRequest(port, 'GET', url)
    expect(res.status).toBe(302)
    expect(headerValues(res, 'location')).toEqual([location])
  })

  it('serves the index of a URL with the slash', async () => {
    expect((await rawRequest(port, 'GET', '/docs/?v=1')).body.toString()).toBe('index')
  })
})

it.each(['one', 'three'])('lists a directory with %s broken link(s)', async (name) => {
  const unhandled = vi.fn()
  process.on('unhandledRejection', unhandled)
  const res = await rawRequest(port, 'GET', `/list/${name}`)
  await new Promise((resolve) => setTimeout(resolve, 20))
  process.off('unhandledRejection', unhandled)
  expect(res.status).toBe(200)
  expect(res.body.toString()).toContain('real.txt')
  expect(res.body.toString()).not.toContain('broken')
  expect(unhandled).not.toHaveBeenCalled()
})

it('serves from a relative baseDir and from the root directory', async () => {
  expect((await rawRequest(port, 'GET', '/relative/a.txt')).body.toString()).toBe('hello')
  expect((await rawRequest(port, 'GET', '/root/a.txt')).body.toString()).toBe('hello')
  expect((await rawRequest(port, 'GET', '/relative/..%2f..%2fetc%2fpasswd')).status).toBe(403)
})

it('serves an empty file', async () => {
  const res = await rawRequest(port, 'GET', '/empty.txt')
  expect(res.status).toBe(200)
  expect(headerValues(res, 'content-length')).toEqual(['0'])
  expect(headerValues(res, 'content-type')).toEqual(['text/plain'])
})

it('sends no more than the announced length of a file that grows meanwhile', async () => {
  const file = path.join(dir, 'log.txt')
  fs.writeFileSync(file, 'start')
  const growing = createHttpApp()
  growing.get('/log', async () => {
    const stream = await serveFile('log.txt', { baseDir: dir })
    fs.appendFileSync(file, ' and more')
    return stream
  })
  const res = await rawRequest(await listenLocal(growing), 'GET', '/log')
  await growing.close()
  expect(headerValues(res, 'content-length')).toEqual(['5'])
  expect(res.body.toString()).toBe('start')
})
