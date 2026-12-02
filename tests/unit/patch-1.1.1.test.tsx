/**
 * Regression tests for the 1.1.1 fixes.
 */
import React, { useEffect, useState } from 'react'
import { render, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { ReactLogProvider, ReactLogContext, useLog, DebugPanel, createKernel } from '../../src'
import { errorTracker, fileExporter, panelUI } from '../../src/plugins'
import type { Kernel, UpdateEvent, MountEvent } from '../../src/types'

const flushMicrotasks = () => act(async () => {})

function updates(kernel: Kernel) {
  return kernel
    .getLogs()
    .entries.filter((e) => e.event.type === 'update')
    .map((e) => `${e.componentName}:${(e.event as UpdateEvent).reason}`)
}

describe('1.1.1: plugins are installed before the children commit', () => {
  class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
    static contextType = ReactLogContext
    declare context: React.ContextType<typeof ReactLogContext>
    state = { failed: false }
    static getDerivedStateFromError() {
      return { failed: true }
    }
    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
      this.context?.emit({
        type: 'error',
        componentId: 'boundary',
        componentName: 'Boundary',
        timestamp: Date.now(),
        error,
        errorInfo: { componentStack: errorInfo.componentStack ?? '' },
        recovered: false,
      })
    }
    render() {
      return this.state.failed ? <p>failed</p> : this.props.children
    }
  }

  function Throws(): React.ReactElement {
    throw new Error('boom')
  }

  it('errorTracker records an error caught while the app first mounts', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tracker = errorTracker()
    render(
      <ReactLogProvider plugins={[tracker]}>
        <Boundary>
          <Throws />
        </Boundary>
      </ReactLogProvider>
    )
    spy.mockRestore()
    expect(tracker.api.getErrorCount()).toBe(1)
    expect(tracker.api.getLastError()?.error.message).toBe('boom')
  })

  it("onReady runs before the children's first effects", () => {
    const order: string[] = []
    function Child() {
      useEffect(() => {
        order.push('child effect')
      }, [])
      return null
    }
    render(
      <ReactLogProvider onReady={() => order.push('onReady')}>
        <Child />
      </ReactLogProvider>
    )
    expect(order).toEqual(['onReady', 'child effect'])
  })
})

describe('1.1.1: useLog update reasons and options.name', () => {
  it('reports state, props and parent instead of always props', async () => {
    let kernel: Kernel | null = null
    let bump = () => {}
    let bumpParent = () => {}
    let changeLabel = () => {}

    function Counter({ label }: { label: string }) {
      const { trackState } = useLog('Counter', { props: { label } })
      const [count, setCount] = useState(0)
      bump = () => setCount((c) => c + 1)
      useEffect(() => trackState(0, count), [trackState, count])
      return <span>{label + count}</span>
    }
    function Parent() {
      const [n, setN] = useState(0)
      const [label, setLabel] = useState('a')
      bumpParent = () => setN((v) => v + 1)
      changeLabel = () => setLabel('b')
      return (
        <>
          <Counter label={label} />
          <i>{n}</i>
        </>
      )
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Parent />
      </ReactLogProvider>
    )

    await act(async () => bump())
    await act(async () => changeLabel())
    await act(async () => bumpParent())
    expect(updates(kernel!)).toEqual(['Counter:state', 'Counter:props', 'Counter:parent'])

    // The UPDATE line still comes before the STATE line it was caused by
    const types = kernel!
      .getLogs()
      .entries.filter((e) => e.event.type === 'update' || e.event.type === 'state-change')
      .map((e) => e.event.type)
    expect(types.slice(0, 3)).toEqual(['state-change', 'update', 'state-change'])
  })

  it('reports state when trackState is called before the re-render (event handler)', async () => {
    let kernel: Kernel | null = null
    function Counter() {
      const [count, setCount] = useState(0)
      const { trackState } = useLog('Counter')
      return (
        <button
          onClick={() => {
            setCount(count + 1)
            trackState(0, count + 1)
          }}
        >
          {count}
        </button>
      )
    }
    const { getByRole } = render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Counter />
      </ReactLogProvider>
    )
    await flushMicrotasks() // a click arrives in a later task than the mount
    fireEvent.click(getByRole('button'))
    await flushMicrotasks()
    expect(updates(kernel!)).toEqual(['Counter:state'])
  })

  it('emits a pending update before the unmount event', async () => {
    vi.useFakeTimers()
    try {
      let kernel: Kernel | null = null
      let bump = () => {}
      function Comp() {
        const [n, setN] = useState(0)
        bump = () => setN(n + 1)
        const { trackState } = useLog('Comp')
        useEffect(() => trackState(0, 'constant'), [trackState])
        return <i>{n}</i>
      }
      function App({ show }: { show: boolean }) {
        return (
          <ReactLogProvider onReady={(k) => (kernel = k)}>
            {show ? <Comp /> : null}
          </ReactLogProvider>
        )
      }
      const { rerender } = render(<App show />)
      act(() => bump())
      rerender(<App show={false} />)
      act(() => {
        vi.runAllTimers()
      })
      const types = kernel!.getLogs().entries.map((e) => e.event.type)
      expect(types).toEqual(['mount', 'state-change', 'update', 'unmount'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('without trackState, a parent update is emitted synchronously, before events from its effects', () => {
    let kernel: Kernel | null = null
    let bump = () => {}
    function Child() {
      const { componentId } = useLog('Child')
      const kernel = React.useContext(ReactLogContext)!
      useEffect(() => {
        kernel.emit({
          type: 'context-change',
          componentId,
          componentName: 'Child',
          timestamp: Date.now(),
          contextName: 'Theme',
          prevValue: 'a',
          nextValue: 'b',
        })
      })
      return null
    }
    function Parent() {
      const [n, setN] = useState(0)
      bump = () => setN(n + 1)
      return (
        <>
          <Child />
          <i>{n}</i>
        </>
      )
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Parent />
      </ReactLogProvider>
    )
    act(() => bump())
    const types = kernel!.getLogs().entries.map((e) => e.event.type)
    expect(types).toEqual(['mount', 'context-change', 'update', 'context-change'])
    expect(updates(kernel!)).toEqual(['Child:parent'])
  })

  it('uses options.name as the display name', async () => {
    let kernel: Kernel | null = null
    let bump = () => {}
    function Comp() {
      const [n, setN] = useState(0)
      bump = () => setN(n + 1)
      useLog('Generic', { name: 'Shown' })
      return <i>{n}</i>
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Comp />
      </ReactLogProvider>
    )
    await act(async () => bump())
    const names = kernel!.getLogs().entries.map((e) => e.componentName)
    expect(names).toEqual(['Shown', 'Shown'])
    expect((kernel!.getLogs().entries[0]!.event as MountEvent).componentName).toBe('Shown')
  })
})

function pointer(target: EventTarget, type: string, x: number, y: number) {
  target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, button: 0 })
  )
}

describe('1.1.1: panels can be dragged and resized', () => {
  afterEach(() => {
    document.getElementById('reactlog-panel-container')?.remove()
  })

  function mountPanel(options: Parameters<typeof panelUI>[0] = {}) {
    const plugin = panelUI(options)
    const kernel = createKernel()
    kernel.register(plugin)
    const shadow = document.getElementById('reactlog-panel-container')!.shadowRoot!
    return {
      plugin,
      kernel,
      shadow,
      panel: () => shadow.querySelector<HTMLElement>('.reactlog-panel')!,
    }
  }

  it('panelUI: dragging the header moves the panel, the handle resizes it', () => {
    const { kernel, shadow, panel } = mountPanel({ position: 'top-left' })
    pointer(shadow.querySelector('.reactlog-header')!, 'pointerdown', 100, 100)
    pointer(document, 'pointermove', 150, 130)
    expect(panel().style.left).toBe('60px')
    expect(panel().style.top).toBe('40px')
    expect(panel().style.right).toBe('')
    pointer(document, 'pointerup', 150, 130)
    pointer(document, 'pointermove', 400, 400)
    expect(panel().style.left).toBe('60px')

    // The position survives re-renders caused by new log entries
    kernel.emit({
      type: 'mount',
      componentId: 'a',
      componentName: 'A',
      timestamp: 1,
      props: {},
      initialState: {},
    })
    expect(panel().style.left).toBe('60px')

    pointer(shadow.querySelector('.reactlog-resize')!, 'pointerdown', 0, 0)
    pointer(document, 'pointermove', 60, -1000)
    pointer(document, 'pointerup', 60, -1000)
    expect(panel().style.width).toBe('460px')
    expect(panel().style.height).toBe('120px') // minimum height
    kernel.unregister('panel-ui')
  })

  it('panelUI: buttons in the header still work and the options turn the features off', () => {
    const { plugin, kernel, shadow, panel } = mountPanel({ draggable: false, resizable: false })
    expect(shadow.querySelector('.reactlog-resize')).toBeNull()
    pointer(shadow.querySelector('.reactlog-header')!, 'pointerdown', 100, 100)
    pointer(document, 'pointermove', 150, 130)
    expect(panel().style.left).toBe('')
    kernel.unregister('panel-ui')

    const second = mountPanel()
    const pauseButton = second.shadow.querySelectorAll('.reactlog-btn')[1] as HTMLButtonElement
    pointer(pauseButton, 'pointerdown', 100, 100)
    pointer(document, 'pointermove', 150, 130)
    expect(second.panel().style.left).toBe('')
    second.plugin.api.setPosition('bottom-left')
    expect(second.panel().style.left).toBe('10px')
    second.kernel.unregister('panel-ui')
    expect(plugin.api.isOpen()).toBe(true)
  })

  it('DebugPanel: dragging moves it without toggling, the handle resizes it', () => {
    const { container } = render(
      <ReactLogProvider>
        <DebugPanel position="top-left" />
      </ReactLogProvider>
    )
    const box = container.firstElementChild as HTMLElement
    const header = box.firstElementChild as HTMLElement
    act(() => {
      pointer(header, 'pointerdown', 100, 100)
      pointer(document, 'pointermove', 150, 130)
      pointer(document, 'pointerup', 150, 130)
    })
    fireEvent.click(header)
    expect(box.style.left).toBe('60px')
    expect(box.style.top).toBe('40px')
    expect(box.querySelector('[data-reactlog-resize]')).not.toBeNull() // still open

    act(() => {
      pointer(box.querySelector('[data-reactlog-resize]')!, 'pointerdown', 0, 0)
      pointer(document, 'pointermove', 60, 40)
      pointer(document, 'pointerup', 60, 40)
    })
    expect(box.style.width).toBe('460px')
    expect(box.style.height).toBe('340px')

    // A plain click still toggles
    fireEvent.click(header)
    expect(box.querySelector('[data-reactlog-resize]')).toBeNull()
  })

  it('DebugPanel: resizable={false} hides the handle, draggable={false} ignores drags', () => {
    const { container } = render(
      <ReactLogProvider>
        <DebugPanel draggable={false} resizable={false} />
      </ReactLogProvider>
    )
    const box = container.firstElementChild as HTMLElement
    expect(box.querySelector('[data-reactlog-resize]')).toBeNull()
    act(() => {
      pointer(box.firstElementChild!, 'pointerdown', 100, 100)
      pointer(document, 'pointermove', 150, 130)
      pointer(document, 'pointerup', 150, 130)
    })
    expect(box.style.left).toBe('')
  })
})

describe('1.1.1: fileExporter format and includeMetadata', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function capture() {
    const files: Array<{ name: string; type: string; text: string }> = []
    let pending: { text: string; type: string } | null = null
    vi.stubGlobal(
      'Blob',
      class {
        constructor(parts: string[], opts: { type: string }) {
          pending = { text: parts.join(''), type: opts.type }
        }
      }
    )
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      files.push({ name: this.download, ...pending! })
    })
    return files
  }

  function exporterWithLogs(options: Parameters<typeof fileExporter>[0]) {
    const exporter = fileExporter(options)
    const kernel = createKernel()
    kernel.register(exporter)
    kernel.emit({
      type: 'mount',
      componentId: 'a',
      componentName: 'A',
      timestamp: 1,
      props: {},
      initialState: {},
    })
    return exporter
  }

  it('export() uses the configured format', () => {
    const files = capture()
    exporterWithLogs({ format: 'csv' }).api.export('logs.csv')
    exporterWithLogs({}).api.export('logs.json')
    expect(files.map((f) => [f.name, f.type])).toEqual([
      ['logs.csv', 'text/csv'],
      ['logs.json', 'application/json'],
    ])
    expect(files[0]!.text.split('\n')[0]).toBe(
      'id,timestamp,componentId,componentName,eventType,level,formatted'
    )
    expect(JSON.parse(files[1]!.text).logs).toHaveLength(1)
  })

  it('includeMetadata: false leaves the metadata out of JSON exports', () => {
    const files = capture()
    exporterWithLogs({ includeMetadata: false }).api.exportJSON('a.json')
    exporterWithLogs({}).api.exportJSON('b.json')
    const [without, withMeta] = files.map((f) => JSON.parse(f.text))
    expect(without).not.toHaveProperty('metadata')
    expect(without).toHaveProperty('summary')
    expect(withMeta.metadata.totalLogs).toBe(1)
  })
})

describe('1.1.1: drag/resize edge cases', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function renderPanel(props: React.ComponentProps<typeof DebugPanel> = {}) {
    const result = render(
      <ReactLogProvider>
        <DebugPanel {...props} />
      </ReactLogProvider>
    )
    const box = result.container.firstElementChild as HTMLElement
    return { ...result, box, header: box.firstElementChild as HTMLElement }
  }

  function drag(target: Element, dx: number, dy: number, end = 'pointerup', button = 0) {
    act(() => {
      target.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100, button })
      )
      pointer(document, 'pointermove', 100 + dx, 100 + dy)
      pointer(document, end, 100 + dx, 100 + dy)
    })
  }

  it('DebugPanel uses the laid-out position when there is one and keeps it between drags', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 5,
      top: 7,
      width: 400,
      height: 300,
      right: 405,
      bottom: 307,
      x: 5,
      y: 7,
      toJSON: () => ({}),
    })
    const { box, header } = renderPanel()
    drag(header, 10, 20)
    expect([box.style.left, box.style.top]).toEqual(['15px', '27px'])
    drag(header, 10, 20, 'pointercancel')
    expect([box.style.left, box.style.top]).toEqual(['25px', '47px'])
  })

  it('DebugPanel collapsed in the bottom-right corner, ignored buttons and tiny moves', () => {
    const { box, header, unmount } = renderPanel({ defaultCollapsed: true })
    drag(header, -20, -10)
    expect(box.style.left).toBe(`${window.innerWidth - 10 - 20}px`)
    expect(box.style.top).toBe(`${window.innerHeight - 10 - 10}px`)
    fireEvent.click(header) // the drag swallowed this click
    expect(box.querySelector('[data-reactlog-resize]')).toBeNull()

    drag(header, 1, 1) // not a drag: the click toggles
    fireEvent.click(header)
    expect(box.querySelector('[data-reactlog-resize]')).not.toBeNull()

    const left = box.style.left
    drag(header, 50, 50, 'pointerup', 2) // right button
    drag(box.querySelector('button')!, 50, 50) // Clear button
    drag(box.querySelector('[data-reactlog-resize]')!, 50, 50, 'pointerup', 2)
    expect(box.style.left).toBe(left)
    expect(box.style.width).toBe('400px')

    // Unmounting in the middle of a drag removes the document listeners
    act(() => {
      header.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0, button: 0 })
      )
    })
    const remove = vi.spyOn(document, 'removeEventListener')
    unmount()
    expect(remove).toHaveBeenCalledWith('pointermove', expect.any(Function))
  })

  it('DebugPanel without layout in the top-right corner', () => {
    const { box, header } = renderPanel({ position: 'top-right' })
    drag(header, 0, 5)
    expect([box.style.left, box.style.top]).toEqual([`${window.innerWidth - 400 - 10}px`, '15px'])
  })

  it('panelUI uses the laid-out position, ignores the right button and stops on uninstall', () => {
    const plugin = panelUI({ position: 'bottom-left' })
    const kernel = createKernel()
    kernel.register(plugin)
    const shadow = document.getElementById('reactlog-panel-container')!.shadowRoot!
    const panel = () => shadow.querySelector<HTMLElement>('.reactlog-panel')!
    const header = shadow.querySelector('.reactlog-header')!
    pointer(header, 'pointerdown', 0, 0)
    pointer(document, 'pointermove', 0, 0)
    expect([panel().style.left, panel().style.top]).toEqual([
      '10px',
      `${window.innerHeight - 300 - 10}px`,
    ])
    pointer(document, 'pointercancel', 0, 0)

    plugin.api.setPosition('top-right')
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 5,
      top: 7,
      width: 400,
      height: 300,
      right: 405,
      bottom: 307,
      x: 5,
      y: 7,
      toJSON: () => ({}),
    })
    header.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        composed: true,
        clientX: 0,
        clientY: 0,
        button: 2,
      })
    )
    pointer(document, 'pointermove', 50, 50)
    expect(panel().style.left).toBe('')
    const resize = shadow.querySelector('.reactlog-resize')!
    resize.dispatchEvent(
      new MouseEvent('pointerdown', {
        bubbles: true,
        composed: true,
        clientX: 0,
        clientY: 0,
        button: 2,
      })
    )
    expect(panel().style.left).toBe('')

    pointer(shadow.querySelector('.reactlog-header')!, 'pointerdown', 0, 0)
    pointer(document, 'pointermove', 1, 2)
    expect([panel().style.left, panel().style.top]).toEqual(['6px', '9px'])
    // Collapsing keeps the dragged position; uninstalling ends the drag
    plugin.api.close()
    expect(panel().style.left).toBe('6px')
    kernel.unregister('panel-ui')
    expect(document.getElementById('reactlog-panel-container')).toBeNull()
  })

  it('drops a held update event when the kernel is disabled before it is emitted', async () => {
    let kernel: Kernel | null = null
    let bump = () => {}
    function Comp() {
      const [n, setN] = useState(0)
      bump = () => setN(n + 1)
      const { trackState } = useLog('Comp')
      useEffect(() => trackState(0, 'constant'), [trackState])
      return <i>{n}</i>
    }
    render(
      <ReactLogProvider onReady={(k) => (kernel = k)}>
        <Comp />
      </ReactLogProvider>
    )
    await flushMicrotasks()
    act(() => bump())
    kernel!.disable()
    await flushMicrotasks()
    kernel!.enable()
    expect(updates(kernel!)).toEqual([])
  })
})
