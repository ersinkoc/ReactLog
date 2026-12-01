import { CodeBlock } from "@/components/code-block"

export function ApiPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">API Reference</h1>
        <p className="text-lg text-muted-foreground">
          Everything exported from <code className="bg-muted px-1 rounded">@oxog/reactlog</code>.
          Optional plugins live in <code className="bg-muted px-1 rounded">@oxog/reactlog/plugins</code> and
          are described on the{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">Plugins</a> page.
        </p>
      </div>

      {/* ReactLogProvider */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="provider">ReactLogProvider</h2>
        <p className="text-muted-foreground">
          Creates the kernel, installs the five core plugins and provides the kernel to its
          children. Optional plugins are installed while the provider is mounted and enabled, and
          uninstalled when it unmounts or <code className="bg-muted px-1 rounded">enabled</code> becomes false.
        </p>

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Props</h3>
          <CodeBlock
            code={`interface ReactLogProviderProps {
  children: ReactNode
  enabled?: boolean
  plugins?: Plugin[]
  options?: ReactLogOptions
  onReady?: (kernel: Kernel) => void
}

interface ReactLogOptions {
  maxLogs?: number
  logLevel?: LogLevel // 'debug' | 'info' | 'warn' | 'error'
}`}
            language="typescript"
          />
        </div>

        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left p-3 font-medium">Prop</th>
                <th className="text-left p-3 font-medium">Default</th>
                <th className="text-left p-3 font-medium">Description</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">enabled</code></td>
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">typeof window !== 'undefined'</code></td>
                <td className="p-3">On in the browser (also in production builds), off on the server.</td>
              </tr>
              <tr className="border-t">
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">plugins</code></td>
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">[]</code></td>
                <td className="p-3">Optional plugins. The array is read once, when the provider mounts.</td>
              </tr>
              <tr className="border-t">
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">options.maxLogs</code></td>
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">1000</code></td>
                <td className="p-3">Entries kept in the log store; the oldest are dropped.</td>
              </tr>
              <tr className="border-t">
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">options.logLevel</code></td>
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">'debug'</code></td>
                <td className="p-3">Minimum level of entries stored and passed to <code className="text-sm bg-muted px-1 rounded">onLog</code> hooks (console output, remote logger).</td>
              </tr>
              <tr className="border-t">
                <td className="p-3"><code className="text-sm bg-muted px-1 rounded">onReady</code></td>
                <td className="p-3">-</td>
                <td className="p-3">Called once per provider, after the optional plugins are installed.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <CodeBlock
          code={`import { ReactLogProvider } from '@oxog/reactlog'
import { panelUI } from '@oxog/reactlog/plugins'

const plugins = [panelUI({ position: 'bottom-left' })]

export function Root() {
  return (
    <ReactLogProvider
      enabled={process.env.NODE_ENV !== 'production'}
      plugins={plugins}
      options={{ maxLogs: 500, logLevel: 'debug' }}
      onReady={(kernel) => console.log('ReactLog plugins:', kernel.listPlugins().length)}
    >
      <YourApp />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      {/* useLog */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="uselog">useLog</h2>
        <p className="text-muted-foreground">
          Emits <code className="bg-muted px-1 rounded">mount</code>, one <code className="bg-muted px-1 rounded">update</code> per
          committed re-render, and <code className="bg-muted px-1 rounded">unmount</code>. Mount and update events carry{" "}
          <code className="bg-muted px-1 rounded">renderDuration</code> (render start to commit). Safe under StrictMode: no
          duplicate mounts and no phantom unmount. Outside a provider it does nothing.
        </p>

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Signature</h3>
          <CodeBlock
            code={`function useLog(
  name: string,
  options?: UseLogOptions
): {
  componentId: string
  renderCount: number
  trackProps: (props: Record<string, unknown>) => void
  trackState: (hookIndex: number, state: unknown) => void
}`}
            language="typescript"
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Options</h3>
          <div className="border rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">Option</th>
                  <th className="text-left p-3 font-medium">Type</th>
                  <th className="text-left p-3 font-medium">Description</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t">
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">name</code></td>
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">string</code></td>
                  <td className="p-3">Name shown in the logs instead of the first argument.</td>
                </tr>
                <tr className="border-t">
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">props</code></td>
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">Record&lt;string, unknown&gt;</code></td>
                  <td className="p-3">Included in the mount event; changes between commits are emitted as <code className="text-sm bg-muted px-1 rounded">props-change</code>.</td>
                </tr>
                <tr className="border-t">
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">trackProps</code></td>
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">boolean</code> (default true)</td>
                  <td className="p-3">Set to false to ignore <code className="text-sm bg-muted px-1 rounded">props</code> and make <code className="text-sm bg-muted px-1 rounded">trackProps()</code> a no-op.</td>
                </tr>
                <tr className="border-t">
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">trackState</code></td>
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">boolean</code> (default true)</td>
                  <td className="p-3">Set to false to make the returned <code className="text-sm bg-muted px-1 rounded">trackState()</code> a no-op.</td>
                </tr>
                <tr className="border-t">
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">trackEffects</code>, <code className="text-sm bg-muted px-1 rounded">trackContext</code></td>
                  <td className="p-3"><code className="text-sm bg-muted px-1 rounded">boolean</code></td>
                  <td className="p-3">Reserved. Effects and context reads are not intercepted; emit those events through the kernel.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-muted-foreground">
          The returned <code className="bg-muted px-1 rounded">trackState(hookIndex, value)</code> emits a{" "}
          <code className="bg-muted px-1 rounded">state-change</code> event when the value differs (by{" "}
          <code className="bg-muted px-1 rounded">!==</code>) from the last value reported for that index.{" "}
          <code className="bg-muted px-1 rounded">trackProps(props)</code> diffs against the last recorded props.
          Changes whose values are deeply equal are not reported. Update events carry the reason{" "}
          <code className="bg-muted px-1 rounded">'props'</code> when a value in <code className="bg-muted px-1 rounded">props</code>{" "}
          changed, <code className="bg-muted px-1 rounded">'state'</code> when <code className="bg-muted px-1 rounded">trackState</code>{" "}
          reported a change for that render (from an event handler before it, or from an effect of that render), and
          otherwise <code className="bg-muted px-1 rounded">'parent'</code> (the parent re-rendered, or state or context
          you do not track changed). When the reason depends on the component's own effects, the update event is
          emitted once they have run, still before the state change it reports.
        </p>

        <CodeBlock
          code={`import { useEffect, useState } from 'react'
import { useLog } from '@oxog/reactlog'

export function SearchBox({ placeholder }: { placeholder: string }) {
  const { trackState, renderCount } = useLog('SearchBox', { props: { placeholder } })
  const [query, setQuery] = useState('')

  useEffect(() => trackState(0, query), [trackState, query])

  return (
    <input
      placeholder={\`\${placeholder} (render #\${renderCount})\`}
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
  )
}`}
          language="tsx"
        />
      </section>

      {/* useLogContext */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="uselogcontext">useLogContext / useOptionalLogContext</h2>
        <p className="text-muted-foreground">
          <code className="bg-muted px-1 rounded">useLogContext()</code> returns the provider's kernel and throws outside a
          provider. <code className="bg-muted px-1 rounded">useOptionalLogContext()</code> returns{" "}
          <code className="bg-muted px-1 rounded">null</code> instead. The raw context is exported as{" "}
          <code className="bg-muted px-1 rounded">ReactLogContext</code>. See{" "}
          <a href="#/docs/hooks" className="text-primary hover:underline">Hooks</a> for emitting your own events.
        </p>
      </section>

      {/* Metrics */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="metrics">useLogMetrics / useAllMetrics</h2>
        <p className="text-muted-foreground">
          Metrics derived from the log store, for one component name or for every tracked component
          instance. Use them in a different component than the one being measured: a component that renders
          its own metrics re-renders itself on every update.
        </p>

        <CodeBlock
          code={`interface ComponentMetrics {
  componentId: string
  componentName: string
  mountTime: number | null
  unmountTime: number | null
  lifetime: number | null
  updateCount: number
  renderCount: number
  lastUpdate: number | null
  isCurrentlyMounted: boolean
}`}
          language="typescript"
        />
      </section>

      {/* withLog */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="withlog">withLog / createWithLog</h2>
        <p className="text-muted-foreground">
          Wraps a component and calls <code className="bg-muted px-1 rounded">useLog</code> with its props, so the
          mount event contains the first props and every change is logged. The name defaults to the
          component's <code className="bg-muted px-1 rounded">displayName</code> or function name.
        </p>

        <CodeBlock
          code={`import { createWithLog, withLog } from '@oxog/reactlog'

function UserCard({ name, role }: { name: string; role: string }) {
  return <div>{name} ({role})</div>
}

export const LoggedUserCard = withLog(UserCard, { name: 'UserCard' })

// Shared defaults for several components
const withDebugLog = createWithLog({ trackState: false })
export const DebugUserCard = withDebugLog(UserCard)`}
          language="tsx"
        />
      </section>

      {/* Log */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="log">Log / createLogWrapper</h2>
        <p className="text-muted-foreground">
          A wrapper component. When its child is a single element, the child's props are tracked. The
          lifecycle logged is the wrapper's, which renders whenever its parent renders.
        </p>

        <CodeBlock
          code={`import { Log, createLogWrapper } from '@oxog/reactlog'

function Price({ amount }: { amount: number }) {
  return <span>{amount.toFixed(2)}</span>
}

export function Cart({ total }: { total: number }) {
  return (
    <Log name="Price">
      <Price amount={total} />
    </Log>
  )
}

// Or create a reusable wrapper
const LogPrice = createLogWrapper('Price', { trackProps: true })

export function Checkout({ total }: { total: number }) {
  return (
    <LogPrice>
      <Price amount={total} />
    </LogPrice>
  )
}`}
          language="tsx"
        />
      </section>

      {/* DebugPanel */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="debugpanel">DebugPanel</h2>
        <p className="text-muted-foreground">
          Renders a small fixed log viewer (last 100 entries, toggled with{" "}
          <code className="bg-muted px-1 rounded">shortcut</code>, default{" "}
          <code className="bg-muted px-1 rounded">ctrl+shift+l</code>). When the{" "}
          <code className="bg-muted px-1 rounded">panelUI</code> plugin is installed it renders nothing and opens or
          closes that panel instead. Props: <code className="bg-muted px-1 rounded">position</code>,{" "}
          <code className="bg-muted px-1 rounded">shortcut</code>, <code className="bg-muted px-1 rounded">draggable</code>,{" "}
          <code className="bg-muted px-1 rounded">resizable</code>, <code className="bg-muted px-1 rounded">defaultCollapsed</code>.
          Drag the header to move the panel (<code className="bg-muted px-1 rounded">draggable</code>, default true) and the
          bottom-right corner to resize it (<code className="bg-muted px-1 rounded">resizable</code>, default true).
        </p>
      </section>

      {/* Programmatic API */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="programmatic">Programmatic API</h2>
        <p className="text-muted-foreground">
          These functions use the kernel of the mounted <code className="bg-muted px-1 rounded">ReactLogProvider</code> (the
          most recently mounted one). Without a provider they return <code className="bg-muted px-1 rounded">null</code>,{" "}
          <code className="bg-muted px-1 rounded">[]</code>, <code className="bg-muted px-1 rounded">false</code>, an
          empty export, or do nothing.
        </p>

        <CodeBlock
          code={`function getKernel(): Kernel | null
function getLogs(): LogStore | null
function clearLogs(): void
function filterLogs(filter: LogFilter): LogEntry[]
function exportLogs(pretty?: boolean): string
function getPluginAPI<T>(pluginName: string): T | undefined
function isEnabled(): boolean
function enable(): void
function disable(): void`}
          language="typescript"
        />

        <CodeBlock
          code={`import { exportLogs, filterLogs, getPluginAPI } from '@oxog/reactlog'
import type { ConsoleOutputAPI } from '@oxog/reactlog'

// Mount events of components whose name starts with "User"
const mounts = filterLogs({ eventType: 'mount', componentName: /^User/ })
console.log(mounts.map((entry) => entry.formatted))

// JSON with entries, startTime, lastEntry, exportedAt and totalLogs
const json = exportLogs(true)
console.log(json.length > 0)

// Silence the console output plugin for a while
getPluginAPI<ConsoleOutputAPI>('console-output')?.pause()`}
          language="tsx"
        />
      </section>

      {/* createKernel */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="kernel">createKernel</h2>
        <p className="text-muted-foreground">
          The provider uses a <code className="bg-muted px-1 rounded">Kernel</code> internally; you can also create one
          yourself, for example to test a plugin without React. A bare kernel has no plugins
          (<code className="bg-muted px-1 rounded">installCorePlugins(kernel)</code> adds the core ones).
        </p>

        <CodeBlock
          code={`import { createKernel } from '@oxog/reactlog'

const kernel = createKernel({ maxLogs: 100 })
const base = { componentId: 'header-1', componentName: 'Header', timestamp: Date.now() }

kernel.emit({ ...base, type: 'mount', props: {}, initialState: {} })
kernel.emit({ ...base, type: 'update', reason: 'props', renderCount: 2 })
kernel.emit({ ...base, type: 'unmount', lifetime: 1200 })

for (const entry of kernel.getLogs().entries) {
  console.log(entry.level, entry.formatted)
}
// debug MOUNT Header
// debug UPDATE Header (props, render #2)
// info UNMOUNT Header (lifetime: 1200ms)`}
          language="typescript"
        />
      </section>

      {/* LogEntry */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="logentry">LogEntry and LogFilter</h2>
        <p className="text-muted-foreground">
          Every event that passes the <code className="bg-muted px-1 rounded">logLevel</code> threshold is stored as a{" "}
          <code className="bg-muted px-1 rounded">LogEntry</code>. Levels: <code className="bg-muted px-1 rounded">error</code> for
          error events, <code className="bg-muted px-1 rounded">info</code> for unmount and effect-cleanup,{" "}
          <code className="bg-muted px-1 rounded">debug</code> for everything else.
        </p>

        <CodeBlock
          code={`type EventType =
  | 'mount' | 'unmount' | 'update'
  | 'props-change' | 'state-change'
  | 'effect-run' | 'effect-cleanup'
  | 'context-change' | 'error' | 'log'

interface LogEntry {
  id: string
  timestamp: number
  componentId: string
  componentName: string
  event: KernelEvent // MountEvent | UpdateEvent | PropsChangeEvent | ...
  level: LogLevel
  formatted: string // e.g. "MOUNT Header"
}

interface LogFilter {
  componentName?: string | RegExp
  eventType?: EventType | EventType[]
  level?: LogLevel | LogLevel[]
  timeRange?: { start: number; end: number }
  limit?: number
}`}
          language="typescript"
        />
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          Need more details? Check out the{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">
            Plugins documentation
          </a>{" "}
          or{" "}
          <a href="#/docs/custom-plugins" className="text-primary hover:underline">
            create your own plugin
          </a>.
        </p>
      </div>
    </div>
  )
}
