import type { Plugin, Kernel, LogEntry, RemoteLoggerOptions, RemoteLoggerAPI } from '../../types'
import { safeStringify, matchesComponentName } from '../../utils'
import { withDefaults } from '../../utils/options'
import { callReported } from '../../utils/report'

const MAX_TIMER_DELAY = 2147483647

/**
 * Default options for remote logger
 */
const DEFAULT_RETRY_ATTEMPTS = 3

const DEFAULT_OPTIONS: Omit<RemoteLoggerOptions, 'endpoint'> = {
  method: 'POST',
  headers: undefined,
  batchSize: 10,
  batchInterval: 5000,
  retryAttempts: DEFAULT_RETRY_ATTEMPTS,
  retryDelay: 1000,
  filter: undefined,
  transform: undefined,
  onError: undefined,
  onSuccess: undefined,
  maxBufferSize: 1000,
  flushOnUnload: true,
}

/**
 * Error raised when a batch cannot be turned into a request body
 * (throwing `transform`). Retrying would not help.
 */
class SerializationError extends Error {
  override name = 'SerializationError'
}

/**
 * Creates the remote-logger plugin
 * Sends logs to remote HTTP endpoint
 */
export function remoteLogger(
  userOptions: Partial<RemoteLoggerOptions> & { endpoint: string }
): Plugin & { api: RemoteLoggerAPI } {
  const options: RemoteLoggerOptions = withDefaults<RemoteLoggerOptions>(
    { ...DEFAULT_OPTIONS, endpoint: userOptions.endpoint },
    userOptions
  )
  const maxBuffer = Math.max(1, options.maxBufferSize ?? 1000)
  // A non-negative integer; anything else (NaN, negative, fractional,
  // Infinity) would send nothing or retry forever, so it uses the default.
  const retryAttempts =
    Number.isInteger(options.retryAttempts) && options.retryAttempts >= 0
      ? options.retryAttempts
      : DEFAULT_RETRY_ATTEMPTS

  let pendingLogs: LogEntry[] = []
  let failedLogs: LogEntry[] = []
  let paused = false
  let batchTimer: ReturnType<typeof setTimeout> | null = null
  let unloadListenersAttached = false
  /** Bumped by uninstall(): sends started before it stop retrying. */
  let generation = 0
  /** Pending retry delays, released early by uninstall(). */
  const retryWaits = new Set<() => void>()

  function waitForRetry(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        retryWaits.delete(done)
        resolve()
      }
      const timer = setTimeout(done, ms)
      ;(timer as { unref?: () => void }).unref?.()
      retryWaits.add(done)
    })
  }

  function trim(list: LogEntry[]): void {
    if (list.length > maxBuffer) {
      list.splice(0, list.length - maxBuffer)
    }
  }

  function safeCall<A>(fn: ((arg: A) => void) | undefined, arg: A, label: string): void {
    if (!fn) return
    callReported(`[ReactLog] remote-logger ${label} callback threw:`, () => fn(arg))
  }

  function shouldLog(entry: LogEntry): boolean {
    if (!options.filter) return true

    const filter = options.filter

    if (filter.componentName !== undefined) {
      if (!matchesComponentName(filter.componentName, entry.componentName)) return false
    }

    if (filter.eventType !== undefined) {
      const types = Array.isArray(filter.eventType) ? filter.eventType : [filter.eventType]
      if (!types.includes(entry.event.type)) return false
    }

    if (filter.level !== undefined) {
      const levels = Array.isArray(filter.level) ? filter.level : [filter.level]
      if (!levels.includes(entry.level)) return false
    }

    return true
  }

  /**
   * Builds the request body. Never throws on circular/BigInt values in
   * props or state; a throwing `transform` raises SerializationError.
   */
  function serialize(logs: LogEntry[]): string {
    let payload: unknown[] = logs
    if (options.transform) {
      try {
        payload = logs.map(options.transform)
      } catch (error) {
        const wrapped = new SerializationError(
          `transform threw: ${error instanceof Error ? error.message : String(error)}`
        )
        ;(wrapped as Error & { cause?: unknown }).cause = error
        throw wrapped
      }
    }
    return safeStringify(payload)
  }

  /**
   * Sends a batch with retries. Failed batches are kept for retryFailed()
   * unless `keepFailures` is false. If the plugin is uninstalled meanwhile,
   * the send stops: no further attempts, callbacks or kept failures.
   */
  async function sendLogs(logs: LogEntry[], keepFailures = true): Promise<boolean> {
    const sendGeneration = generation
    let body: string
    try {
      body = serialize(logs)
    } catch (error) {
      // Not retryable and not worth keeping: report and drop.
      safeCall(options.onError, error as Error, 'onError')
      return false
    }

    let lastError: Error = new Error('remote-logger: no attempt made')
    const attempts = Math.max(1, retryAttempts)

    for (let attempt = 1; attempt <= attempts; attempt++) {
      let response: Response
      try {
        response = await fetch(options.endpoint, {
          method: options.method,
          headers: {
            'Content-Type': 'application/json',
            ...options.headers,
          },
          body,
        })
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        response = undefined as unknown as Response
      }
      if (sendGeneration !== generation) return false

      if (response && response.ok) {
        // Outside the retry logic: a throwing callback must not resend
        // a batch the server already accepted.
        safeCall(options.onSuccess, response, 'onSuccess')
        return true
      }
      if (response) {
        lastError = new Error(`HTTP error: ${response.status}`)
      }

      if (attempt < attempts) {
        await waitForRetry(options.retryDelay * attempt)
        if (sendGeneration !== generation) return false
      }
    }

    safeCall(options.onError, lastError, 'onError')
    if (keepFailures) {
      failedLogs.push(...logs)
      trim(failedLogs)
    }
    return false
  }

  async function flushInternal(keepFailures = true): Promise<void> {
    if (pendingLogs.length === 0) return

    const logsToSend = pendingLogs
    pendingLogs = []

    await sendLogs(logsToSend, keepFailures)
  }

  /**
   * Fire-and-forget flush that can never produce an unhandled rejection
   */
  function flushInBackground(keepFailures = true): void {
    /* c8 ignore next - sendLogs handles its own errors; defensive only */
    flushInternal(keepFailures).catch((error: unknown) => {
      console.error('[ReactLog] remote-logger flush failed:', error)
    })
  }

  function clearBatchTimer(): void {
    if (batchTimer) {
      clearTimeout(batchTimer)
      batchTimer = null
    }
  }

  function scheduleBatch(): void {
    if (batchTimer) return
    // Timers clamp delays above 2^31-1 ms (and Infinity) to ~1 ms, which would
    // send every log on its own. Treat those as "no time-based flush": logs go
    // out when a batch is full, on flush() or when the page is hidden.
    if (options.batchInterval > MAX_TIMER_DELAY) return

    batchTimer = setTimeout(() => {
      batchTimer = null
      // Send whatever is pending: batchInterval is the maximum delay for a
      // log entry, not only a check for a full batch.
      flushInBackground()
    }, options.batchInterval)
    // Do not keep a Node.js process (SSR, tests) alive just for logging
    ;(batchTimer as { unref?: () => void }).unref?.()
  }

  function addLog(entry: LogEntry): void {
    if (paused) return
    if (!shouldLog(entry)) return

    pendingLogs.push(entry)
    trim(pendingLogs)

    if (pendingLogs.length >= options.batchSize) {
      clearBatchTimer()
      flushInBackground()
    } else {
      scheduleBatch()
    }
  }

  /**
   * Best-effort delivery while the page is going away. Async fetch is
   * usually cancelled during unload, so use sendBeacon / keepalive.
   */
  function flushForUnload(): void {
    if (pendingLogs.length === 0) return
    const logs = pendingLogs
    let body: string
    try {
      body = serialize(logs)
    } catch (error) {
      pendingLogs = []
      safeCall(options.onError, error as Error, 'onError')
      return
    }

    const nav = typeof navigator !== 'undefined' ? navigator : undefined
    const canBeacon =
      options.method === 'POST' &&
      !options.headers &&
      typeof nav?.sendBeacon === 'function' &&
      typeof Blob !== 'undefined'

    if (canBeacon) {
      try {
        if (nav.sendBeacon(options.endpoint, new Blob([body], { type: 'application/json' }))) {
          pendingLogs = []
          clearBatchTimer()
          return
        }
      } catch {
        // fall through to keepalive fetch
      }
    }

    if (typeof fetch === 'function') {
      pendingLogs = []
      clearBatchTimer()
      try {
        fetch(options.endpoint, {
          method: options.method,
          headers: { 'Content-Type': 'application/json', ...options.headers },
          body,
          keepalive: true,
        }).catch(() => {
          // Page is going away; nothing useful left to do.
        })
      } catch {
        // ignore: best effort during unload
      }
    }
  }

  function onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      flushForUnload()
    }
  }

  function attachUnloadListeners(): void {
    if (!options.flushOnUnload || unloadListenersAttached) return
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
    window.addEventListener('pagehide', flushForUnload)
    document.addEventListener('visibilitychange', onVisibilityChange)
    unloadListenersAttached = true
  }

  function detachUnloadListeners(): void {
    if (!unloadListenersAttached) return
    window.removeEventListener('pagehide', flushForUnload)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    unloadListenersAttached = false
  }

  const api: RemoteLoggerAPI = {
    async flush(): Promise<void> {
      clearBatchTimer()
      await flushInternal()
    },

    pause(): void {
      paused = true
    },

    resume(): void {
      paused = false
    },

    isPaused(): boolean {
      return paused
    },

    getPendingCount(): number {
      return pendingLogs.length
    },

    getFailedCount(): number {
      return failedLogs.length
    },

    async retryFailed(): Promise<void> {
      if (failedLogs.length === 0) return

      const logsToRetry = failedLogs
      failedLogs = []

      // On failure sendLogs puts them back into failedLogs
      await sendLogs(logsToRetry)
    },
  }

  const plugin: Plugin = {
    name: 'remote-logger',
    version: '1.0.0',
    type: 'optional',

    install(_k: Kernel): void {
      attachUnloadListeners()
    },

    uninstall(): void {
      clearBatchTimer()
      detachUnloadListeners()
      // Sends still in flight become no-ops: no more retries, no failed logs.
      generation++
      for (const release of Array.from(retryWaits)) release()
      // Last best-effort delivery of what is pending; a failure is reported
      // through onError but not kept, the plugin is gone.
      if (pendingLogs.length > 0) {
        flushInBackground(false)
      }
      pendingLogs = []
      failedLogs = []
    },

    hooks: {
      onLog(entry: LogEntry): void {
        addLog(entry)
      },
    },

    api: api as unknown as Record<string, unknown>,
  }

  return plugin as Plugin & { api: RemoteLoggerAPI }
}
