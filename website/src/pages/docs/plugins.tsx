import { CodeBlock } from "@/components/code-block"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function PluginsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">Plugins</h1>
        <p className="text-lg text-muted-foreground">
          ReactLog is a small kernel plus plugins. Five core plugins are installed by every{" "}
          <code className="bg-muted px-1 rounded">ReactLogProvider</code>; seven optional plugins are imported from{" "}
          <code className="bg-muted px-1 rounded">@oxog/reactlog/plugins</code> and passed in the{" "}
          <code className="bg-muted px-1 rounded">plugins</code> prop.
        </p>
      </div>

      {/* Core plugins */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="core">Core Plugins</h2>
          <Badge>Always loaded</Badge>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">What they do</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li><strong className="text-foreground">lifecycle-logger</strong> - mount/unmount times, update counts and lifecycle history per component</li>
              <li><strong className="text-foreground">props-tracker</strong> - props history and change counts (from <code className="bg-muted px-1 rounded">useLog</code> <code className="bg-muted px-1 rounded">props</code>, <code className="bg-muted px-1 rounded">withLog</code>, <code className="bg-muted px-1 rounded">&lt;Log&gt;</code>, <code className="bg-muted px-1 rounded">trackProps</code>)</li>
              <li><strong className="text-foreground">state-tracker</strong> - values reported with <code className="bg-muted px-1 rounded">trackState</code></li>
              <li><strong className="text-foreground">effect-tracker</strong> - <code className="bg-muted px-1 rounded">effect-run</code> / <code className="bg-muted px-1 rounded">effect-cleanup</code> events you emit through the kernel</li>
              <li><strong className="text-foreground">console-output</strong> - prints every stored log entry to the console</li>
            </ul>
            <p className="text-sm text-muted-foreground mt-4">
              Tracking plugins keep history for at most 1000 components and 100 records per component.
            </p>
          </CardContent>
        </Card>

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Reading core plugin data</h3>
          <CodeBlock
            code={`import { getPluginAPI } from '@oxog/reactlog'
import type { LifecycleLoggerAPI, PropsTrackerAPI, StateTrackerAPI } from '@oxog/reactlog'

// componentId is returned by useLog()
export function describeComponent(componentId: string): string {
  const lifecycle = getPluginAPI<LifecycleLoggerAPI>('lifecycle-logger')
  const props = getPluginAPI<PropsTrackerAPI>('props-tracker')
  const state = getPluginAPI<StateTrackerAPI>('state-tracker')
  if (!lifecycle || !props || !state) return 'ReactLog is not mounted'

  return [
    \`mounted: \${lifecycle.isCurrentlyMounted(componentId)}\`,
    \`updates: \${lifecycle.getUpdateCount(componentId)}\`,
    \`props changes: \${props.getChangeCount(componentId)}\`,
    \`state changes: \${state.getStateChangeCount(componentId)}\`,
  ].join(', ')
}`}
            language="typescript"
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Configuring the console output</h3>
          <p className="text-muted-foreground">
            Options: <code className="bg-muted px-1 rounded">enabled</code>, <code className="bg-muted px-1 rounded">collapsed</code> (props
            diffs as collapsed groups, default true), <code className="bg-muted px-1 rounded">colors</code>,{" "}
            <code className="bg-muted px-1 rounded">timestamp</code>, <code className="bg-muted px-1 rounded">showProps</code> (also hides
            mount lines when false), <code className="bg-muted px-1 rounded">showState</code>,{" "}
            <code className="bg-muted px-1 rounded">showEffects</code> and <code className="bg-muted px-1 rounded">filter</code>. The API also
            has <code className="bg-muted px-1 rounded">pause()</code>, <code className="bg-muted px-1 rounded">resume()</code> and{" "}
            <code className="bg-muted px-1 rounded">isPaused()</code>. Configure it in the provider's{" "}
            <code className="bg-muted px-1 rounded">onReady</code>: it runs before the children's first effects, so the
            settings apply to the first mount events too.
          </p>
          <CodeBlock
            code={`import { ReactLogProvider } from '@oxog/reactlog'
import type { ConsoleOutputAPI, KernelInterface, Plugin } from '@oxog/reactlog'

function configureConsole(kernel: KernelInterface) {
  kernel.getPlugin<Plugin & { api: ConsoleOutputAPI }>('console-output')?.api.configure({
    collapsed: false,
    timestamp: false,
    filter: { componentName: /^(Cart|Checkout)/ },
  })
}

export function Root() {
  return (
    <ReactLogProvider onReady={configureConsole}>
      <YourApp />
    </ReactLogProvider>
  )
}`}
            language="tsx"
          />
        </div>
      </section>

      {/* render-timer */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="render-timer">renderTimer</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          Collects the <code className="bg-muted px-1 rounded">renderDuration</code> that <code className="bg-muted px-1 rounded">useLog</code> attaches
          to mount and update events: the time from the component's render start to the commit of that render,
          including rendering its children. Time between two updates is not counted.
        </p>

        <CodeBlock
          code={`import { ReactLogProvider, getPluginAPI } from '@oxog/reactlog'
import type { RenderTimerAPI } from '@oxog/reactlog'
import { renderTimer } from '@oxog/reactlog/plugins'

const plugins = [
  renderTimer({
    warnThreshold: 16, // console.debug at or above 16 ms (default)
    errorThreshold: 50, // console.warn at or above 50 ms (default)
  }),
]

export function Root() {
  return (
    <ReactLogProvider plugins={plugins}>
      <YourApp />
    </ReactLogProvider>
  )
}

export function printSlowestRenders() {
  const timer = getPluginAPI<RenderTimerAPI>('render-timer')
  for (const r of timer?.getSlowestRenders(5) ?? []) {
    console.log(\`\${r.componentName}: \${r.duration.toFixed(1)} ms\`)
  }
}`}
          language="tsx"
        />

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Console Output</h3>
          <div className="bg-zinc-900 text-zinc-100 p-4 rounded-lg font-mono text-sm">
            <div><span className="text-zinc-400">[ReactLog] Render warning:</span> DataTable took 18.50ms (threshold: 16ms)</div>
            <div><span className="text-yellow-400">[ReactLog] Slow render:</span> Chart took 64.20ms (threshold: 50ms)</div>
          </div>
        </div>

        <p className="text-muted-foreground">
          API: <code className="bg-muted px-1 rounded">getRenderTime(componentId)</code> (count, total, average, min, max,
          last), <code className="bg-muted px-1 rounded">getSlowestRenders(limit = 10)</code>,{" "}
          <code className="bg-muted px-1 rounded">getAverageRenderTime(componentId)</code>,{" "}
          <code className="bg-muted px-1 rounded">getTotalRenderTime(componentId)</code>.
        </p>
      </section>

      {/* render-chain */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="render-chain">renderChain</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          A heuristic view of render propagation: a mount or update logged within 50 ms of another component's is
          recorded as triggered by it. A warning is printed when a chain is deeper than{" "}
          <code className="bg-muted px-1 rounded">maxDepth</code> (default 10). Components that re-render each other are
          never linked into a cycle.
        </p>

        <CodeBlock
          code={`import { createKernel } from '@oxog/reactlog'
import { renderChain } from '@oxog/reactlog/plugins'

const chain = renderChain({ maxDepth: 10 })
const kernel = createKernel()
kernel.register(chain)

const start = Date.now()
const update = (componentId: string, componentName: string, offset: number) =>
  kernel.emit({
    type: 'update',
    componentId,
    componentName,
    timestamp: start + offset,
    reason: 'props',
    renderCount: 2,
  })

update('app', 'App', 0)
update('list', 'List', 5)
update('item', 'ListItem', 10)

console.log(chain.api.getRootCause('item')) // app
console.log(chain.api.visualizeChain())
// 🔗 Render Chain:
//    └─ App
//       └─ List
//          └─ ListItem`}
          language="typescript"
        />

        <p className="text-muted-foreground">
          API: <code className="bg-muted px-1 rounded">getChain</code>, <code className="bg-muted px-1 rounded">getRootCause</code>,{" "}
          <code className="bg-muted px-1 rounded">getChildren</code>, <code className="bg-muted px-1 rounded">getParent</code>,{" "}
          <code className="bg-muted px-1 rounded">visualizeChain</code>.
        </p>
      </section>

      {/* context-tracker */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="context-tracker">contextTracker</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          Keeps the current value and history of <code className="bg-muted px-1 rounded">context-change</code> events.
          Context reads are not intercepted, so emit the event yourself. With{" "}
          <code className="bg-muted px-1 rounded">trackAll: false</code> only the names listed in{" "}
          <code className="bg-muted px-1 rounded">contexts</code> are recorded.
        </p>

        <CodeBlock
          code={`import { createContext, useContext, useEffect, useRef } from 'react'
import { useLog, useLogContext } from '@oxog/reactlog'
import { contextTracker } from '@oxog/reactlog/plugins'

export const plugins = [contextTracker({ contexts: ['Theme'], trackAll: false })]

export const ThemeContext = createContext<'light' | 'dark'>('light')

export function ThemedButton() {
  const { componentId } = useLog('ThemedButton')
  const kernel = useLogContext()
  const theme = useContext(ThemeContext)
  const prevTheme = useRef(theme)

  useEffect(() => {
    if (prevTheme.current === theme) return
    kernel.emit({
      type: 'context-change',
      componentId,
      componentName: 'ThemedButton',
      timestamp: Date.now(),
      contextName: 'Theme',
      prevValue: prevTheme.current,
      nextValue: theme,
    })
    prevTheme.current = theme
  }, [kernel, componentId, theme])

  return <button className={theme}>Theme: {theme}</button>
}`}
          language="tsx"
        />

        <div className="bg-zinc-900 text-zinc-100 p-4 rounded-lg font-mono text-sm">
          <div><span className="text-blue-400">🔃 UPDATE</span> ThemedButton (parent, render #2)</div>
          <div><span className="text-lime-400">🌐 CONTEXT</span> ThemedButton Theme: "light" → "dark"</div>
        </div>
      </section>

      {/* error-tracker */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="error-tracker">errorTracker</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          Collects <code className="bg-muted px-1 rounded">error</code> events (at most{" "}
          <code className="bg-muted px-1 rounded">maxErrors</code>, default 100, with the stack when{" "}
          <code className="bg-muted px-1 rounded">captureStack</code> is true). ReactLog does not ship an error boundary;
          emit the event from yours.
        </p>

        <CodeBlock
          code={`import { Component, type ContextType, type ErrorInfo, type ReactNode } from 'react'
import { ReactLogContext } from '@oxog/reactlog'

export class LoggedErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  static contextType = ReactLogContext
  declare context: ContextType<typeof ReactLogContext>
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.context?.emit({
      type: 'error',
      componentId: 'error-boundary',
      componentName: 'LoggedErrorBoundary',
      timestamp: Date.now(),
      error,
      errorInfo,
      recovered: false,
    })
  }

  render() {
    return this.state.failed ? <p>Something went wrong.</p> : this.props.children
  }
}`}
          language="tsx"
        />

        <p className="text-muted-foreground">
          The console shows <code className="bg-muted px-1 rounded">❌ ERROR LoggedErrorBoundary: &lt;message&gt;</code>. API:{" "}
          <code className="bg-muted px-1 rounded">getErrors(componentId?)</code>, <code className="bg-muted px-1 rounded">getErrorCount()</code>,{" "}
          <code className="bg-muted px-1 rounded">getLastError()</code>, <code className="bg-muted px-1 rounded">clearErrors()</code>.
        </p>

        <p className="text-muted-foreground">
          Optional plugins are installed before the children commit, so errors caught while the app first mounts
          are recorded too.
        </p>
      </section>

      {/* panel-ui */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="panel-ui">panelUI</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          A floating log panel rendered in a Shadow DOM, with a text filter, pause and clear buttons, toggled with{" "}
          <code className="bg-muted px-1 rounded">shortcut</code>. It is created when the provider installs the plugin
          and removed (with its keyboard listener) when the provider unmounts or is disabled.
        </p>

        <CodeBlock
          code={`import { ReactLogProvider } from '@oxog/reactlog'
import { panelUI } from '@oxog/reactlog/plugins'

const plugins = [
  panelUI({
    position: 'bottom-right', // default
    shortcut: 'ctrl+shift+l', // default
    theme: 'auto', // 'dark' (default) | 'light' | 'auto'
    defaultWidth: 400,
    defaultHeight: 300,
    defaultCollapsed: false,
    draggable: true, // drag the header to move the panel (default)
    resizable: true, // drag the bottom-right corner to resize it (default)
    maxLogs: 500, // rows kept in the panel
  }),
]

export function Root() {
  return (
    <ReactLogProvider plugins={plugins}>
      <YourApp />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />

        <p className="text-muted-foreground">
          API: <code className="bg-muted px-1 rounded">open</code>, <code className="bg-muted px-1 rounded">close</code>,{" "}
          <code className="bg-muted px-1 rounded">toggle</code>, <code className="bg-muted px-1 rounded">isOpen</code>,{" "}
          <code className="bg-muted px-1 rounded">setPosition</code>, <code className="bg-muted px-1 rounded">setTheme</code>.{" "}
          <code className="bg-muted px-1 rounded">setPosition</code> also moves a dragged panel back to the chosen corner.
        </p>
      </section>

      {/* file-exporter */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="file-exporter">fileExporter</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          Downloads the log store as a file in the browser. JSON exports contain metadata, the entries and a
          summary by component, event type and level; CSV has one row per entry. Circular and{" "}
          <code className="bg-muted px-1 rounded">BigInt</code> values in props are serialized safely.{" "}
          <code className="bg-muted px-1 rounded">export()</code> downloads in the configured{" "}
          <code className="bg-muted px-1 rounded">format</code> (<code className="bg-muted px-1 rounded">'json'</code> by default or{" "}
          <code className="bg-muted px-1 rounded">'csv'</code>); <code className="bg-muted px-1 rounded">exportJSON()</code> and{" "}
          <code className="bg-muted px-1 rounded">exportCSV()</code> pick the format themselves.{" "}
          <code className="bg-muted px-1 rounded">includeMetadata: false</code> leaves the metadata block out of JSON exports and{" "}
          <code className="bg-muted px-1 rounded">prettyPrint</code> (default true) indents them.
        </p>

        <CodeBlock
          code={`import { getPluginAPI } from '@oxog/reactlog'
import type { FileExporterAPI } from '@oxog/reactlog'
import { fileExporter } from '@oxog/reactlog/plugins'

// Pass to <ReactLogProvider plugins={plugins}>
export const plugins = [fileExporter({ format: 'csv', includeMetadata: false })]

export function DownloadLogsButton() {
  const download = () => {
    const exporter = getPluginAPI<FileExporterAPI>('file-exporter')
    exporter?.export('reactlog-session.csv') // format: 'csv'
    exporter?.exportJSON('reactlog-session.json') // without the metadata block
  }
  return <button onClick={download}>Download logs</button>
}`}
          language="tsx"
        />
      </section>

      {/* remote-logger */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="remote-logger">remoteLogger</h2>
          <Badge variant="outline">Optional</Badge>
        </div>
        <p className="text-muted-foreground">
          Sends log entries to an HTTP endpoint as a JSON array. Only entries that pass the provider's{" "}
          <code className="bg-muted px-1 rounded">logLevel</code> and the plugin's <code className="bg-muted px-1 rounded">filter</code> are
          queued.
        </p>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">How batching works</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc list-inside space-y-2 text-muted-foreground">
              <li>When the queue reaches <code className="bg-muted px-1 rounded">batchSize</code> (default 10) it is sent immediately.</li>
              <li>Otherwise the first queued entry starts a timer; when <code className="bg-muted px-1 rounded">batchInterval</code> (default 5000 ms) elapses, whatever is queued is sent, even a partial batch.</li>
              <li>A failed request is retried until <code className="bg-muted px-1 rounded">retryAttempts</code> (default 3) attempts were made in total, waiting <code className="bg-muted px-1 rounded">retryDelay</code> × attempt ms (default 1000) in between. Then <code className="bg-muted px-1 rounded">onError</code> is called and the batch moves to the failed buffer; <code className="bg-muted px-1 rounded">retryFailed()</code> sends it again.</li>
              <li>The pending and failed buffers keep at most <code className="bg-muted px-1 rounded">maxBufferSize</code> entries each (default 1000); the oldest are dropped.</li>
              <li>With <code className="bg-muted px-1 rounded">flushOnUnload</code> (default true), queued entries are sent with <code className="bg-muted px-1 rounded">navigator.sendBeacon</code> on <code className="bg-muted px-1 rounded">pagehide</code> or when the page becomes hidden (<code className="bg-muted px-1 rounded">fetch</code> with <code className="bg-muted px-1 rounded">keepalive</code> when custom headers are set or the method is PUT).</li>
              <li>A throwing <code className="bg-muted px-1 rounded">transform</code> is reported to <code className="bg-muted px-1 rounded">onError</code> and that batch is dropped; a throwing <code className="bg-muted px-1 rounded">onSuccess</code> is logged and the batch is not sent again. Circular and <code className="bg-muted px-1 rounded">BigInt</code> values are serialized safely.</li>
              <li>When the provider unmounts or is disabled, queued entries are sent one last time and the failed buffer is discarded.</li>
            </ul>
          </CardContent>
        </Card>

        <CodeBlock
          code={`import { ReactLogProvider, getPluginAPI } from '@oxog/reactlog'
import type { RemoteLoggerAPI } from '@oxog/reactlog'
import { remoteLogger } from '@oxog/reactlog/plugins'

const plugins = [
  remoteLogger({
    endpoint: 'https://logs.example.com/reactlog',
    batchSize: 20, // send as soon as 20 entries are queued
    batchInterval: 3000, // ...or whatever is queued 3 s after the first one
    filter: { eventType: ['mount', 'unmount', 'error'] },
    // Props and state values are sent as logged: redact what you don't want to leave the browser
    transform: (entry) => ({
      component: entry.componentName,
      type: entry.event.type,
      at: entry.timestamp,
    }),
    onError: (error) => console.warn('ReactLog upload failed:', error.message),
  }),
]

export function Root() {
  return (
    <ReactLogProvider plugins={plugins}>
      <YourApp />
    </ReactLogProvider>
  )
}

// Send the queue now instead of waiting for batchSize / batchInterval
export async function sendLogsNow() {
  await getPluginAPI<RemoteLoggerAPI>('remote-logger')?.flush()
}`}
          language="tsx"
        />

        <p className="text-muted-foreground">
          Other options: <code className="bg-muted px-1 rounded">method</code> (<code className="bg-muted px-1 rounded">'POST'</code> or{" "}
          <code className="bg-muted px-1 rounded">'PUT'</code>), <code className="bg-muted px-1 rounded">headers</code>,{" "}
          <code className="bg-muted px-1 rounded">onSuccess</code>. API: <code className="bg-muted px-1 rounded">flush</code>,{" "}
          <code className="bg-muted px-1 rounded">pause</code>, <code className="bg-muted px-1 rounded">resume</code>,{" "}
          <code className="bg-muted px-1 rounded">isPaused</code>, <code className="bg-muted px-1 rounded">getPendingCount</code>,{" "}
          <code className="bg-muted px-1 rounded">getFailedCount</code>, <code className="bg-muted px-1 rounded">retryFailed</code>.
        </p>
      </section>

      {/* Combining */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="combining">Combining Plugins</h2>
        <p className="text-muted-foreground">
          The <code className="bg-muted px-1 rounded">plugins</code> array is read once, when the provider mounts, so
          define it outside the component (or memoize it). Each plugin name can be registered once.
        </p>

        <CodeBlock
          code={`import { ReactLogProvider } from '@oxog/reactlog'
import { errorTracker, fileExporter, panelUI, renderTimer } from '@oxog/reactlog/plugins'

const plugins = [
  renderTimer({ warnThreshold: 16 }),
  errorTracker(),
  panelUI({ position: 'bottom-left' }),
  fileExporter(),
]

export function Root() {
  return (
    <ReactLogProvider enabled={process.env.NODE_ENV !== 'production'} plugins={plugins}>
      <YourApp />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          Want to create your own plugin? Check out the{" "}
          <a href="#/docs/custom-plugins" className="text-primary hover:underline">
            Custom Plugins guide
          </a>.
        </p>
      </div>
    </div>
  )
}
