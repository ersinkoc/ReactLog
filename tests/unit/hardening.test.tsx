/**
 * Behavior tests for code added in the 1.1.0 hardening pass
 * (remote-logger unload delivery, bounded buffers, render-chain eviction,
 * safe serialization, provider plugin lifecycle).
 */
import { StrictMode, useState } from 'react'
import { render, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  ReactLogProvider,
  DebugPanel,
  useLog,
  useAllMetrics,
  useLogMetrics,
  getKernel,
  createKernel,
} from '../../src'
import { panelUI, remoteLogger, renderChain, renderTimer } from '../../src/plugins'
import { safeStringify, setBounded, pushBounded, MAX_TRACKED_COMPONENTS } from '../../src/utils'
import type { Kernel, LogEntry, MountEvent, Plugin, UpdateEvent } from '../../src/types'

function entry(id = 'c1'): LogEntry {
  return {
    id: Math.random().toString(36),
    timestamp: Date.now(),
    componentId: id,
    componentName: 'C',
    event: {
      type: 'mount',
      componentId: id,
      componentName: 'C',
      timestamp: Date.now(),
      props: {},
      initialState: {},
    },
    level: 'debug',
    formatted: 'MOUNT C',
  }
}

describe('safeStringify', () => {
  it('handles circular refs, bigint, functions, symbols, errors and DOM nodes', () => {
    const obj: Record<string, unknown> = {
      n: 1n,
      f: function named() {},
      anon: (() => () => {})(),
      s: Symbol('x'),
    }
    obj['self'] = obj
    obj['err'] = new TypeError('boom')
    obj['node'] = document.createElement('div')
    const parsed = JSON.parse(safeStringify(obj))
    expect(parsed.n).toBe('1')
    expect(parsed.f).toBe('[Function named]')
    expect(parsed.anon).toBe('[Function anonymous]')
    expect(parsed.s).toBe('Symbol(x)')
    expect(parsed.self).toBe('[Circular]')
    expect(parsed.err).toMatchObject({ name: 'TypeError', message: 'boom' })
    expect(parsed.node).toBe('[DIV]')
  })

  it('does not flag shared (non-circular) references as circular', () => {
    const shared = { a: 1 }
    expect(JSON.parse(safeStringify({ x: shared, y: shared, z: [shared] }))).toEqual({
      x: { a: 1 },
      y: { a: 1 },
      z: [{ a: 1 }],
    })
  })

  it('returns "null" for undefined and supports indentation', () => {
    expect(safeStringify(undefined)).toBe('null')
    expect(safeStringify({ a: 1 }, 2)).toBe('{\n  "a": 1\n}')
  })
})

describe('bounded helpers', () => {
  it('setBounded evicts the oldest keys and refreshes re-set keys', () => {
    const m = new Map<string, number>()
    setBounded(m, 'a', 1, 2)
    setBounded(m, 'b', 2, 2)
    setBounded(m, 'a', 3, 2) // a becomes newest
    setBounded(m, 'c', 4, 2) // evicts b
    expect([...m.keys()]).toEqual(['a', 'c'])
  })

  it('pushBounded keeps the newest items', () => {
    const list: number[] = []
    for (let i = 0; i < 5; i++) pushBounded(list, i, 3)
    expect(list).toEqual([2, 3, 4])
  })
})

describe('remoteLogger delivery', () => {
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

  it('sends pending logs with sendBeacon on pagehide and stops listening after uninstall', () => {
    const beacon = vi.fn().mockReturnValue(true)
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon })
    const plugin = remoteLogger({ endpoint: 'https://x.test/logs', batchSize: 50 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon.mock.calls[0]![0]).toBe('https://x.test/logs')
    expect(plugin.api.getPendingCount()).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()

    // nothing pending -> no beacon
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).toHaveBeenCalledTimes(1)

    plugin.uninstall()
    plugin.install(createKernel())
    plugin.uninstall()
    plugin.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).toHaveBeenCalledTimes(1)
  })

  it('falls back to keepalive fetch when custom headers are configured or the beacon is refused', () => {
    const beacon = vi.fn().mockReturnValue(false)
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon })
    const withHeaders = remoteLogger({
      endpoint: 'https://x.test/a',
      batchSize: 50,
      headers: { Authorization: 'x' },
    })
    withHeaders.install(createKernel())
    withHeaders.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      keepalive: true,
      headers: { Authorization: 'x' },
    })
    withHeaders.uninstall()

    const refused = remoteLogger({ endpoint: 'https://x.test/b', batchSize: 50 })
    refused.install(createKernel())
    refused.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    refused.uninstall()
  })

  it('survives a throwing sendBeacon and a rejecting keepalive fetch', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      sendBeacon: () => {
        throw new Error('beacon broken')
      },
    })
    fetchMock.mockRejectedValue(new Error('offline'))
    const plugin = remoteLogger({ endpoint: 'https://x.test/c', batchSize: 50 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    plugin.uninstall()
  })

  it('ignores a synchronously throwing fetch during unload', () => {
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: undefined })
    vi.stubGlobal('fetch', () => {
      throw new Error('sync throw')
    })
    const plugin = remoteLogger({ endpoint: 'https://x.test/d', batchSize: 50 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    expect(() => window.dispatchEvent(new Event('pagehide'))).not.toThrow()
    expect(plugin.api.getPendingCount()).toBe(0)
    plugin.uninstall()
  })

  it('flushes when the document becomes hidden', () => {
    const beacon = vi.fn().mockReturnValue(true)
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon })
    const plugin = remoteLogger({ endpoint: 'https://x.test/e', batchSize: 50 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    const spy = vi.spyOn(document, 'visibilityState', 'get')
    spy.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(beacon).not.toHaveBeenCalled()
    spy.mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(beacon).toHaveBeenCalledTimes(1)
    spy.mockRestore()
    plugin.uninstall()
  })

  it('reports a throwing transform during unload instead of throwing', () => {
    const onError = vi.fn()
    const plugin = remoteLogger({
      endpoint: 'https://x.test/f',
      batchSize: 50,
      transform: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- the transform throws a non-Error on purpose
        throw 'not an Error'
      },
      onError,
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(onError).toHaveBeenCalledTimes(1)
    expect(plugin.api.getPendingCount()).toBe(0)
    plugin.uninstall()
  })

  it('does not register unload listeners when flushOnUnload is false', () => {
    const beacon = vi.fn().mockReturnValue(true)
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon })
    const plugin = remoteLogger({
      endpoint: 'https://x.test/g',
      batchSize: 50,
      flushOnUnload: false,
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).not.toHaveBeenCalled()
    plugin.uninstall()
  })

  it('retries failed batches, then retryFailed() resends them; flush() sends immediately', async () => {
    fetchMock
      .mockRejectedValueOnce('network down')
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValue({ ok: true, status: 200 })
    const onError = vi.fn()
    const plugin = remoteLogger({
      endpoint: 'https://x.test/h',
      batchSize: 50,
      retryAttempts: 2,
      retryDelay: 10,
      onError,
      flushOnUnload: false,
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    const flushed = plugin.api.flush()
    await vi.advanceTimersByTimeAsync(20)
    await flushed
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'HTTP error: 500' }))
    expect(plugin.api.getFailedCount()).toBe(1)

    await plugin.api.retryFailed()
    expect(plugin.api.getFailedCount()).toBe(0)
    await plugin.api.retryFailed() // nothing to do
    expect(fetchMock).toHaveBeenCalledTimes(3)
    plugin.uninstall()
  })

  it('bounds the pending buffer while the batch is not full', () => {
    const plugin = remoteLogger({
      endpoint: 'https://x.test/i',
      batchSize: 10_000,
      maxBufferSize: 5,
      flushOnUnload: false,
    })
    plugin.install(createKernel())
    for (let i = 0; i < 20; i++) plugin.hooks!.onLog!(entry())
    expect(plugin.api.getPendingCount()).toBe(5)
    plugin.uninstall()
  })

  it('does not keep a Node process alive with its batch timer', () => {
    const unref = vi.fn()
    const realSetTimeout = globalThis.setTimeout
    vi.stubGlobal('setTimeout', (fn: () => void, ms: number) => {
      const t = realSetTimeout(fn, ms)
      return Object.assign(t, { unref })
    })
    const plugin = remoteLogger({
      endpoint: 'https://x.test/j',
      batchSize: 10,
      flushOnUnload: false,
    })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry())
    expect(unref).toHaveBeenCalled()
    plugin.uninstall()
  })
})

describe('renderChain bookkeeping', () => {
  const mount = (id: string, ts: number): MountEvent => ({
    type: 'mount',
    componentId: id,
    componentName: id,
    timestamp: ts,
    props: {},
    initialState: {},
  })
  const update = (id: string, ts: number): UpdateEvent => ({
    type: 'update',
    componentId: id,
    componentName: id,
    timestamp: ts,
    reason: 'state',
    renderCount: 2,
  })

  it('re-parents a node and removes it from the old parent', () => {
    const plugin = renderChain()
    plugin.hooks!.onMount!(mount('P1', 1000))
    plugin.hooks!.onMount!(mount('C', 1001)) // C <- P1
    plugin.hooks!.onMount!(mount('P2', 5000))
    plugin.hooks!.onUpdate!(update('C', 5001)) // C <- P2
    expect(plugin.api.getParent('C')).toBe('P2')
    expect(plugin.api.getChildren('P1')).toEqual([])
    expect(plugin.api.getChain('P1')!.triggered).toEqual([])
    expect(plugin.api.getChildren('P2')).toEqual(['C'])
  })

  it('keeps the number of tracked nodes bounded and unlinks evicted ones', () => {
    const plugin = renderChain()
    plugin.hooks!.onMount!(mount('root', 0))
    plugin.hooks!.onMount!(mount('kid', 1)) // kid <- root
    for (let i = 0; i < MAX_TRACKED_COMPONENTS + 10; i++) {
      plugin.hooks!.onMount!(mount(`n${i}`, 10_000 + i * 100))
    }
    expect(plugin.api.getChain('root')).toBeNull()
    expect(plugin.api.getParent('kid')).toBeNull()
    expect(plugin.api.getChain(`n${MAX_TRACKED_COMPONENTS + 9}`)).not.toBeNull()
  })

  it('forgets the last rendered component when it is evicted', () => {
    const plugin = renderChain()
    for (let i = 0; i <= MAX_TRACKED_COMPONENTS; i++) {
      plugin.hooks!.onMount!(mount(`m${i}`, i * 100))
    }
    // m0 was evicted when m1000 was added; m1000 is the last rendered one
    plugin.hooks!.onUpdate!(update('m1', MAX_TRACKED_COMPONENTS * 100 + 1))
    expect(plugin.api.getParent('m1')).toBe(`m${MAX_TRACKED_COMPONENTS}`)
  })
})

describe('renderTimer durations', () => {
  it('uses renderDuration from useLog and ignores invalid values', () => {
    const plugin = renderTimer({ warnThreshold: 1e9, errorThreshold: 1e9 })
    plugin.hooks!.onMount!({
      ...({
        type: 'mount',
        componentId: 'a',
        componentName: 'A',
        timestamp: Date.now(),
        props: {},
        initialState: {},
      } as MountEvent),
      renderDuration: 3,
    })
    plugin.hooks!.onUpdate!({
      type: 'update',
      componentId: 'a',
      componentName: 'A',
      timestamp: 0,
      reason: 'state',
      renderCount: 2,
      renderDuration: 5,
    })
    plugin.hooks!.onUpdate!({
      type: 'update',
      componentId: 'a',
      componentName: 'A',
      timestamp: 0,
      reason: 'state',
      renderCount: 3,
      renderDuration: Number.NaN,
    })
    plugin.hooks!.onUpdate!({
      type: 'update',
      componentId: 'a',
      componentName: 'A',
      timestamp: 0,
      reason: 'state',
      renderCount: 4,
    })
    expect(plugin.api.getRenderTime('a')).toEqual({
      count: 2,
      total: 8,
      average: 4,
      min: 3,
      max: 5,
      last: 5,
    })
  })

  it('times real renders through useLog', () => {
    const timer = renderTimer({ warnThreshold: 1e9, errorThreshold: 1e9 })
    let kernel: Kernel | null = null
    function Comp() {
      const [n, setN] = useState(0)
      useLog('Comp')
      return <button onClick={() => setN(n + 1)}>{n}</button>
    }
    const { getByRole } = render(
      <ReactLogProvider plugins={[timer]} onReady={(k) => (kernel = k)}>
        <Comp />
      </ReactLogProvider>
    )
    fireEvent.click(getByRole('button'))
    const update = kernel!.getLogs().entries.find((e) => e.event.type === 'update')!
    expect(typeof (update.event as UpdateEvent).renderDuration).toBe('number')
  })
})

describe('provider plugin lifecycle', () => {
  it('installs plugins when enabled flips to true and removes them when it flips back', () => {
    function App({ on }: { on: boolean }) {
      return (
        <ReactLogProvider enabled={on} plugins={[panelUI()]}>
          <div />
        </ReactLogProvider>
      )
    }
    const { rerender, unmount } = render(<App on={false} />)
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(0)
    rerender(<App on />)
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(1)
    expect(getKernel()?.isEnabled()).toBe(true)
    rerender(<App on={false} />)
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(0)
    unmount()
    expect(getKernel()).toBeNull()
  })

  it('reports a plugin that fails to register instead of crashing the app', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const clash: Plugin = {
      name: 'lifecycle-logger',
      version: '1',
      type: 'optional',
      install() {},
      uninstall() {},
    }
    render(
      <ReactLogProvider plugins={[clash]}>
        <div />
      </ReactLogProvider>
    )
    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining('Failed to register plugin "lifecycle-logger"'),
      expect.any(Error)
    )
    errors.mockRestore()
  })

  it('DebugPanel defers to the panelUI plugin once the provider installed it', () => {
    const { container } = render(
      <ReactLogProvider plugins={[panelUI()]}>
        <DebugPanel />
      </ReactLogProvider>
    )
    // the fallback UI is not rendered next to the plugin panel
    expect(container.textContent).not.toContain('ReactLog')
    expect(document.querySelectorAll('#reactlog-panel-container').length).toBe(1)
  })

  it('StrictMode: update events are counted once per commit', () => {
    let kernel: Kernel | null = null
    function Comp() {
      const [n, setN] = useState(0)
      const { renderCount } = useLog('Strict')
      return <button onClick={() => setN(n + 1)}>{renderCount}</button>
    }
    const { getByRole } = render(
      <StrictMode>
        <ReactLogProvider onReady={(k) => (kernel = k)}>
          <Comp />
        </ReactLogProvider>
      </StrictMode>
    )
    expect(getByRole('button').textContent).toBe('1')
    fireEvent.click(getByRole('button'))
    fireEvent.click(getByRole('button'))
    const updates = kernel!.getLogs().entries.filter((e) => e.event.type === 'update')
    expect(updates.map((e) => (e.event as UpdateEvent).renderCount)).toEqual([2, 3])
    expect(getByRole('button').textContent).toBe('3')
  })
})

describe('useLog props option', () => {
  it('emits props-change for changed props and respects trackProps: false', () => {
    let kernel: Kernel | null = null
    function Child({ v, track }: { v: number; track: boolean }) {
      useLog(track ? 'Tracked' : 'Untracked', { props: { v }, trackProps: track })
      return null
    }
    function App() {
      const [v, setV] = useState(1)
      return (
        <ReactLogProvider onReady={(k) => (kernel = k)}>
          <button onClick={() => setV(v + 1)}>inc</button>
          <Child v={v} track />
          <Child v={v} track={false} />
        </ReactLogProvider>
      )
    }
    const { getByText } = render(<App />)
    fireEvent.click(getByText('inc'))
    const changes = kernel!.getLogs().entries.filter((e) => e.event.type === 'props-change')
    expect(changes.map((e) => e.componentName)).toEqual(['Tracked'])
    const mounts = kernel!.getLogs().entries.filter((e) => e.event.type === 'mount')
    expect(mounts.map((e) => (e.event as MountEvent).props)).toEqual([{ v: 1 }, {}])
  })
})

describe('useAllMetrics', () => {
  it('keeps the same array when nothing relevant changed', () => {
    let kernel: Kernel | null = null
    const seen: unknown[] = []
    function All() {
      seen.push(useAllMetrics())
      return null
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <All />
      </ReactLogProvider>
    )
    act(() => {
      kernel!.emit({
        type: 'mount',
        componentId: 'x',
        componentName: 'X',
        timestamp: 1,
        props: {},
        initialState: {},
      })
    })
    const afterMount = seen.length
    act(() => {
      kernel!.addLog({ ...entry('x'), event: { type: 'log' } as unknown as LogEntry['event'] })
    })
    expect(seen.length).toBe(afterMount)
  })
})

describe('branch coverage for hardened paths', () => {
  it('renderTimer returns zeros for unknown components', () => {
    const plugin = renderTimer()
    expect(plugin.api.getAverageRenderTime('nope')).toBe(0)
    expect(plugin.api.getTotalRenderTime('nope')).toBe(0)
    expect(plugin.api.getRenderTime('nope').count).toBe(0)
  })

  it('renderChain visualizes a tree with several children', () => {
    const plugin = renderChain()
    const mount = (id: string, ts: number): MountEvent => ({
      type: 'mount',
      componentId: id,
      componentName: id,
      timestamp: ts,
      props: {},
      initialState: {},
    })
    const update = (id: string, ts: number): UpdateEvent => ({
      type: 'update',
      componentId: id,
      componentName: id,
      timestamp: ts,
      reason: 'state',
      renderCount: 2,
    })
    plugin.hooks!.onMount!(mount('Root', 1000))
    plugin.hooks!.onMount!(mount('A', 1001)) // A <- Root
    plugin.hooks!.onMount!(mount('A1', 1002)) // A1 <- A
    plugin.hooks!.onUpdate!(update('Root', 2000))
    plugin.hooks!.onMount!(mount('B', 2001)) // B <- Root
    plugin.hooks!.onMount!(mount('Other', 9000))
    const text = plugin.api.visualizeChain()
    expect(text).toContain('Root')
    expect(text).toContain('├─ A')
    expect(text).toContain('│  └─ A1')
    expect(text).toContain('└─ B')
    expect(plugin.api.getRootCause('A1')).toBe('Root')
  })

  it('useLogMetrics returns null outside a provider and when logs are cleared', () => {
    let value: unknown = 'unset'
    function M() {
      value = useLogMetrics('Nothing')
      return null
    }
    render(<M />)
    expect(value).toBeNull()

    let kernel: Kernel | null = null
    function N() {
      value = useLogMetrics('Gone')
      return null
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <N />
      </ReactLogProvider>
    )
    act(() => {
      kernel!.emit({
        type: 'mount',
        componentId: 'g',
        componentName: 'Gone',
        timestamp: 1,
        props: {},
        initialState: {},
      })
    })
    expect(value).not.toBeNull()
    act(() => {
      kernel!.clearLogs()
      kernel!.emit({
        type: 'update',
        componentId: 'zz',
        componentName: 'Gone',
        timestamp: 1,
        reason: 'state',
        renderCount: 2,
      })
    })
    expect((value as { updateCount: number }).updateCount).toBe(1)
  })

  it('useLog does not emit updates while the kernel is disabled', () => {
    let kernel: Kernel | null = null
    function C() {
      const [n, setN] = useState(0)
      useLog('Quiet')
      return <button onClick={() => setN(n + 1)}>{n}</button>
    }
    const { getByRole } = render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <C />
      </ReactLogProvider>
    )
    kernel!.disable()
    fireEvent.click(getByRole('button'))
    kernel!.enable()
    expect(kernel!.getLogs().entries.filter((e) => e.event.type === 'update')).toHaveLength(0)
  })
})
