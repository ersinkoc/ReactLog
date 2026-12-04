/**
 * Run user code (a handler, hook or callback) where nobody can catch its
 * error: a throw, or a promise it returns that rejects, is reported with
 * `console.error(message, error)` instead of escaping or becoming an
 * unhandled rejection.
 */
export function callReported(message: string, run: () => unknown): void {
  try {
    const result = run()
    if (typeof (result as PromiseLike<unknown> | null | undefined)?.then === 'function') {
      ;(result as PromiseLike<unknown>).then(undefined, (error: unknown) => {
        console.error(message, error)
      })
    }
  } catch (error) {
    console.error(message, error)
  }
}
