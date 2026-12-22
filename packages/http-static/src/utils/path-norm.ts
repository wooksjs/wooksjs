import path from 'path'

/** `filePath` inside `baseDir` (relative to the working directory), whether it starts with a slash or not. */
export function normalizePath(filePath: string, baseDir?: string) {
  return path.join(
    baseDir ? path.resolve(baseDir) : filePath.startsWith('/') ? '' : process.cwd(),
    filePath,
  )
}
