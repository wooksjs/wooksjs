import { HttpError } from '@wooksjs/event-http'

/** Additional facts of an {@link McpToolError}. */
export interface TMcpToolErrorOptions {
  /** A code the assistant can rely on, for example `'DAY_FULL'`. It is sent before the message. */
  code?: string
  /** Data that helps the assistant to correct itself. It is sent as JSON after the message. */
  data?: unknown
}

/**
 * An error for the assistant: it reads the message, so it can correct itself or tell the user.
 *
 * @example
 * ```ts
 * throw new McpToolError('The day is full', { code: 'DAY_FULL', data: { next: '2027-01-04' } })
 * ```
 */
export class McpToolError extends Error {
  name = 'McpToolError'

  readonly code?: string

  readonly data?: unknown

  constructor(message: string, options?: TMcpToolErrorOptions) {
    super(message)
    this.code = options?.code
    this.data = options?.data
  }
}

/** The texts for the assistant about an error that is meant for it; `undefined` for any other. */
export function expectedErrorTexts(error: unknown): string[] | undefined {
  if (error instanceof McpToolError) {
    const texts = [withCode(error.message, error.code)]
    if (error.data !== undefined) {
      texts.push(JSON.stringify(error.data))
    }
    return texts
  }
  if (error instanceof HttpError && error.body.statusCode < 500) {
    const { code, message, error: status } = error.body
    return [withCode(message || status, code)]
  }
  return undefined
}

function withCode(message: string, code: string | undefined): string {
  return code ? `${code}: ${message}` : message
}
