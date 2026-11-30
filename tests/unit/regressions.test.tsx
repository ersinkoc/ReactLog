/**
 * Regression tests for defects found during the 1.1.0 hardening pass.
 * Each test failed (or hung) against 1.0.1 and passes after the fix.
 */
import React, { StrictMode, useState } from 'react'
import { render, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  ReactLogProvider,
  useLog,
  useLogMetrics,
  getKernel,
  withLog,
  createKernel,
} from '../../src'
import { panelUI, remoteLogger, renderTimer } from '../../src/plugins'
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
        kernel!.emit({ type: 'update', componentId: 'other', componentName: 'Other', timestamp: Date.now(), reason: 'state', renderCount: i })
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
    event: { type: 'mount', componentId: 'c1', componentName: 'C', timestamp: Date.now(), props: {}, initialState: {} },
    level: 'debug',
    formatted: 'MOUNT C',
    ...overrides,
  } as LogEntry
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
    const plugin = remoteLogger({ endpoint: 'https://x.test/logs', batchSize: 10, batchInterval: 1000 })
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
    const plugin = remoteLogger({ endpoint: 'https://x.test/logs', batchSize: 100, retryAttempts: 1 })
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
      } as UpdateEvent)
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
        kernel.emit({ type: 'mount', componentId: id, componentName: 'Row', timestamp: 1, props: {}, initialState: {} })
        kernel.emit({ type: 'unmount', componentId: id, componentName: 'Row', timestamp: 2, lifetime: 1 })
      }
      for (let i = 0; i < 20_000; i++) {
        kernel.emit({ type: 'update', componentId: 'c19999', componentName: 'Row', timestamp: 3, reason: 'state', renderCount: i })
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
    expect(plugin.api.getChildren('A').includes('B') && plugin.api.getChildren('B').includes('A')).toBe(false)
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
    const Box = ({ children }: { children?: React.ReactNode; data?: unknown }) => <div>{children}</div>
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
