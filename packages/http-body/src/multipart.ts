import { HttpError } from '@wooksjs/event-http'
import { Buffer } from 'buffer'
import { randomBytes } from 'crypto'
import { createWriteStream } from 'fs'
import { rename, rm } from 'fs/promises'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'

const MAX_PARTS = 255
const MAX_HEADERS = 16 * 1024 // bytes of one part's header lines
const MAX_BOUNDARY = 70 // characters (RFC 2046); a long one makes the search for it slow
const MAX_TEXT = 1_000_000

/** Limits of a multipart body, besides its total size. */
export interface TPartsLimits {
  /** More bytes than this in one part is a 413. Default: only the total `maxSize` applies. */
  maxPartSize?: number
  /** More parts than this is a 413. Default: 255. */
  maxParts?: number
}

/**
 * One field or file of a request body, read as it arrives: consume it with `stream`, `text()` or
 * `saveTo()`, once, before the next part is asked for.
 */
export class BodyPart {
  constructor(
    /** The form field's name (`''` for a raw body). */
    readonly name: string,
    /**
     * The file name the client sent: `undefined` for a text field, `''` for a file input left empty.
     * Any text, chosen by the client: show it, but never use it as a path.
     */
    readonly filename: string | undefined,
    /** The type the client declared, not checked against the content. */
    readonly contentType: string,
    readonly stream: Readable,
  ) {}

  /** The content as UTF-8 text. More than `maxSize` bytes (default: 1 000 000) is a 413. */
  async text(maxSize = MAX_TEXT): Promise<string> {
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of this.unread()) {
      bytes += (chunk as Buffer).length
      if (bytes > maxSize) {
        throw new HttpError(413, 'Part too large')
      }
      chunks.push(chunk as Buffer)
    }
    return Buffer.concat(chunks).toString()
  }

  /**
   * Writes the content to the file `path` and resolves to its size in bytes. The file appears only
   * when it is complete (an existing one is replaced then): a refused or broken upload leaves
   * nothing behind.
   */
  async saveTo(path: string): Promise<number> {
    const source = this.unread()
    const temp = `${path}.${randomBytes(6).toString('hex')}.part`
    const file = createWriteStream(temp, { flags: 'wx' })
    try {
      await pipeline(source, file)
      await rename(temp, path)
      return file.bytesWritten
    } catch (error) {
      await rm(temp, { force: true })
      throw error
    }
  }

  private unread(): Readable {
    if (this.stream.readableDidRead) {
      throw new Error('This part was already read')
    }
    return this.stream
  }
}

/** The boundary of a `multipart/form-data` content type, or a 400. */
export function boundaryOf(contentType: string): string {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/iu.exec(contentType)
  const boundary = (m?.[1] ?? m?.[2])?.trim()
  if (!boundary) {
    throw new HttpError(400, 'form-data boundary not recognized')
  }
  if (boundary.length > MAX_BOUNDARY) {
    throw new HttpError(400, 'form-data boundary too long')
  }
  return boundary
}

/** Reads the parts of a `multipart/form-data` body from `source` one after the other. */
export async function* readParts(
  source: Readable,
  boundary: string,
  limits: TPartsLimits = {},
): AsyncGenerator<BodyPart> {
  const { maxPartSize = Infinity, maxParts = MAX_PARTS } = limits
  const delimiter = Buffer.from(`\r\n--${boundary}`)
  const input = source[Symbol.asyncIterator]() as AsyncIterator<Buffer>
  // the first delimiter may stand at the very start, without its line break
  let buffer: Buffer = Buffer.from('\r\n')
  const more = async () => {
    const { done, value } = await input.next()
    if (done) {
      throw new HttpError(400, 'Unexpected end of multipart body')
    }
    buffer = buffer.length > 0 ? Buffer.concat([buffer, value]) : value
  }
  /** How much of `data` is surely content: a delimiter may be cut off at its end. */
  const beforeCutDelimiter = (data: Buffer) => {
    const start = data.indexOf('\r', Math.max(0, data.length - delimiter.length + 1))
    return start < 0 ? data.length : start
  }
  /** The next piece of the content before the delimiter; `undefined` once that was reached. */
  const nextPiece = async (): Promise<Buffer | undefined> => {
    for (;;) {
      const end = buffer.indexOf(delimiter)
      const safe = end >= 0 ? end : beforeCutDelimiter(buffer)
      if (safe > 0) {
        const piece = buffer.subarray(0, safe)
        buffer = buffer.subarray(safe)
        return piece
      }
      if (end === 0) {
        buffer = buffer.subarray(delimiter.length)
        return undefined
      }
      await more()
    }
  }
  const skipPart = async () => {
    while (await nextPiece()) {
      // dropped
    }
  }

  try {
    await skipPart() // the preamble
    for (let count = 1; ; count++) {
      while (buffer.length < 2) {
        await more()
      }
      if (buffer[0] === 0x2d && buffer[1] === 0x2d) {
        return // `--`: the last delimiter
      }
      if (count > maxParts) {
        throw new HttpError(413, 'Too many form fields')
      }
      let end = buffer.indexOf('\r\n\r\n')
      while (end < 0) {
        if (buffer.length > MAX_HEADERS) {
          break
        }
        await more()
        end = buffer.indexOf('\r\n\r\n')
      }
      if (end < 0 || end > MAX_HEADERS) {
        throw new HttpError(413, 'Part headers too long')
      }
      const headers = parseHeaders(buffer.subarray(0, end).toString())
      // (keeps the last line break: the delimiter of an empty part begins with it)
      buffer = buffer.subarray(end + 2)
      const part = {
        left: maxPartSize + 2,
        over: false,
        reading: undefined as Promise<unknown> | undefined,
        failed: undefined as Error | undefined,
      }
      let lineBreak = 2 // bytes of the line break kept above
      const read = async (): Promise<Buffer | null> => {
        for (;;) {
          let piece = await nextPiece()
          if (!piece) {
            part.over = true
            return null
          }
          part.left -= piece.length
          if (part.left < 0) {
            throw new HttpError(413, 'Part too large')
          }
          const cut = Math.min(lineBreak, piece.length)
          lineBreak -= cut
          piece = piece.subarray(cut)
          if (piece.length > 0) {
            return piece
          }
        }
      }
      const stream = new Readable({
        read() {
          part.reading = read().then(
            (piece) => void this.push(piece),
            (error: Error) => void this.destroy((part.failed = error)),
          )
        },
      })
      // a part nobody reads must not end the process when the client leaves
      stream.on('error', () => undefined)
      yield new BodyPart(
        headers.name,
        headers.filename,
        headers.contentType ??
          (headers.filename === undefined ? 'text/plain' : 'application/octet-stream'),
        stream,
      )
      await part.reading
      if (part.failed) {
        throw part.failed
      }
      stream.destroy()
      if (!part.over) {
        await skipPart()
      }
    }
  } finally {
    source.destroy()
  }
}

/** `name` and `filename` of the `Content-Disposition` line, and the `Content-Type`. */
function parseHeaders(text: string): { name: string; filename?: string; contentType?: string } {
  let disposition = ''
  let contentType: string | undefined
  for (const line of text.split('\r\n')) {
    const colon = line.indexOf(':')
    const key = line.slice(0, colon).trim().toLowerCase()
    if (key === 'content-disposition') {
      disposition = line.slice(colon + 1)
    } else if (key === 'content-type') {
      contentType = line.slice(colon + 1).trim()
    }
  }
  // one pass over all parameters: a quoted value may itself look like one
  const params = new Map<string, string>()
  for (const [, key, quoted, plain] of disposition.matchAll(
    /;\s*([^=;\s]+)=(?:"((?:\\"|[^"])*)"|([^;]*))/g,
  )) {
    params.set(key.toLowerCase(), unescape(quoted ?? plain.trim()))
  }
  const name = params.get('name')
  if (!/^\s*form-data\s*;/i.test(disposition) || name === undefined) {
    throw new HttpError(400, 'Could not read multipart name')
  }
  return { name, filename: params.get('filename'), contentType }
}

/** Browsers write `"` and line breaks in a name as `%22`, `%0D%0A`. */
function unescape(value: string): string {
  return value
    .replaceAll('\\"', '"')
    .replaceAll('%22', '"')
    .replaceAll(/%0D/gi, '\r')
    .replaceAll(/%0A/gi, '\n')
}
