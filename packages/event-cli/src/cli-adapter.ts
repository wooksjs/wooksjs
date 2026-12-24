import type { TCliEntry, TCliHelpOptions } from '@prostojs/cli-help'
import { CliHelpRenderer } from '@prostojs/cli-help'
import type { TConsoleBase } from '@prostojs/logger'
import { current } from '@wooksjs/event-core'
import type { EventContextOptions } from '@wooksjs/event-core'
import minimist from 'minimist'
import type { TWooksHandler, TWooksOptions, Wooks } from 'wooks'
import { WooksAdapterBase } from 'wooks'

import { cliKind, flagsKey } from './cli-kind'
import { createCliContext } from './event-cli'
import type { TCliHelpCustom, TCliHelpRenderer } from './types'

/** Shortcut mappings for CLI event methods. */
export const cliShortcuts = {
  cli: 'CLI',
}

/** Configuration options for the WooksCli adapter. */
export interface TWooksCliOptions {
  onError?: (e: Error) => void
  onNotFound?: TWooksHandler
  onUnknownCommand?: (params: string[], raiseError: () => void) => unknown
  logger?: TConsoleBase
  /** Options of every event context, for example a `parent` context. */
  eventOptions?: Partial<EventContextOptions>
  cliHelp?: TCliHelpRenderer | TCliHelpOptions
  router?: TWooksOptions['router']
}

/** Entry definition for registering a CLI command with its handler and help metadata. */
export interface TWooksCliEntry<T> extends Omit<TCliEntry<TWooksHandler<T>>, 'custom' | 'command'> {
  onRegister?: TCliHelpCustom['cb']
  handler: TWooksHandler<T>
}

/** The segments of a command path that take arguments, as they are written: `/show/:id?` → `/:id?`. */
function argSegments(path: string): string {
  return path
    .split('/')
    .filter((segment) => /(?:^|[^\\])[:*]/u.test(segment))
    .map((segment) => `/${segment}`)
    .join('')
}

/** Wooks adapter for building CLI applications with command routing and help generation. */
export class WooksCli extends WooksAdapterBase {
  protected logger: TConsoleBase

  protected cliHelp: TCliHelpRenderer

  constructor(
    protected opts?: TWooksCliOptions,
    wooks?: Wooks | WooksAdapterBase,
  ) {
    super(wooks, opts?.logger, opts?.router)
    this.logger = opts?.logger || this.getLogger(`${__DYE_CYAN_BRIGHT__}[wooks-cli]`)
    this.cliHelp =
      opts?.cliHelp instanceof CliHelpRenderer
        ? opts.cliHelp
        : new CliHelpRenderer<TCliHelpCustom>(opts?.cliHelp)
  }

  /**
   * ### Register CLI Command
   * Command path segments may be separated by / or space.
   *
   * For example the folowing path are interpreted the same:
   * - "command test use:dev :name"
   * - "command/test/use:dev/:name"
   *
   * Where name will become an argument
   *
   * ```js
   * // example without options
   * app.cli('command/:arg', () => 'arg = ' + useRouteParams().params.arg )
   *
   * // example with options
   * app.cli('command/:arg', {
   *   description: 'Description of the command',
   *   options: [{ keys: ['project', 'p'], description: 'Description of the option', value: 'myProject' }],
   *   args: { arg: 'Description of the arg' },
   *   aliases: ['cmd'],  // alias "cmd/:arg" will be registered
   *   examples: [{
   *      description: 'Example of usage with someProject',
   *      cmd: 'argValue -p=someProject',
   *      // will result in help display:
   *      // "# Example of usage with someProject\n" +
   *      // "$ myCli command argValue -p=someProject\n"
   *   }],
   *   handler: () => 'arg = ' + useRouteParams().params.arg
   * })
   * ```
   *
   * @param path command path
   * @param _options handler or options
   *
   * @returns
   */
  public cli<ResType = unknown, ParamsType = Record<string, string | string[]>>(
    path: string,
    _options: TWooksCliEntry<ResType> | TWooksHandler<ResType>,
  ) {
    const options: TWooksCliEntry<ResType> =
      typeof _options === 'function' ? { handler: _options } : _options
    const handler = typeof _options === 'function' ? _options : _options.handler
    const makePath = (s: string) => `/${s.replace(/\s+/gu, '/')}`

    // register handler
    const targetPath = makePath(path)
    const routed = this.on<ResType, ParamsType>('CLI', targetPath, handler)

    if (options.onRegister) {
      options.onRegister(targetPath, 0, routed)
    }
    // register direct aliases
    const args = argSegments(targetPath)
    for (const alias of options.aliases || []) {
      const targetPath = makePath(alias) + args
      this.on<ResType, ParamsType>('CLI', targetPath, handler)
      if (options.onRegister) {
        options.onRegister(targetPath, 1, routed)
      }
    }

    // register helpCli entry
    const command = routed.getStaticPart().replace(/\//gu, ' ').trim()
    const argsHelp: TWooksCliEntry<ResType>['args'] = {
      ...options.args,
    }
    for (const arg of routed.getArgs()) {
      if (!argsHelp[arg]) {
        argsHelp[arg] = ''
      }
    }
    this.cliHelp.addEntry({
      command,
      aliases: options.aliases?.map((alias) => alias.replace(/\\:/gu, ':')), // unescape ":" character
      args: argsHelp,
      description: options.description,
      examples: options.examples,
      options: options.options,
      custom: { handler: options.handler, cb: options.onRegister, args },
    })
    return routed
  }

  protected alreadyComputedAliases = false

  protected computeAliases() {
    if (!this.alreadyComputedAliases) {
      this.alreadyComputedAliases = true
      const aliases = this.cliHelp.getComputedAliases()
      for (const [alias, entry] of Object.entries(aliases)) {
        if (entry.custom) {
          const path = `/${alias.replace(/\s+/gu, '/').replace(/:/gu, '\\:')}${entry.custom.args ?? ''}`
          this.on('CLI', path, entry.custom.handler)
          if (entry.custom.cb) {
            entry.custom.cb(path, 3)
          }
        }
      }
    }
  }

  /**
   * ## run
   * ### Start command processing
   * Triggers command processing
   *
   * By default takes `process.argv.slice(2)` as a command
   *
   * It's possible to replace the command by passing an argument
   *
   * @param _argv optionally overwrite `process.argv.slice(2)` with your `argv` array
   */
  async run(_argv?: string[], _opts?: minimist.Opts) {
    const argv = _argv || process.argv.slice(2)
    // Positional arguments stay as typed: minimist would turn `007` into 7
    const parsedFlags = minimist(argv, {
      ..._opts,
      string: ['_', ...[_opts?.string ?? []].flat()],
    })
    const pathParams = parsedFlags._
    const path = `/${pathParams.map((v) => encodeURI(v).replace(/[/?]/gu, encodeURIComponent)).join('/')}`
    return createCliContext(
      { ...this.getEventContextOptions(), ...this.opts?.eventOptions },
      {
        opts: _opts,
        argv,
        pathParams,
        cliHelp: this.cliHelp,
        command: path.replace(/\//gu, ' ').trim(),
      },
      async () => {
        const ctx = current()
        ctx.set(flagsKey, parsedFlags)
        this.computeAliases()
        const { handlers: foundHandlers, firstStatic } = this.wooks.lookup('CLI', path)
        if (typeof firstStatic === 'string') {
          // overwriting command with firstStatic to properly search for help
          ctx.set(cliKind.keys.command, firstStatic.replace(/\//gu, ' ').trim())
        }
        const handlers = foundHandlers || (this.opts?.onNotFound && [this.opts.onNotFound]) || null
        if (handlers) {
          try {
            for (const handler of handlers) {
              const response = await handler()
              if (typeof response === 'string') {
                console.log(response)
              } else if (Array.isArray(response)) {
                response.forEach((r) => {
                  console.log(typeof r === 'string' ? r : JSON.stringify(r, null, '  '))
                })
              } else if (response instanceof Error) {
                this.onError(response)
                return response
              } else if (response) {
                console.log(JSON.stringify(response, null, '  '))
              }
            }
          } catch (error) {
            this.onError(error as Error)
            return error
          }
        } else {
          try {
            await this.onUnknownCommand(pathParams)
          } catch (error) {
            // `useCommandLookupHelp()` throws its suggestion
            this.onError(error as Error)
            return error
          }
          return new Error('Unknown command')
        }
      },
    )
  }

  protected onError(e: Error) {
    if (this.opts?.onError) {
      this.opts.onError(e)
    } else {
      this.error(e instanceof Error ? e.message : String(e))
      process.exit(1)
    }
  }

  /**
   * Triggers `unknown command` processing and callbacks
   * @param pathParams `string[]` containing command
   */
  onUnknownCommand(pathParams: string[]): unknown {
    const raiseError = () => {
      this.error(`${__DYE_RESET__}Unknown command: ${pathParams.join(' ')}`)
      process.exit(1)
    }
    if (this.opts?.onUnknownCommand) {
      return this.opts.onUnknownCommand(pathParams, raiseError)
    }
    raiseError()
  }

  protected error(e: string | Error) {
    if (typeof e === 'string') {
      console.error(`${__DYE_RED__}ERROR: ${__DYE_RESET__}${e}`)
    } else {
      console.error(`${__DYE_RED__}ERROR: ${__DYE_RESET__}${e.message}`)
    }
  }
}

/**
 * Creates a new WooksCli application instance.
 * @param opts - CLI adapter configuration options
 * @param wooks - Optional existing Wooks or adapter instance to attach to
 * @returns A new WooksCli instance
 * @example
 * ```ts
 * const app = createCliApp()
 * app.cli('greet/:name', () => `Hello, ${useRouteParams().get('name')}!`)
 * app.run()
 * ```
 */
export function createCliApp(opts?: TWooksCliOptions, wooks?: Wooks | WooksAdapterBase) {
  return new WooksCli(opts, wooks)
}
