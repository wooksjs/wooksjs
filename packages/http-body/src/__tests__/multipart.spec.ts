import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import http from 'http'
import { tmpdir } from 'os'
import path from 'path'
import { Readable } from 'stream'

import { createHttpApp } from '@wooksjs/event-http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { listenLocal } from '../../../../test-utils/raw-http'
import { useBody } from '../body'
import type { BodyPart } from '../multipart'
import { readParts } from '../multipart'

const read = async (parts: AsyncIterable<BodyPart>) => {
  const out: Array<[string, string | undefined, string, string]> = []
  for await (const part of parts) {
    out.push([part.name, part.filename, part.contentType, await part.text()])
  }
  return out
}
const source = (chunks: Array<string | Buffer>) =>
  Readable.from(
    chunks.map((c) => Buffer.from(c)),
    { objectMode: false },
  )
const lines = (...l: string[]) => l.join('\r\n')

describe('readParts', () => {
  it('gives the same parts however the bytes are split', async () => {
    const plain = lines(
      'a preamble',
      '--BND',
      'Content-Disposition: form-data; name="title"',
      '',
      'Ünï\r\n--BN not the delimiter\r\n',
      '--BND',
      'content-disposition: form-data; filename="a %22b%22;c.txt"; name="file"',
      'Content-Type: text/x-test; charset=utf-8',
      '',
      '',
      '--BND',
      'Content-Disposition: form-data; name=plain; filename=x.bin',
      '',
      '\r\n\r\n--',
      '--BND--',
      'an epilogue',
    )
    const parts = [
      ['title', undefined, 'text/plain', 'Ünï\r\n--BN not the delimiter\r\n'],
      ['file', 'a "b";c.txt', 'text/x-test; charset=utf-8', ''],
      ['plain', 'x.bin', 'application/octet-stream', '\r\n\r\n--'],
    ]
    const bytes = Buffer.from(plain)
    for (let i = 0; i <= bytes.length; i++) {
      const split = source([bytes.subarray(0, i), bytes.subarray(i)].filter((c) => c.length > 0))
      expect(await read(readParts(split, 'BND')), `split at ${i}`).toEqual(parts)
    }
    const single = source(Array.from(bytes, (b) => Buffer.from([b])))
    expect(await read(readParts(single, 'BND'))).toEqual(parts)
  })

  it.each([
    ['cut off', '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\nabc', {}, 400],
    ['no parts at all', 'hello', {}, 400],
    ['no name', '--B\r\nContent-Disposition: form-data\r\n\r\nx\r\n--B--', {}, 400],
    ['no form-data', '--B\r\nContent-Type: text/plain\r\n\r\nx\r\n--B--', {}, 400],
    ['long headers', `--B\r\nX: ${'x'.repeat(20_000)}`, {}, 413],
    ['long headers that end', `--B\r\nX: ${'x'.repeat(20_000)}\r\n\r\n`, {}, 413],
    [
      'a large part',
      '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\nabc\r\n--B--',
      { maxPartSize: 2 },
      413,
    ],
    [
      'many parts',
      '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\nx'.concat(
        '\r\n--B\r\nContent-Disposition: form-data; name="b"\r\n\r\nx\r\n--B--',
      ),
      { maxParts: 1 },
      413,
    ],
  ])('refuses %s', async (_name, text, limits, statusCode) => {
    await expect(read(readParts(source([text]), 'B', limits))).rejects.toMatchObject({
      body: { statusCode },
    })
  })

  it('takes a part of exactly `maxPartSize`, and skips what is not read', async () => {
    const field = (name: string, value: string) =>
      `\r\n--B\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}`
    const text = `${field('a', 'abc')}${field('b', 'x'.repeat(200_000))}${field('c', 'end')}\r\n--B--`
    const input = source([text])
    const seen: string[] = []
    for await (const part of readParts(input, 'B', { maxPartSize: 200_000 })) {
      seen.push(part.name === 'b' ? 'skipped' : await part.text())
    }
    expect(seen).toEqual(['abc', 'skipped', 'end'])
    expect(input.destroyed).toBe(true)
  })
})

describe('a part', () => {
  const FIELD = '--B\r\nContent-Disposition: form-data; '
  const only = async (text: string) => {
    const { value } = await readParts(source([text]), 'B').next()
    return value as BodyPart
  }

  it('has the parameters outside of quotes only', async () => {
    const part = await only(`${FIELD}filename="; name=evil"; name="real"\r\n\r\nx\r\n--B--`)
    expect([part.name, part.filename]).toEqual(['real', '; name=evil'])
    const text = await only(`${FIELD}name="q; filename=z"\r\n\r\nx\r\n--B--`)
    expect([text.name, text.filename]).toEqual(['q; filename=z', undefined])
  })

  it('is read as text up to a limit, and once', async () => {
    const value = 'x'.repeat(1_000_001)
    const body = `${FIELD}name="a"\r\n\r\n${value}\r\n--B--`
    await expect((await only(body)).text()).rejects.toMatchObject({ body: { statusCode: 413 } })
    const part = await only(body)
    expect(await part.text(2_000_000)).toBe(value)
    await expect(part.text()).rejects.toThrow('already read')
    await expect(part.saveTo('/nowhere/file')).rejects.toThrow('already read')
  })

  it('that could not be saved leaves the next ones readable', async () => {
    const next = (name: string) => `\r\n${FIELD}name="${name}"; filename="f"\r\n\r\n${name}`
    const seen: string[] = []
    for await (const part of readParts(source([next('a'), next('b'), '\r\n--B--']), 'B')) {
      seen.push(
        part.name === 'a'
          ? await part.saveTo('/no/such/folder/f').then(String, (error) => error.code)
          : await part.text(),
      )
    }
    expect(seen).toEqual(['ENOENT', 'b'])
  })
})

describe('useBody().parts() and file() on a server', () => {
  const app = createHttpApp({ requestLimits: { maxInflated: 1000 } })
  const MB = 1_000_000
  let dir: string
  let port: number
  beforeAll(async () => {
    port = await listenLocal(app)
  })
  afterAll(() => app.close())
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'wooks-upload-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  app.post('/parts', () => read(useBody().parts()))
  app.post('/file', async () => {
    const upload = await useBody().file({ maxSize: 20 * MB, field: 'doc' })
    const bytes = await upload.saveTo(path.join(dir, 'doc'))
    return [upload.name, upload.filename, upload.contentType, bytes]
  })
  app.post('/any', async () => (await useBody().file()).text())
  const send = async (url: string, body: BodyInit, headers?: Record<string, string>) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', body, headers })
    const text = await res.text()
    return [res.status, res.ok && text.startsWith('[') ? JSON.parse(text) : text]
  }

  it('reads the form a browser sends', async () => {
    const form = new FormData()
    form.append('title', 'Ünï "quoted"')
    form.append('doc', new File(['content'], 'ä "b".txt', { type: 'text/plain' }))
    expect(await send('/parts', form)).toEqual([
      201,
      [
        ['title', null, 'text/plain', 'Ünï "quoted"'],
        ['doc', 'ä "b".txt', 'text/plain', 'content'],
      ],
    ])
    expect((await send('/parts', '{}', { 'content-type': 'application/json' }))[0]).toBe(415)
    form.append('big', 'x'.repeat(1000))
    expect((await send('/parts', form))[0]).toBe(413)
  })

  it('saves the one file, sent as a form field or as the body', async () => {
    const content = Buffer.alloc(10 * MB, 'abc\r\n--')
    const form = new FormData()
    form.append('other', new File(['x'], 'other.txt'))
    form.append('doc', new File([content], 'doc.bin'))
    form.append('after', 'not read')
    expect(await send('/file', form)).toEqual([
      201,
      ['doc', 'doc.bin', 'application/octet-stream', content.length],
    ])
    expect(readFileSync(path.join(dir, 'doc')).equals(content)).toBe(true)
    expect(await send('/file', content, { 'content-type': 'image/png' })).toEqual([
      201,
      ['', null, 'image/png', content.length],
    ])
    expect(readdirSync(dir)).toEqual(['doc'])
  })

  it('answers 400 when the form has no such file', async () => {
    const form = new FormData()
    form.append('doc', 'a text field')
    form.append('image', new File(['x'], 'x.png'))
    expect((await send('/file', form))[0]).toBe(400)
    expect(await send('/any', form)).toEqual([201, 'x'])
    // a browser sends a file input left empty as an unnamed, empty file
    const empty = new FormData()
    empty.append('doc', new File([], ''))
    expect((await send('/file', empty))[0]).toBe(400)
  })

  it('answers 400 to a boundary longer than a client may use', async () => {
    const type = (length: number) => ({
      'content-type': `multipart/form-data; boundary=${'b'.repeat(length)}`,
    })
    app.post('/parsed', async () => useBody().parseBody())
    const part = 'Content-Disposition: form-data; name="a"\r\n\r\nx\r\n'
    for (const path of ['/parts', '/parsed']) {
      expect((await send(path, 'x', type(71)))[0]).toBe(400)
      const b = 'b'.repeat(70)
      expect((await send(path, `--${b}\r\n${part}--${b}--\r\n`, type(70)))[0]).toBe(201)
    }
  })

  it('a refused or broken upload leaves no file, and an existing one as it was', async () => {
    writeFileSync(path.join(dir, 'doc'), 'before')
    expect((await send('/file', Buffer.alloc(21 * MB)))[0]).toBe(413)
    await new Promise<void>((resolve) => {
      const req = http.request({ port, path: '/file', method: 'POST' })
      req.on('error', () => resolve())
      req.write(Buffer.alloc(MB))
      setTimeout(() => req.destroy(new Error('gone')), 50)
    })
    await expect.poll(() => readdirSync(dir)).toEqual(['doc'])
    expect(readFileSync(path.join(dir, 'doc'), 'utf8')).toBe('before')
  })
})
