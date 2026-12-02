/**
 * JSON.stringify that never throws on the kinds of values React apps commonly
 * put into props and state:
 *
 * - circular references (React elements carry a circular `_owner` fiber in
 *   development, DOM nodes, many class instances) become `"[Circular]"`
 * - `bigint` becomes its decimal string
 * - functions become `"[Function name]"`, symbols their description
 * - `Error` objects keep `name`, `message` and `stack`
 * - DOM nodes become `"[NodeName]"`
 *
 * @param value - Value to serialize
 * @param space - Indentation passed through to JSON.stringify
 */
export function safeStringify(value: unknown, space?: number): string {
  const ancestors: object[] = []

  function replacer(this: unknown, _key: string, val: unknown): unknown {
    if (typeof val === 'bigint') return val.toString()
    if (typeof val === 'function') return `[Function ${val.name || 'anonymous'}]`
    if (typeof val === 'symbol') return val.toString()
    if (val === null || typeof val !== 'object') return val

    // `this` is the object that holds the current key. Pop ancestors that are
    // no longer on the path from the root to the current value.
    while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
      ancestors.pop()
    }
    if (ancestors.includes(val)) return '[Circular]'

    if (val instanceof Error) {
      ancestors.push(val)
      return { name: val.name, message: val.message, stack: val.stack }
    }
    if (
      typeof (val as { nodeType?: unknown }).nodeType === 'number' &&
      typeof (val as { nodeName?: unknown }).nodeName === 'string'
    ) {
      return `[${(val as { nodeName: string }).nodeName}]`
    }

    ancestors.push(val)
    return val
  }

  return JSON.stringify(value, replacer, space) ?? 'null'
}
