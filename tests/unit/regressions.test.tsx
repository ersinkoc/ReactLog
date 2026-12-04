/**
 * Regression tests for defects found during the 1.1.0 hardening pass.
 * Each test failed (or hung) against 1.0.1 and passes after the fix.
 */
import type React from 'react'
import { StrictMode, useState } from 'react'
import { render, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  ReactLogProvider,
  useLog,
  useLogMetrics,
  getKernel,
  withLog,
  createKernel,
  consoleOutput,
} from '../../src'
import {
  panelUI,
  remoteLogger,
  renderTimer,
  errorTracker,
  contextTracker,
  fileExporter,
} from '../../src/plugins'
import type { Kernel, LogEntry, MountEvent, UpdateEvent } from '../../src/types'

function Tracked({ name = 'Tracked' }: { name?: string }) {
  useLog(name)
  return <div>tracked</div>
}

function eventTypes(kernel: Kernel, componentName: string): string[] {
  return kernel
    .getLogs()
    .entries.filter((e) => e.componentName === componentName)
    .map((e) => e.event.type)
}

describe('StrictMode', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('logs exactly one mount and no phantom unmount, then logs the real unmount', async () => {
    vi.useFakeTimers()
    let kernel: Kernel | null = null
    const onReady = vi.fn((k: Kernel) => {
      kernel = k
    })

    function App({ show }: { show: boolean }) {
      return (
        <StrictMode>
          <ReactLogProvider onReady={onReady}>{show ? <Tracked /> : null}</ReactLogProvider>
        </StrictMode>
      )
    }

    const { rerender } = render(<App show />)
    await act(async () => {
      vi.advanceTimersByTime(10)
    })
    expect(kernel).not.toBeNull()
    expect(eventTypes(kernel!, 'Tracked')).toEqual(['mount'])

    rerender(<App show={false} />)
    await act(async () => {
      vi.advanceTimersByTime(10)
    })
    expect(eventTypes(kernel!, 'Tracked')).toEqual(['mount', 'unmount'])
  })

  it('keeps the programmatic API (getKernel) working after the StrictMode effect replay', () => {
    render(
      <StrictMode>
        <ReactLogProvider>
          <Tracked />
        </ReactLogProvider>
      </StrictMode>
    )
    expect(getKernel()).not.toBeNull()
  })

  it('creates a single panel container under StrictMode', () => {
    render(
      <StrictMode>
        <ReactLogProvider plugins={[panelUI()]}>
          <Tracked />
        </ReactLogProvider>
      </StrictMode>
    )
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(1)
  })
})

describe('ReactLogProvider plugin lifecycle', () => {
  it('removes the panel overlay and its listeners when the provider unmounts', () => {
    const { unmount } = render(
      <ReactLogProvider plugins={[panelUI()]}>
        <Tracked />
      </ReactLogProvider>
    )
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(1)
    unmount()
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(0)
  })

  it('does not render the debug overlay when disabled', () => {
    render(
      <ReactLogProvider enabled={false} plugins={[panelUI()]}>
        <Tracked />
      </ReactLogProvider>
    )
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(0)
  })

  it('calls an inline onReady once, not on every re-render', () => {
    const calls: number[] = []
    function App() {
      const [n, setN] = useState(0)
      return (
        <ReactLogProvider onReady={() => calls.push(n)}>
          <button onClick={() => setN((x) => x + 1)}>inc</button>
        </ReactLogProvider>
      )
    }
    const { getByText } = render(<App />)
    fireEvent.click(getByText('inc'))
    fireEvent.click(getByText('inc'))
    expect(calls).toEqual([0])
  })

  it('optional plugins still see the first mount events of children', () => {
    const seen: string[] = []
    const plugin = {
      name: 'spy',
      version: '1.0.0',
      type: 'optional' as const,
      install() {},
      uninstall() {},
      hooks: {
        onMount: (e: MountEvent) => {
          seen.push(e.componentName)
        },
      },
    }
    render(
      <ReactLogProvider plugins={[plugin]}>
        <Tracked name="First" />
      </ReactLogProvider>
    )
    expect(seen).toEqual(['First'])
  })
})

describe('useLogMetrics', () => {
  it('does not re-render its consumer for log entries of other components', async () => {
    let renders = 0
    let kernel: Kernel | null = null
    function MetricsDisplay() {
      renders++
      const m = useLogMetrics('Watched')
      return <div>{m?.renderCount ?? 0}</div>
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Tracked name="Watched" />
        <MetricsDisplay />
      </ReactLogProvider>
    )
    const before = renders
    act(() => {
      for (let i = 0; i < 50; i++) {
        kernel!.emit({
          type: 'update',
          componentId: 'other',
          componentName: 'Other',
          timestamp: Date.now(),
          reason: 'state',
          renderCount: i,
        })
      }
    })
    expect(renders - before).toBe(0)
  })
})

describe('withLog', () => {
  it('includes the initial props in the mount event', () => {
    let kernel: Kernel | null = null
    const Inner = ({ userId }: { userId: number }) => <span>{userId}</span>
    const Logged = withLog(Inner, { name: 'Inner' })
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Logged userId={123} />
      </ReactLogProvider>
    )
    const mount = kernel!.getLogs().entries.find((e) => e.event.type === 'mount')
    expect((mount!.event as MountEvent).props).toEqual({ userId: 123 })
  })
})

function entry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: Math.random().toString(36),
    timestamp: Date.now(),
    componentId: 'c1',
    componentName: 'C',
    event: {
      type: 'mount',
      componentId: 'c1',
      componentName: 'C',
      timestamp: Date.now(),
      props: {},
      initialState: {},
    },
    level: 'debug',
    formatted: 'MOUNT C',
    ...overrides,
  }
}

describe('remoteLogger', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('flushes a partial batch when batchInterval elapses', async () => {
    const plugin = remoteLogger({
      endpoint: 'https://x.test/logs',
      batchSize: 10,
      batchInterval: 1000,
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    plugin.hooks!.onLog!(entry())
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toHaveLength(2)
  })

  it('does not resend a delivered batch when onSuccess throws', async () => {
    const plugin = remoteLogger({
      endpoint: 'https://x.test/logs',
      batchSize: 1,
      retryDelay: 1,
      onSuccess: () => {
        throw new Error('user callback bug')
      },
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    await vi.advanceTimersByTimeAsync(100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not produce an unhandled rejection when transform throws', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    try {
      const onError = vi.fn()
      const plugin = remoteLogger({
        endpoint: 'https://x.test/logs',
        batchSize: 1,
        retryAttempts: 1,
        transform: () => {
          throw new Error('bad transform')
        },
        onError,
      })
      plugin.install(createKernel())
      plugin.hooks!.onLog!(entry())
      await vi.advanceTimersByTimeAsync(10)
      vi.useRealTimers()
      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toEqual([])
      expect(onError).toHaveBeenCalledTimes(1)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('serializes entries whose props contain circular references (e.g. React elements)', async () => {
    const circular: Record<string, unknown> = { a: 1 }
    circular['self'] = circular
    const plugin = remoteLogger({ endpoint: 'https://x.test/logs', batchSize: 1, retryAttempts: 1 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(
      entry({
        event: {
          type: 'mount',
          componentId: 'c1',
          componentName: 'C',
          timestamp: 1,
          props: { circular, big: BigInt(1) },
          initialState: {},
        } as MountEvent,
      })
    )
    await vi.advanceTimersByTimeAsync(10)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(plugin.api.getFailedCount()).toBe(0)
  })

  it('bounds the failed-log buffer when the endpoint is down', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 })
    const plugin = remoteLogger({
      endpoint: 'https://x.test/logs',
      batchSize: 100,
      retryAttempts: 1,
    })
    plugin.install(createKernel())
    for (let i = 0; i < 50_000; i++) plugin.hooks!.onLog!(entry())
    await vi.advanceTimersByTimeAsync(10)
    expect(plugin.api.getFailedCount()).toBeLessThanOrEqual(1000)
  })
})

function lastPanelRoot(): ShadowRoot {
  const hosts = document.querySelectorAll('#reactlog-panel-container')
  return hosts[hosts.length - 1]!.shadowRoot!
}

describe('panelUI', () => {
  beforeEach(() => {
    document.querySelectorAll('#reactlog-panel-container').forEach((n) => n.remove())
  })

  it('keeps keyboard focus in the filter input while typing', () => {
    const plugin = panelUI()
    const kernel = createKernel()
    plugin.install(kernel)
    try {
      const root = lastPanelRoot()
      const input = root.querySelector('input')!
      input.focus()
      input.value = 'a'
      input.dispatchEvent(new Event('input'))
      const after = root.querySelector('input')!
      expect(root.activeElement).toBe(after)
      expect(after.value).toBe('a')
    } finally {
      plugin.uninstall()
    }
  })

  it('renders hostile component names as text, never as markup', () => {
    const plugin = panelUI()
    const kernel = createKernel()
    plugin.install(kernel)
    try {
      kernel.emit({
        type: 'mount',
        componentId: 'x',
        componentName: '<img src=x onerror=alert(1)>',
        timestamp: Date.now(),
        props: {},
        initialState: {},
      })
      const root = lastPanelRoot()
      expect(root.querySelector('img')).toBeNull()
      expect(root.textContent).toContain('<img src=x onerror=alert(1)>')
    } finally {
      plugin.uninstall()
    }
  })
})

describe('renderTimer', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not report the idle time between two updates as render time', () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const plugin = renderTimer()
    const kernel = createKernel()
    kernel.register(plugin)
    const mount: MountEvent = {
      type: 'mount',
      componentId: 'r1',
      componentName: 'Idle',
      timestamp: Date.now(),
      props: {},
      initialState: {},
    }
    kernel.emit(mount)
    vi.advanceTimersByTime(5000) // user idles for 5s, then clicks
    const update: UpdateEvent = {
      type: 'update',
      componentId: 'r1',
      componentName: 'Idle',
      timestamp: Date.now(),
      reason: 'state',
      renderCount: 2,
    }
    kernel.emit(update)
    expect(warn).not.toHaveBeenCalled()
    expect(plugin.api.getRenderTime('r1').max).toBeLessThan(5000)
  })

  it('keeps per-update cost constant (no O(n) recompute over all past renders)', () => {
    const plugin = renderTimer({ warnThreshold: 1e9, errorThreshold: 1e9 })
    plugin.hooks!.onMount!({
      type: 'mount',
      componentId: 'r2',
      componentName: 'Hot',
      timestamp: Date.now(),
      props: {},
      initialState: {},
    })
    const started = performance.now()
    for (let i = 0; i < 50_000; i++) {
      plugin.hooks!.onUpdate!({
        type: 'update',
        componentId: 'r2',
        componentName: 'Hot',
        timestamp: Date.now() - 2,
        reason: 'state',
        renderCount: i,
        renderDuration: 2,
      })
    }
    const elapsed = performance.now() - started
    expect(plugin.api.getRenderTime('r2').count).toBeGreaterThanOrEqual(50_000)
    expect(elapsed).toBeLessThan(1500)
  }, 60_000)
})

describe('core plugin memory', () => {
  it('bounds per-component history and the number of tracked components', () => {
    const kernel = createKernel({ maxLogs: 10 })
    // install core plugins the same way the provider does
    return import('../../src/plugins/core').then(({ installCorePlugins }) => {
      installCorePlugins(kernel)
      for (let i = 0; i < 20_000; i++) {
        const id = `c${i}`
        kernel.emit({
          type: 'mount',
          componentId: id,
          componentName: 'Row',
          timestamp: 1,
          props: {},
          initialState: {},
        })
        kernel.emit({
          type: 'unmount',
          componentId: id,
          componentName: 'Row',
          timestamp: 2,
          lifetime: 1,
        })
      }
      for (let i = 0; i < 20_000; i++) {
        kernel.emit({
          type: 'update',
          componentId: 'c19999',
          componentName: 'Row',
          timestamp: 3,
          reason: 'state',
          renderCount: i,
        })
      }
      const lifecycle = kernel.getPlugin('lifecycle-logger') as unknown as {
        api: { getMountTime(id: string): number | null; getLifecycleHistory(id: string): unknown[] }
      }
      expect(lifecycle.api.getMountTime('c0')).toBeNull()
      expect(lifecycle.api.getLifecycleHistory('c19999').length).toBeLessThanOrEqual(1000)
    })
  })
})

describe('renderChain', () => {
  it('does not hang when two components re-render each other alternately', async () => {
    const { renderChain } = await import('../../src/plugins')
    const plugin = renderChain()
    const mk = (id: string, ts: number): MountEvent => ({
      type: 'mount',
      componentId: id,
      componentName: id,
      timestamp: ts,
      props: {},
      initialState: {},
    })
    const upd = (id: string, ts: number): UpdateEvent => ({
      type: 'update',
      componentId: id,
      componentName: id,
      timestamp: ts,
      reason: 'state',
      renderCount: 2,
    })
    plugin.hooks!.onMount!(mk('A', 1000))
    plugin.hooks!.onMount!(mk('B', 1001)) // B "triggered by" A
    plugin.hooks!.onUpdate!(upd('A', 1002)) // A "triggered by" B -> cycle in 1.0.1
    expect(plugin.api.getRootCause('A')).not.toBeUndefined()
    expect(typeof plugin.api.visualizeChain()).toBe('string')
    expect(
      plugin.api.getChildren('A').includes('B') && plugin.api.getChildren('B').includes('A')
    ).toBe(false)
  })
})

describe('contextTracker', () => {
  it('keeps tracking the configured contexts after uninstall + install', async () => {
    const { contextTracker } = await import('../../src/plugins')
    const plugin = contextTracker({ contexts: ['Theme'], trackAll: false })
    const kernel = createKernel()
    plugin.install(kernel)
    plugin.uninstall()
    plugin.install(kernel)
    plugin.hooks!.onContextChange!({
      type: 'context-change',
      componentId: 'c',
      componentName: 'C',
      timestamp: 1,
      contextName: 'Theme',
      prevValue: 'light',
      nextValue: 'dark',
    })
    expect(plugin.api.getContextValue('c', 'Theme')).toBe('dark')
  })
})

describe('kernel formatting', () => {
  it('does not throw when a tracked value is an invalid Date', () => {
    const kernel = createKernel()
    expect(() =>
      kernel.emit({
        type: 'state-change',
        componentId: 'a',
        componentName: 'A',
        timestamp: 1,
        hookIndex: 0,
        hookType: 'useState',
        prevState: new Date(NaN),
        nextState: 1,
      })
    ).not.toThrow()
  })
})

describe('exportLogs', () => {
  it('exports logs whose props contain React elements / circular objects', async () => {
    const { exportLogs } = await import('../../src')
    const circular: Record<string, unknown> = {}
    circular['self'] = circular
    const Box = ({ children }: { children?: React.ReactNode; data?: unknown }) => (
      <div>{children}</div>
    )
    const Logged = withLog(Box, { name: 'Box' })
    render(
      <ReactLogProvider>
        <Logged data={circular}>
          <span>child</span>
        </Logged>
      </ReactLogProvider>
    )
    const json = exportLogs()
    expect(JSON.parse(json).entries.length).toBeGreaterThan(0)
    expect(json).toContain('[Circular]')
  })
})

describe('foundation gaps (1.2.x audit)', () => {
  const logEntry = (i: number): LogEntry => ({
    id: String(i),
    timestamp: i,
    componentId: 'c',
    componentName: 'C',
    event: { type: 'mount' } as MountEvent,
    level: 'debug',
    formatted: 'x',
  })
  const noKernel = {} as Kernel
  const offline = () => vi.fn(() => Promise.reject(new Error('offline')))

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('remoteLogger: invalid retryAttempts use the default of 3', async () => {
    for (const [retryAttempts, expected] of [
      [0, 1],
      [5, 5],
      [Number.NaN, 3],
      [-1, 3],
      [2.5, 3],
      [Infinity, 3],
    ] as const) {
      const fetchMock = offline()
      vi.stubGlobal('fetch', fetchMock)
      const plugin = remoteLogger({
        endpoint: 'https://example.invalid',
        retryAttempts,
        retryDelay: 0,
        batchSize: 100,
        flushOnUnload: false,
        onError: () => {},
      })
      plugin.install(noKernel)
      plugin.hooks?.onLog?.(logEntry(1))
      await plugin.api.flush()
      expect(fetchMock).toHaveBeenCalledTimes(expected)
      plugin.uninstall()
    }
  })

  it('remoteLogger: a send in flight at uninstall stops retrying and keeps nothing', async () => {
    let rejectFirst!: (error: Error) => void
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          })
      )
      .mockImplementation(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', fetchMock)
    const onError = vi.fn()
    const plugin = remoteLogger({
      endpoint: 'https://example.invalid',
      retryAttempts: 3,
      retryDelay: 0,
      batchSize: 100,
      flushOnUnload: false,
      onError,
    })
    plugin.install(noKernel)
    plugin.hooks?.onLog?.(logEntry(1))
    const flushing = plugin.api.flush()
    plugin.uninstall()
    rejectFirst(new Error('offline'))
    await flushing
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
    expect(plugin.api.getFailedCount()).toBe(0)

    // a long retry delay is released by uninstall instead of keeping a timer
    const slow = offline()
    vi.stubGlobal('fetch', slow)
    const again = remoteLogger({
      endpoint: 'https://example.invalid',
      retryAttempts: 3,
      retryDelay: 600000,
      batchSize: 100,
      flushOnUnload: false,
    })
    again.install(noKernel)
    again.hooks?.onLog?.(logEntry(2))
    const pending = again.api.flush()
    await vi.waitFor(() => expect(slow).toHaveBeenCalledTimes(1))
    again.uninstall()
    await pending
    expect(slow).toHaveBeenCalledTimes(1)
    expect(again.api.getFailedCount()).toBe(0)
  })

  it('remoteLogger: the final flush on uninstall reports a failure but does not keep it', async () => {
    const fetchMock = offline()
    vi.stubGlobal('fetch', fetchMock)
    const onError = vi.fn()
    const plugin = remoteLogger({
      endpoint: 'https://example.invalid',
      retryAttempts: 1,
      batchSize: 100,
      flushOnUnload: false,
      onError,
    })
    plugin.install(noKernel)
    plugin.hooks?.onLog?.(logEntry(1))
    plugin.uninstall()
    plugin.install(noKernel)
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect(plugin.api.getFailedCount()).toBe(0)
    plugin.uninstall()
  })

  it('maxLogs: invalid values fall back to the default and trimming stays active', () => {
    const mount = (i: number): MountEvent => ({
      type: 'mount',
      componentId: `c${i}`,
      componentName: 'C',
      timestamp: i,
      props: {},
      initialState: {},
    })
    for (const maxLogs of [Number.NaN, -5, Infinity]) {
      const kernel = createKernel({ maxLogs })
      for (let i = 0; i < 1100; i++) kernel.emit(mount(i))
      expect(kernel.getOptions().maxLogs).toBe(1000)
      expect(kernel.getLogs().entries).toHaveLength(1000)
      kernel.configure({ maxLogs: 10 })
      kernel.configure({ maxLogs })
      expect(kernel.getOptions().maxLogs).toBe(1000)
    }
    const zero = createKernel({ maxLogs: 0 })
    zero.emit(mount(1))
    expect(zero.getLogs().entries).toHaveLength(0)

    for (const maxLogs of [Number.NaN, 0, -5]) {
      const kernel = createKernel()
      const panel = panelUI({ maxLogs, defaultCollapsed: true })
      kernel.register(panel)
      for (let i = 0; i < 600; i++) kernel.emit(mount(i))
      panel.api.open()
      const host = document.body.lastElementChild!
      const root = (host.shadowRoot ?? host) as ParentNode
      expect(root.querySelectorAll('.reactlog-entry')).toHaveLength(500)
      kernel.destroy()
      document.body.innerHTML = ''
    }
  })
})

describe('options passed as undefined keep their defaults', () => {
  const entry = {
    id: 'l',
    timestamp: 1,
    componentId: 'c',
    componentName: 'C',
    event: { type: 'mount', props: {}, initialState: {} },
    level: 'info',
    formatted: 'MOUNT C',
  } as unknown as LogEntry

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('kernel and console output stay enabled', () => {
    expect(createKernel({ enabled: undefined }).isEnabled()).toBe(true)

    let printed = 0
    vi.spyOn(console, 'groupCollapsed').mockImplementation(() => void printed++)
    vi.spyOn(console, 'log').mockImplementation(() => void printed++)
    vi.spyOn(console, 'groupEnd').mockImplementation(() => {})
    const output = consoleOutput({ enabled: undefined })
    output.api.configure({ enabled: undefined })
    output.hooks?.onLog?.(entry)
    expect(printed).toBeGreaterThan(0)
  })

  it('remote logger keeps POST, so the batch is sent', async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      new Request(url, init) // rejects a GET with a body like a real fetch
      return new Response('', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const onError = vi.fn()
    const plugin = remoteLogger({ endpoint: 'https://logs.invalid/x', method: undefined, onError })
    plugin.install({} as Kernel)
    plugin.hooks?.onLog?.(entry)
    await plugin.api.flush()
    plugin.uninstall()
    vi.unstubAllGlobals()
    expect(onError).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
  })

  it('plugins keep their caps, thresholds and tracking defaults', () => {
    const errors = errorTracker({ maxErrors: undefined })
    errors.install({} as Kernel)
    for (let i = 0; i < 150; i++) {
      errors.hooks?.onError?.({
        componentId: 'c',
        componentName: 'C',
        error: new Error(String(i)),
        errorInfo: { componentStack: '' },
        recovered: false,
        timestamp: i,
      } as never)
    }
    expect(errors.api.getErrorCount()).toBe(100)

    const contexts = contextTracker({ trackAll: undefined })
    contexts.hooks?.onContextChange?.({
      type: 'context-change',
      componentId: 'c',
      componentName: 'C',
      contextName: 'Theme',
      prevValue: 1,
      nextValue: 2,
      timestamp: 1,
    } as never)
    expect(contexts.api.getContextValue('c', 'Theme')).toBe(2)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const timer = renderTimer({ warnThreshold: undefined, errorThreshold: undefined })
    timer.hooks?.onUpdate?.({
      type: 'update',
      componentId: 'c',
      componentName: 'C',
      renderDuration: 500,
      timestamp: 1,
    } as never)
    expect(warn).toHaveBeenCalled()
  })

  it('panel shortcut and JSON metadata keep their defaults', () => {
    const kernel = createKernel()
    const panel = panelUI({ shortcut: undefined })
    const errors: unknown[] = []
    const onError = (e: ErrorEvent) => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    panel.install(kernel)
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'l', ctrlKey: true, shiftKey: true })
    )
    window.removeEventListener('error', onError)
    panel.uninstall()
    expect(errors).toEqual([])

    const exporter = fileExporter({ includeMetadata: undefined })
    exporter.install(kernel)
    let blob: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob
      return 'blob:x'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    exporter.api.exportJSON('x.json')
    expect(blob).toBeDefined()
    return new Promise<void>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => {
        expect(JSON.parse(reader.result as string)).toHaveProperty('metadata')
        kernel.destroy()
        resolve()
      }
      reader.readAsText(blob as Blob)
    })
  })
})

describe('remote logger batchInterval above the timer maximum', () => {
  it('does not send every log after ~1 ms for Infinity', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const entry = { id: 'l', componentName: 'C', event: { type: 'mount' } } as unknown as LogEntry
    const plugin = remoteLogger({
      endpoint: 'https://logs.invalid/x',
      batchSize: 2,
      batchInterval: Infinity,
    })
    plugin.install({} as Kernel)
    plugin.hooks?.onLog?.(entry)
    // Node/browsers clamp Infinity to ~1 ms; a 20 ms timer fires after that.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(fetchMock).not.toHaveBeenCalled()
    plugin.hooks?.onLog?.(entry)
    await plugin.api.flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    plugin.uninstall()
    vi.unstubAllGlobals()
  })
})

// Errors thrown by user callbacks (oxog-standard "Errors from user callbacks")
describe('ReactLogProvider onReady that throws (F12)', () => {
  it('is reported; the app stays mounted and unmounting still uninstalls the plugins', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = new Error('onReady failed')
    const uninstall = vi.fn()
    const view = render(
      <ReactLogProvider
        enabled
        plugins={[
          { name: 'probe', version: '1.0.0', type: 'optional', install: () => {}, uninstall },
        ]}
        onReady={() => {
          throw error
        }}
      >
        <span data-testid="app" />
      </ReactLogProvider>
    )
    expect(view.queryByTestId('app')).not.toBeNull()
    expect(errorSpy).toHaveBeenCalledWith('[ReactLog] onReady callback threw:', error)
    view.unmount()
    expect(uninstall).toHaveBeenCalledTimes(1)
    expect(getKernel()).toBeNull()
    errorSpy.mockRestore()
  })
})

describe('promises returned by handlers, hooks and callbacks that reject (F13)', () => {
  it('are reported with console.error instead of becoming unhandled rejections', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 500 }))
    )
    try {
      const kernel = createKernel({ enabled: true, logLevel: 'debug' })
      // Typed `() => void` like the callbacks: an async function is accepted there
      const fail = (message: string) =>
        (() => Promise.reject(new Error(message))) as unknown as () => void
      kernel.on('mount', fail('handler'))
      kernel.onLog(fail('log handler'))
      kernel.register({
        name: 'hooked',
        version: '1.0.0',
        type: 'optional',
        install: () => {},
        uninstall: () => {},
        hooks: { onMount: fail('hook'), onLog: fail('onLog hook') },
      })
      const remote = remoteLogger({ endpoint: '/logs', retryAttempts: 1, onError: fail('onError') })
      kernel.register(remote)
      kernel.emit({
        type: 'mount',
        componentId: 'c1',
        componentName: 'C',
        timestamp: 1,
        props: {},
        initialState: {},
      } satisfies MountEvent)
      await remote.api.flush()
      await new Promise((resolve) => setTimeout(resolve, 10))

      expect(unhandled).toEqual([])
      const reported = errorSpy.mock.calls.map(([message, error]) => [
        message,
        (error as Error).message,
      ])
      expect(reported).toEqual(
        expect.arrayContaining([
          ['[ReactLog] Event handler error:', 'handler'],
          ['[ReactLog] Log handler error:', 'log handler'],
          ['[ReactLog] Plugin "hooked" hook error:', 'hook'],
          ['[ReactLog] Plugin "hooked" onLog error:', 'onLog hook'],
          ['[ReactLog] remote-logger onError callback threw:', 'onError'],
        ])
      )
      kernel.destroy()
    } finally {
      process.off('unhandledRejection', onUnhandled)
      vi.unstubAllGlobals()
      errorSpy.mockRestore()
    }
  })
})
