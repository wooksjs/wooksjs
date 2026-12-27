import { isCallToolResult } from '@modelcontextprotocol/server'
import type { CallToolResult, GetPromptResult } from '@modelcontextprotocol/server'

/** A result that is sent as it is, see {@link mcpResult}. */
export class McpResult {
  constructor(readonly result: CallToolResult) {}
}

/**
 * Returned from a tool, `result` is sent as it is: for images, several texts or links.
 *
 * @example
 * ```ts
 * return mcpResult({ content: [{ type: 'image', data: base64, mimeType: 'image/png' }] })
 * ```
 */
export function mcpResult(result: CallToolResult): McpResult {
  return new McpResult(result)
}

/** The protocol's form of what a handler returned. Throws for a value that cannot be sent. */
export function toCallToolResult(value: unknown): CallToolResult {
  if (value instanceof McpResult) {
    if (!isCallToolResult(value.result)) {
      throw new TypeError('mcpResult() got no valid result of a tool')
    }
    return value.result
  }
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
  const result = textResult([text])
  if (value && typeof value === 'object' && text.startsWith('{')) {
    // an instance of a class by its JSON: a plain object, as it must be
    result.structuredContent = isPlainObject(value) ? value : JSON.parse(text)
  }
  return result
}

/** An object whose JSON has the same keys. (What is inside of it is sent as JSON anyway.) */
function isPlainObject(value: object): value is Record<string, unknown> {
  return (
    Object.getPrototypeOf(value) === Object.prototype &&
    !('toJSON' in value) &&
    // the protocol package refuses a key that is no text
    Object.getOwnPropertySymbols(value).length === 0
  )
}

/** One message of the user with the text that the handler of a prompt returned. */
export function toPromptResult(text: unknown): GetPromptResult {
  if (typeof text !== 'string') {
    throw new TypeError('The handler of a prompt must return a string')
  }
  return { messages: [{ role: 'user', content: { type: 'text', text } }] }
}

export function textResult(texts: string[]): CallToolResult {
  return { content: texts.map((text) => ({ type: 'text' as const, text })) }
}
