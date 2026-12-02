/**
 * Whether a component name matches a `LogFilter.componentName` pattern.
 *
 * `RegExp.prototype.test` on a global (`g`) or sticky (`y`) pattern starts at
 * the pattern's `lastIndex` and advances it, so reusing such a pattern for
 * many entries would skip every other match. The index is reset first.
 */
export function matchesComponentName(pattern: string | RegExp, name: string): boolean {
  if (pattern instanceof RegExp) {
    pattern.lastIndex = 0
    return pattern.test(name)
  }
  return name === pattern
}
