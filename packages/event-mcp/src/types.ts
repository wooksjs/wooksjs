import type { ToolAnnotations } from '@modelcontextprotocol/server'
import type { TConsoleBase } from '@prostojs/logger'

/** Configuration options for the MCP adapter. */
export interface TWooksMcpOptions {
  /** The name of the app, as the assistant sees it. */
  name: string
  /** The version of the app. @default '1.0.0' */
  version?: string
  /**
   * A text for the assistant about the whole app. A function runs in the context of the HTTP
   * request, so that the text can depend on the user, and only when a client connects.
   */
  instructions?: string | (() => string | undefined | Promise<string | undefined>)
  /**
   * The web pages that may call the tools, for example `['https://chat.example.com']`. A request
   * with any other `Origin` is refused with 403. Assistants call from their servers and send none.
   *
   * `'*'` allows every page. Only for a server where each call needs a token in the
   * `Authorization` header: a page of a stranger has none. Not with cookies, and not for a server
   * without sign-in on your own computer or network, which any page could then use.
   * @default []
   */
  allowedOrigins?: string[] | '*'
  /**
   * What the assistant reads about an error of a tool or a prompt. Asked first for every error, in the context
   * of the call. For `undefined` the adapter decides: the message of an `McpToolError` or of an
   * `HttpError` below 500, and nothing about any other error, which it writes to the log.
   */
  errorText?: (error: unknown) => string | undefined
  /**
   * Writes an unexpected error of a tool or a prompt to a log of your own, in place of `logger`.
   * `message` says where it happened, for example `Uncaught error in the tool "save"`. By default
   * the whole error is logged: its message can quote private data.
   */
  logError?: (error: unknown, message: string) => void | Promise<void>
  /** Custom logger. */
  logger?: TConsoleBase
}

/** What the assistant learns about a tool, and who can see it. */
export interface TMcpToolOptions {
  /** The name for people. */
  title?: string
  /** What the tool does and when to use it. The assistant chooses a tool by this text. */
  description?: string
  /** JSON Schema of the input. Its root is an object. The adapter does not check the input. */
  inputSchema: object
  /** JSON Schema of the result. Its root is an object. The adapter does not check the result. */
  outputSchema?: object
  /** Hints for the assistant, for example `readOnlyHint` or `destructiveHint`. */
  annotations?: ToolAnnotations
  /** Metadata for the program of the assistant. */
  _meta?: Record<string, unknown>
  /**
   * Whether the user of this request can see and call the tool. Runs in the context of the HTTP
   * request. A tool whose check throws is hidden.
   */
  visible?: () => boolean | Promise<boolean>
  /**
   * Whether the user of this request may call the tool now. Runs in the context of the HTTP
   * request, before the call of a tool that the user can see. An error that it throws answers the
   * request itself: so an `HttpError` 401 or 403 with a `WWW-Authenticate` header asks the user for
   * a login or for one more right, which the result of a tool cannot do.
   */
  authorize?: () => void | Promise<void>
}

/** What a person learns about a prompt, and who can see it. */
export interface TMcpPromptOptions {
  /** The name for people. */
  title?: string
  /** What the prompt is for. A person chooses it by this text. */
  description?: string
  /**
   * Whether the user of this request can see and use the prompt. Runs in the context of the HTTP
   * request. A prompt whose check throws is hidden.
   */
  visible?: () => boolean | Promise<boolean>
}

/** The current call of a tool or a prompt, see {@link useMcpCall}. */
export interface TMcpCall<T = Record<string, unknown>> {
  /** The name of the tool, `''` in a prompt. */
  tool: string
  /** The name of the prompt. Only in a prompt. */
  prompt?: string
  /**
   * The input as the assistant sent it: always an object, but not checked against the schema. Empty
   * in a prompt.
   */
  input: T
  /** The program of the assistant, if it says so: clients of the protocol 2025-11-25 do not. */
  clientInfo?: { name: string; version: string }
  /** Aborted when the client closes the connection before the answer is ready. */
  signal: AbortSignal
  /**
   * Tells the client how far the call is: `progress(3, 10, 'Reading files')`. Each number is
   * larger than the one before. Does nothing when the client did not ask for it.
   */
  progress: (done: number, total?: number, message?: string) => void
}
