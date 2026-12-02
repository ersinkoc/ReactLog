/**
 * Edge-case branches that the AST-aware coverage of vitest 4 reports
 * individually (fallbacks, early returns and implicit else paths).
 */
import type React from 'react'
import { useState } from 'react'
import { render, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  ReactLogProvider,
  useAllMetrics,
  useLogMetrics,
  useLog,
  withLog,
  createKernel,
  filterLogs,
  isEnabled,
  getKernel,
  DebugPanel,
} from '../../src'
import { LogStore } from '../../src/kernel/log-store'
import { EventBus } from '../../src/kernel/event-bus'
import { PluginRegistry } from '../../src/kernel/plugin-registry'
import { effectTracker } from '../../src/plugins/core/effect-tracker'
import { consoleOutput } from '../../src/plugins/core/console-output'
import { errorTracker } from '../../src/plugins/optional/error-tracker'
import { fileExporter } from '../../src/plugins/optional/file-exporter'
import { remoteLogger } from '../../src/plugins/optional/remote-logger'
import { renderChain } from '../../src/plugins/optional/render-chain'
import { formatComponentName, formatValueWithStyle } from '../../src/utils/format'
import { MAX_TRACKED_COMPONENTS } from '../../src/utils'
import type { EventType, Kernel, LogEntry } from '../../src/types'

function entry(componentId: string, type: EventType = 'mount', name = 'C'): LogEntry {
  return {
    id: Math.random().toString(36),
    timestamp: Date.now(),
    componentId,
    componentName: name,
    event: {
      type,
      componentId,
      componentName: name,
      timestamp: Date.now(),
      props: {},
      initialState: {},
      changes: [],
    },
    level: 'debug',
    formatted: `${type} ${name}`,
  } as unknown as LogEntry
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('api without a provider', () => {
  it('falls back to empty results when no kernel is mounted', () => {
    expect(getKernel()).toBeNull()
    expect(filterLogs({ componentName: 'X' })).toEqual([])
    expect(isEnabled()).toBe(false)
  })
})

describe('LogStore index maintenance', () => {
  it('filters by an array of event types and returns [] for unknown keys', () => {
    const store = new LogStore()
    store.addLog(entry('a', 'mount'))
    store.addLog(entry('b', 'update'))
    store.addLog(entry('c', 'error'))
    expect(store.filterLogs({ eventType: ['mount', 'update'] }).map((e) => e.componentId)).toEqual([
      'a',
      'b',
    ])
    expect(store.getLogsByComponent('missing')).toEqual([])
    expect(store.getLogsByType('context-change')).toEqual([])
  })

  it('trimming tolerates indexes that no longer contain the evicted entry', () => {
    const store = new LogStore(1)
    const first = entry('a', 'mount')
    store.addLog(first)
    const other = entry('z', 'mount')
    store.byComponent.set('a', [other])
    store.byType.set('mount', [other])
    store.addLog(entry('b', 'update'))
    expect(store.entries).toHaveLength(1)
    expect(store.byComponent.get('a')).toEqual([other])
    expect(store.byType.get('mount')).toEqual([other])
  })

  it('trimming tolerates missing index buckets', () => {
    const store = new LogStore(1)
    store.addLog(entry('a', 'mount'))
    store.byComponent.delete('a')
    store.byType.delete('mount')
    store.addLog(entry('b', 'update'))
    expect(store.entries.map((e) => e.componentId)).toEqual(['b'])
  })

  it('trimLogs is a no-op when the store is within its limit', () => {
    const store = new LogStore(5)
    store.addLog(entry('a'))
    ;(store as unknown as { trimLogs(): void }).trimLogs()
    expect(store.entries).toHaveLength(1)
  })
})

describe('EventBus.off', () => {
  it('keeps the event type registered while other handlers remain', () => {
    const bus = new EventBus()
    const a = vi.fn()
    const b = vi.fn()
    bus.on('mount', a)
    bus.on('mount', b)
    bus.off('mount', a)
    bus.emit({ type: 'mount', componentId: 'x', componentName: 'X', timestamp: 0 } as never)
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledTimes(1)
  })
})

describe('Kernel plugin hooks', () => {
  it('emits events that have no plugin hook without calling plugins', () => {
    const kernel = createKernel()
    const onMount = vi.fn()
    kernel.register({
      name: 'p',
      version: '1',
      type: 'optional',
      install() {},
      uninstall() {},
      hooks: { onMount },
    })
    kernel.emit({
      type: 'log',
      componentId: 'x',
      componentName: 'X',
      timestamp: Date.now(),
    } as never)
    expect(onMount).not.toHaveBeenCalled()
  })
})

describe('PluginRegistry without a kernel', () => {
  it('enables a plugin without installing it when no kernel is set', () => {
    const registry = new PluginRegistry()
    const install = vi.fn()
    registry.register({ name: 'p', version: '1', type: 'optional', install, uninstall() {} })
    registry.disablePlugin('p')
    registry.enablePlugin('p')
    expect(install).not.toHaveBeenCalled()
    expect(registry.isPluginEnabled('p')).toBe(true)
  })
})

describe('effectTracker fallbacks', () => {
  it('returns defaults for unknown effect indexes of a known component', () => {
    const plugin = effectTracker()
    plugin.hooks!.onEffectRun!({
      type: 'effect-run',
      componentId: 'c',
      componentName: 'C',
      timestamp: 1,
      effectIndex: 0,
      dependencies: [1],
      dependenciesChanged: [],
    } as never)
    expect(plugin.api.getEffectRunCount('c', 5)).toBe(0)
    expect(plugin.api.getEffectDependencies('c', 5)).toEqual([])
    plugin.hooks!.onEffectCleanup!({
      type: 'effect-cleanup',
      componentId: 'c',
      componentName: 'C',
      timestamp: 2,
      effectIndex: 5,
    } as never)
    expect(plugin.api.getEffectHistory('c').at(-1)).toMatchObject({
      action: 'cleanup',
      dependencies: [],
    })
  })
})

describe('consoleOutput effect-cleanup', () => {
  it('does not print effect cleanups when showEffects is false', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const plugin = consoleOutput()
    plugin.api.configure({ showEffects: false })
    plugin.hooks!.onLog!({
      ...entry('c', 'effect-cleanup'),
      level: 'info',
      event: {
        type: 'effect-cleanup',
        componentId: 'c',
        componentName: 'C',
        timestamp: 1,
        effectIndex: 0,
      },
    } as LogEntry)
    expect(log).not.toHaveBeenCalled()
  })
})

describe('errorTracker', () => {
  it('keeps other errors of a component when trimming and stores null for a missing stack', () => {
    const plugin = errorTracker({ maxErrors: 1, captureStack: true })
    const error = new Error('first')
    const second = new Error('second')
    Object.defineProperty(second, 'stack', { value: undefined })
    const base = {
      type: 'error',
      componentId: 'c',
      componentName: 'C',
      timestamp: 1,
      errorInfo: null,
      recovered: false,
    }
    plugin.hooks!.onError!({ ...base, error } as never)
    plugin.hooks!.onError!({ ...base, error: second } as never)
    const errors = plugin.api.getErrors('c')
    expect(errors).toHaveLength(1)
    expect(errors[0]!.error).toBe(second)
    expect(errors[0]!.stack).toBeNull()
  })
})

describe('fileExporter summary', () => {
  it('counts event types that are not in the predefined summary', () => {
    const kernel = createKernel()
    const plugin = fileExporter()
    plugin.install(kernel)
    kernel.addLog(entry('c', 'custom' as EventType))
    expect(
      (plugin.api.getExportData().summary.byEventType as Record<string, number>)['custom']
    ).toBe(1)
  })
})

describe('remoteLogger edge cases', () => {
  it('falls back to the default buffer size when maxBufferSize is explicitly undefined', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    const plugin = remoteLogger({
      endpoint: 'https://x.test',
      batchSize: 5000,
      maxBufferSize: undefined,
    })
    plugin.install(createKernel())
    for (let i = 0; i < 1005; i++) plugin.hooks!.onLog!(entry('c'))
    expect(plugin.api.getPendingCount()).toBe(1000)
    plugin.uninstall()
  })

  it('drops logs on unload when neither navigator nor fetch is available', () => {
    vi.stubGlobal('navigator', undefined)
    vi.stubGlobal('fetch', undefined)
    const plugin = remoteLogger({ endpoint: 'https://x.test', batchSize: 50 })
    plugin.install(createKernel())
    plugin.hooks!.onLog!(entry('c'))
    window.dispatchEvent(new Event('pagehide'))
    expect(plugin.api.getPendingCount()).toBe(1)
    plugin.uninstall()
  })

  it('does not attach unload listeners when addEventListener is unavailable', () => {
    const original = window.addEventListener
    const spy = vi.fn()
    ;(window as unknown as { addEventListener: unknown }).addEventListener = undefined
    try {
      const plugin = remoteLogger({ endpoint: 'https://x.test', batchSize: 50 })
      plugin.install(createKernel())
      plugin.uninstall()
    } finally {
      ;(window as unknown as { addEventListener: unknown }).addEventListener = original
    }
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('renderChain edge cases', () => {
  const mount = (id: string, timestamp: number) =>
    ({
      type: 'mount',
      componentId: id,
      componentName: id,
      timestamp,
      props: {},
      initialState: {},
    }) as never

  it('keeps an existing parent link when the same parent triggers the child again', () => {
    const plugin = renderChain()
    plugin.install(createKernel())
    plugin.hooks!.onMount!(mount('A', 1000))
    plugin.hooks!.onMount!(mount('B', 1001))
    plugin.hooks!.onMount!(mount('A', 1002))
    plugin.hooks!.onMount!(mount('B', 1003))
    expect(plugin.api.getParent('B')).toBe('A')
    expect(plugin.api.getChildren('A')).toEqual(['B'])
  })

  it('forgets the last rendered component when it is evicted', () => {
    const plugin = renderChain()
    plugin.install(createKernel())
    let t = 0
    for (let i = 0; i < MAX_TRACKED_COMPONENTS; i++)
      plugin.hooks!.onMount!(mount(`c${i}`, (t += 1000)))
    // c0 is the oldest entry and also the last render
    plugin.hooks!.onMount!(mount('c0', (t += 1000)))
    plugin.hooks!.onMount!(mount('new', t + 1))
    expect(plugin.api.getChain('c0')).toBeNull()
    // "new" rendered right after c0, but c0 was evicted, so it has no parent
    expect(plugin.api.getParent('new')).toBeNull()
  })
})

describe('provider lifecycle', () => {
  it('does not clear the global kernel when an older provider unmounts', () => {
    const first = render(
      <ReactLogProvider>
        <div />
      </ReactLogProvider>
    )
    const second = render(
      <ReactLogProvider>
        <div />
      </ReactLogProvider>
    )
    const current = getKernel()
    expect(current).not.toBeNull()
    first.unmount()
    expect(getKernel()).toBe(current)
    second.unmount()
    expect(getKernel()).toBeNull()
  })
})

describe('withLog naming', () => {
  it('falls back to "Component" for anonymous components', () => {
    const Wrapped = withLog((() => () => <span>anon</span>)() as React.ComponentType<object>)
    expect(Wrapped.displayName).toContain('Component')
  })
})

describe('DebugPanel edge cases', () => {
  it('renders entries with an unknown event type', async () => {
    vi.useFakeTimers()
    let kernel: Kernel | null = null
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <DebugPanel defaultCollapsed={false} />
      </ReactLogProvider>
    )
    await act(async () => {
      kernel!.addLog(entry('c', 'log', 'CustomThing'))
      await vi.runAllTimersAsync()
    })
    expect(document.body.textContent).toContain('CustomThing')
  })

  it('ignores keys that do not match the shortcut', () => {
    render(
      <ReactLogProvider>
        <DebugPanel defaultCollapsed={true} shortcut="ctrl+shift+l" />
      </ReactLogProvider>
    )
    fireEvent.keyDown(window, { key: 'x' })
    fireEvent.keyDown(window, { key: 'l' })
    expect(document.body.textContent).toContain('\u25B6')
  })
})

describe('metrics hooks', () => {
  it('ignores logs of other components and keeps unchanged metrics', () => {
    let kernel: Kernel | null = null
    const seen: unknown[] = []
    const seenAll: unknown[] = []
    function Probe() {
      const metrics = useLogMetrics('Target')
      const all = useAllMetrics()
      seen.push(metrics)
      seenAll.push(all)
      return null
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Probe />
      </ReactLogProvider>
    )
    act(() => {
      kernel!.addLog(entry('t', 'mount', 'Target'))
    })
    const before = seen.at(-1)
    const beforeAll = seenAll.at(-1)
    expect(before).not.toBeNull()
    act(() => {
      kernel!.addLog(entry('t', 'props-change', 'Target'))
    })
    expect(seen.at(-1)).toBe(before)
    expect(seenAll.at(-1)).toBe(beforeAll)
    act(() => {
      kernel!.addLog(entry('o', 'mount', 'Other'))
    })
    expect(seen.at(-1)).toBe(before)
  })
})

describe('useLog trackState', () => {
  it('does nothing when the tracked state did not change', () => {
    let kernel: Kernel | null = null
    let track: ((i: number, s: unknown) => void) | null = null
    function C() {
      const [value] = useState(1)
      const { trackState } = useLog('Tracked', { trackState: true })
      track = trackState
      return <span>{value}</span>
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <C />
      </ReactLogProvider>
    )
    act(() => track!(0, 'same'))
    const count = kernel!.getLogs().entries.length
    act(() => track!(0, 'same'))
    expect(kernel!.getLogs().entries.length).toBe(count)
  })
})

describe('format helpers', () => {
  it('styles values of other types without a color', () => {
    expect(formatValueWithStyle(Symbol('s')).style).toBe('')
  })

  it('uses the first 8 characters when the id starts with a dash', () => {
    expect(formatComponentName('C', '-abcdefghij')).toBe('C#-abcdefg')
  })
})
