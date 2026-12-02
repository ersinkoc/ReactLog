/**
 * README examples, executed. Keep in sync with README.md.
 */
import { useEffect, useState } from 'react'
import { render, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  ReactLogProvider,
  useLog,
  createPlugin,
  getLogs,
  exportLogs,
  filterLogs,
  clearLogs,
} from '../../src'
import { panelUI, fileExporter, remoteLogger } from '../../src/plugins'
import type { MountEvent, PropsChangeEvent } from '../../src/types'

describe('README examples', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('Quick Start: mount with props, prop diffs, state, unmount', async () => {
    vi.useFakeTimers()
    function MyComponent({ userId }: { userId: number }) {
      const { trackState } = useLog('MyComponent', { props: { userId } })
      const [count, setCount] = useState(0)
      useEffect(() => trackState(0, count), [trackState, count])
      return <button onClick={() => setCount((c) => c + 1)}>Count: {count}</button>
    }
    function App({ userId, show = true }: { userId: number; show?: boolean }) {
      return <ReactLogProvider>{show ? <MyComponent userId={userId} /> : null}</ReactLogProvider>
    }
    const { rerender, getByRole } = render(<App userId={123} />)
    fireEvent.click(getByRole('button'))
    rerender(<App userId={456} />)
    rerender(<App userId={456} show={false} />)
    await act(async () => {
      vi.advanceTimersByTime(5)
    })
    vi.useRealTimers()

    const entries = getLogs()!.entries.filter((e) => e.componentName === 'MyComponent')
    const types = entries.map((e) => e.event.type)
    expect(types[0]).toBe('mount')
    expect(types).toContain('state-change')
    expect(types).toContain('mount')
    expect(types).toContain('update')
    expect(types).toContain('props-change')
    expect(types[types.length - 1]).toBe('unmount')
    const mount = entries.find((e) => e.event.type === 'mount')!.event as MountEvent
    expect(mount.props).toEqual({ userId: 123 })
    const change = entries.find((e) => e.event.type === 'props-change')!.event as PropsChangeEvent
    expect(change.changes).toEqual([
      expect.objectContaining({ key: 'userId', prevValue: 123, nextValue: 456 }),
    ])
  })

  it('Optional Plugins example renders the panel and sends logs', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    function MyApp() {
      useLog('MyApp')
      return <p>app</p>
    }
    const remote = remoteLogger({ endpoint: 'https://logs.example.com', batchSize: 1 })
    const { unmount } = render(
      <ReactLogProvider
        plugins={[panelUI({ position: 'bottom-right' }), fileExporter({ format: 'json' }), remote]}
      >
        <MyApp />
      </ReactLogProvider>
    )
    expect(document.querySelectorAll('#reactlog-panel-container')).toHaveLength(1)
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchMock).toHaveBeenCalled()
    expect(JSON.parse(exportLogs()).totalLogs).toBeGreaterThan(0)
    expect(filterLogs({ componentName: 'MyApp', eventType: 'mount' })).toHaveLength(1)
    clearLogs()
    expect(getLogs()!.entries).toHaveLength(0)
    unmount()
    expect(document.querySelectorAll('#reactlog-panel-container')).toHaveLength(0)
  })

  it('Creating Custom Plugins example', () => {
    const analytics = { track: vi.fn() }
    const errorReporter = { capture: vi.fn() }
    const analyticsPlugin = createPlugin({
      name: 'my-analytics',
      version: '1.0.0',
      type: 'optional',
      hooks: {
        onMount: (event) => {
          analytics.track('component_mount', { name: event.componentName })
        },
        onError: (event) => {
          errorReporter.capture(event.error)
        },
      },
    })
    function Widget() {
      useLog('Widget')
      return null
    }
    render(
      <ReactLogProvider plugins={[analyticsPlugin]}>
        <Widget />
      </ReactLogProvider>
    )
    expect(analytics.track).toHaveBeenCalledWith('component_mount', { name: 'Widget' })
  })
})
