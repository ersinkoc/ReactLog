/**
 * Merges `overrides` onto `defaults`, skipping keys whose value is
 * `undefined`: an option passed explicitly as `undefined` (for example a
 * wrapper forwarding its own optional prop) keeps its default.
 */
export function withDefaults<T extends object>(defaults: T, overrides?: Partial<T>): T {
  const result = { ...defaults }
  if (overrides) {
    for (const key of Object.keys(overrides) as Array<keyof T>) {
      const value = overrides[key]
      if (value !== undefined) {
        result[key] = value
      }
    }
  }
  return result
}
