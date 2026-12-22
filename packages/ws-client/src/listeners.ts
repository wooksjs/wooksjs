/** Adds a listener. Returns its unregister function. */
export function addListener<T>(listeners: Set<{ listener: T }>, listener: T): () => void {
  // An entry of its own, so that the same function can be registered twice
  const entry = { listener }
  listeners.add(entry)
  return () => {
    listeners.delete(entry)
  }
}

/**
 * Calls `fn` for each entry present when the event fired. Listeners may add and remove listeners:
 * one removed meanwhile is skipped, one added meanwhile waits for the next event.
 */
export function eachListener<T>(listeners: Set<T>, fn: (entry: T) => void): void {
  const present = [...listeners]
  for (const entry of present) {
    if (listeners.has(entry)) {
      fn(entry)
    }
  }
}
