/**
 * Default number of components a tracking plugin keeps state for.
 * When exceeded, the least recently registered component is evicted.
 */
export const MAX_TRACKED_COMPONENTS = 1000

/**
 * Default number of history records kept per component (or per context).
 */
export const MAX_HISTORY_PER_COMPONENT = 100

/**
 * Sets `key` in `map` and evicts the oldest entries (insertion order) until
 * the map holds at most `max` entries.
 */
export function setBounded<K, V>(map: Map<K, V>, key: K, value: V, max: number): void {
  map.delete(key)
  map.set(key, value)
  while (map.size > max) {
    const oldest = map.keys().next()
    /* c8 ignore next - a map larger than max always has a first key */
    if (oldest.done) break
    map.delete(oldest.value)
  }
}

/**
 * Pushes `item` onto `list` and drops the oldest items so that at most
 * `max` remain.
 */
export function pushBounded<T>(list: T[], item: T, max: number): void {
  list.push(item)
  if (list.length > max) {
    list.splice(0, list.length - max)
  }
}
