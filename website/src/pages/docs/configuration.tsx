import { CodeBlock } from "@/components/code-block"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function ConfigurationPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">Configuration</h1>
        <p className="text-lg text-muted-foreground">
          ReactLog is configured through the props of <code className="bg-muted px-1 rounded">ReactLogProvider</code>,
          the options of each plugin, and a few runtime functions. There is no global configuration call.
        </p>
      </div>

      {/* Provider Configuration */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="provider">Provider Configuration</h2>
        <p className="text-muted-foreground">
          Set ReactLog up once, around your app.
        </p>

        <CodeBlock
          code={`// src/main.tsx
import { ReactLogProvider } from '@oxog/reactlog'
import { panelUI } from '@oxog/reactlog/plugins'

const plugins = [panelUI()]

export function Root() {
  return (
    <ReactLogProvider
      // Logging is on by default in the browser, also in production builds
      enabled={process.env.NODE_ENV !== 'production'}
      // Optional plugins, read once when the provider mounts
      plugins={plugins}
      options={{
        // Entries kept in memory (default 1000)
        maxLogs: 1000,
        // Minimum level stored and printed (default 'debug')
        logLevel: 'debug',
      }}
      // Called once, after optional plugins are installed
      onReady={(kernel) => console.log('ReactLog ready', kernel.isEnabled())}
    >
      <YourApp />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      {/* Configuration Options */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="options">Configuration Options</h2>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-mono">enabled</CardTitle>
              <CardDescription>Type: boolean | Default: typeof window !== 'undefined'</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-muted-foreground">
              <p>
                When false, no events are logged and optional plugins (debug panel, remote logger, ...) are not
                installed. Changing it at runtime installs or uninstalls them. The hooks still run but emit nothing.
                With Vite you can use <code className="bg-muted px-1 rounded">import.meta.env.DEV</code> instead of{" "}
                <code className="bg-muted px-1 rounded">process.env.NODE_ENV</code>.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-mono">options.logLevel</CardTitle>
              <CardDescription>Type: 'debug' | 'info' | 'warn' | 'error' | Default: 'debug'</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-muted-foreground">
              <p>
                Each event gets a level: <code className="bg-muted px-1 rounded">error</code> for error events,{" "}
                <code className="bg-muted px-1 rounded">info</code> for unmount and effect-cleanup,{" "}
                <code className="bg-muted px-1 rounded">debug</code> for everything else. Events below{" "}
                <code className="bg-muted px-1 rounded">logLevel</code> are not stored and not passed to{" "}
                <code className="bg-muted px-1 rounded">onLog</code> consumers (console output, debug panel, remote logger,
                metrics hooks). Plugin event hooks such as the trackers, render timer and error tracker still receive them.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-mono">options.maxLogs</CardTitle>
              <CardDescription>Type: number | Default: 1000</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-muted-foreground">
              <p>
                Maximum number of entries in the kernel's log store. The oldest entries are removed when the limit is
                reached.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-mono">plugins</CardTitle>
              <CardDescription>Type: Plugin[] | Default: []</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-muted-foreground">
              <p>
                Optional plugins from <code className="bg-muted px-1 rounded">@oxog/reactlog/plugins</code> or your own
                (see <a href="#/docs/custom-plugins" className="text-primary hover:underline">Custom Plugins</a>). The array
                is read once; later changes to the prop are ignored.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-mono">onReady</CardTitle>
              <CardDescription>Type: (kernel: Kernel) =&gt; void</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-muted-foreground">
              <p>
                Called once per provider while it is enabled, after the optional plugins are installed. An inline
                function is fine: it is not called again on re-render. It runs before the children's first effects,
                so plugin settings made here (for example console-output filters) apply to their mount events.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Environment-based Configuration */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="environment">Environment-based Configuration</h2>
        <p className="text-muted-foreground">
          Choose plugins and options per environment.
        </p>

        <CodeBlock
          code={`// src/reactlog.tsx
import type { ReactNode } from 'react'
import { ReactLogProvider } from '@oxog/reactlog'
import { panelUI, remoteLogger, renderTimer } from '@oxog/reactlog/plugins'

const isDev = process.env.NODE_ENV === 'development'
const isStaging = process.env.APP_ENV === 'staging'

const plugins = isStaging
  ? [remoteLogger({ endpoint: '/api/client-logs', filter: { level: ['warn', 'error'] } })]
  : isDev
    ? [renderTimer(), panelUI()]
    : []

export function DebugRoot({ children }: { children: ReactNode }) {
  return (
    <ReactLogProvider
      enabled={isDev || isStaging}
      plugins={plugins}
      options={{ maxLogs: isDev ? 1000 : 200, logLevel: isDev ? 'debug' : 'warn' }}
    >
      {children}
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      {/* Per-Component Configuration */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="per-component">Per-Component Configuration</h2>
        <p className="text-muted-foreground">
          <code className="bg-muted px-1 rounded">useLog</code>, <code className="bg-muted px-1 rounded">withLog</code> and{" "}
          <code className="bg-muted px-1 rounded">&lt;Log&gt;</code> accept <code className="bg-muted px-1 rounded">trackProps</code> and{" "}
          <code className="bg-muted px-1 rounded">trackState</code> (both default to true).
        </p>

        <CodeBlock
          code={`import { useLog, withLog } from '@oxog/reactlog'

interface Row {
  id: number
  label: string
}

// Log mount/update/unmount only, never the (large) props
export function DataGrid({ rows }: { rows: Row[] }) {
  useLog('DataGrid', { props: { rows }, trackProps: false })
  return <table><tbody>{rows.map((r) => <tr key={r.id}><td>{r.label}</td></tr>)}</tbody></table>
}

function Badge({ label }: { label: string }) {
  return <span>{label}</span>
}

export const LoggedBadge = withLog(Badge, { name: 'Badge', trackState: false })`}
          language="tsx"
        />
      </section>

      {/* Runtime Configuration */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="runtime">Runtime Configuration</h2>
        <p className="text-muted-foreground">
          Change configuration while the app runs. <code className="bg-muted px-1 rounded">enable()</code> and{" "}
          <code className="bg-muted px-1 rounded">disable()</code> switch event logging on the kernel only; optional plugins
          stay installed. Use the provider's <code className="bg-muted px-1 rounded">enabled</code> prop to install or
          remove them.
        </p>

        <CodeBlock
          code={`import { disable, enable, getKernel, getPluginAPI, isEnabled } from '@oxog/reactlog'
import type { ConsoleOutputAPI } from '@oxog/reactlog'

export function toggleLogging() {
  if (isEnabled()) disable()
  else enable()
}

export function onlyWarnings() {
  getKernel()?.configure({ logLevel: 'warn', maxLogs: 200 })
}

export function focusOn(componentName: string) {
  getPluginAPI<ConsoleOutputAPI>('console-output')?.configure({
    filter: { componentName },
  })
}`}
          language="typescript"
        />

        <Card className="border-blue-500/50 bg-blue-500/5">
          <CardHeader>
            <CardTitle className="text-lg">Browser Console Access</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground">
            <p>You can expose the programmatic API on window for console debugging:</p>
            <CodeBlock
              code={`import { clearLogs, disable, enable, exportLogs, filterLogs, getKernel } from '@oxog/reactlog'

declare global {
  interface Window {
    reactlog?: Record<string, unknown>
  }
}

if (process.env.NODE_ENV !== 'production') {
  window.reactlog = { enable, disable, clearLogs, filterLogs, exportLogs, getKernel }
}`}
              language="typescript"
            />
          </CardContent>
        </Card>
      </section>

      {/* Recommended Configurations */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="presets">Example Configurations</h2>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Low Noise</CardTitle>
              <CardDescription>Console output for a few components only</CardDescription>
            </CardHeader>
            <CardContent>
              <CodeBlock
                code={`import { useLayoutEffect } from 'react'
import { ReactLogProvider, useLogContext } from '@oxog/reactlog'
import type { ConsoleOutputAPI, Plugin } from '@oxog/reactlog'

function ConsoleSettings() {
  const kernel = useLogContext()
  useLayoutEffect(() => {
    kernel.getPlugin<Plugin & { api: ConsoleOutputAPI }>('console-output')?.api.configure({
      timestamp: false,
      filter: { componentName: /^(Cart|Checkout)$/ },
    })
  }, [kernel])
  return null
}

export function Root() {
  return (
    <ReactLogProvider>
      <ConsoleSettings />
      <YourApp />
    </ReactLogProvider>
  )
}`}
                language="tsx"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Performance Focused</CardTitle>
              <CardDescription>Render timings without lifecycle lines in the console</CardDescription>
            </CardHeader>
            <CardContent>
              <CodeBlock
                code={`import { useLayoutEffect } from 'react'
import { ReactLogProvider, useLogContext } from '@oxog/reactlog'
import type { ConsoleOutputAPI, Plugin } from '@oxog/reactlog'
import { renderChain, renderTimer } from '@oxog/reactlog/plugins'

const plugins = [renderTimer({ warnThreshold: 8, errorThreshold: 32 }), renderChain()]

function MuteConsoleOutput() {
  const kernel = useLogContext()
  useLayoutEffect(() => {
    kernel.getPlugin<Plugin & { api: ConsoleOutputAPI }>('console-output')?.api.pause()
  }, [kernel])
  return null
}

export function Root() {
  return (
    <ReactLogProvider plugins={plugins}>
      <MuteConsoleOutput />
      <YourApp />
    </ReactLogProvider>
  )
}`}
                language="tsx"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Full Debugging</CardTitle>
              <CardDescription>Everything on, with the panel and file export</CardDescription>
            </CardHeader>
            <CardContent>
              <CodeBlock
                code={`import { ReactLogProvider } from '@oxog/reactlog'
import {
  contextTracker,
  errorTracker,
  fileExporter,
  panelUI,
  renderChain,
  renderTimer,
} from '@oxog/reactlog/plugins'

const plugins = [
  renderTimer(),
  renderChain(),
  contextTracker(),
  errorTracker(),
  panelUI({ theme: 'auto' }),
  fileExporter(),
]

export function Root() {
  return (
    <ReactLogProvider plugins={plugins} options={{ maxLogs: 2000 }}>
      <YourApp />
    </ReactLogProvider>
  )
}`}
                language="tsx"
              />
            </CardContent>
          </Card>
        </div>
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          See the{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">
            Plugins documentation
          </a>{" "}
          for plugin-specific configuration options.
        </p>
      </div>
    </div>
  )
}
