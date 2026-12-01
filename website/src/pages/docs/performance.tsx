import { CodeBlock } from "@/components/code-block"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export function PerformancePage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">Performance Guide</h1>
        <p className="text-lg text-muted-foreground">
          How to keep ReactLog's cost low, and how to use it to find slow renders.
        </p>
      </div>

      {/* Production */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="production">Turn It Off in Production</h2>
          <Badge className="bg-green-500">Recommended</Badge>
        </div>
        <p className="text-muted-foreground">
          ReactLog is enabled by default in the browser and is not stripped from production builds.
        </p>

        <Card className="border-green-500/50 bg-green-500/5">
          <CardHeader>
            <CardTitle className="text-lg">Environment Check</CardTitle>
          </CardHeader>
          <CardContent>
            <CodeBlock
              code={`import { ReactLogProvider } from '@oxog/reactlog'

export function Root() {
  return (
    <ReactLogProvider enabled={process.env.NODE_ENV !== 'production'}>
      <YourApp />
    </ReactLogProvider>
  )
}`}
              language="tsx"
            />
            <p className="mt-4 text-sm text-muted-foreground">
              When disabled, <code className="bg-muted px-1 rounded">kernel.emit</code> returns immediately, nothing is
              stored or printed, and optional plugins are not installed. Components still run the{" "}
              <code className="bg-muted px-1 rounded">useLog</code> hooks (a few refs and effects per component), and the
              package is still in your bundle.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Leaving It Out of the Bundle</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground">
            ReactLog has no build-time removal. If it must not ship at all, keep the provider and{" "}
            <code className="bg-muted px-1 rounded">useLog</code> calls behind a module of your own that your bundler
            swaps for no-op versions in production builds (for example with an alias), so nothing imports{" "}
            <code className="bg-muted px-1 rounded">@oxog/reactlog</code> there.
          </CardContent>
        </Card>
      </section>

      {/* Memory */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="memory">Memory Is Bounded</h2>
        <p className="text-muted-foreground">
          ReactLog keeps events in memory, with fixed upper limits:
        </p>

        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left p-3 font-medium">What</th>
                <th className="text-left p-3 font-medium">Limit</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="p-3">Kernel log store</td>
                <td className="p-3"><code className="bg-muted px-1 rounded">options.maxLogs</code> entries (default 1000)</td>
              </tr>
              <tr className="border-t">
                <td className="p-3">Tracking plugins (lifecycle, props, state, effects, context, render timer, render chain)</td>
                <td className="p-3">1000 components, 100 history records per component</td>
              </tr>
              <tr className="border-t">
                <td className="p-3">Render timer's slowest-render list</td>
                <td className="p-3">1000 records</td>
              </tr>
              <tr className="border-t">
                <td className="p-3">Error tracker</td>
                <td className="p-3"><code className="bg-muted px-1 rounded">maxErrors</code> (default 100)</td>
              </tr>
              <tr className="border-t">
                <td className="p-3">Debug panel (panelUI)</td>
                <td className="p-3"><code className="bg-muted px-1 rounded">maxLogs</code> rows (default 500)</td>
              </tr>
              <tr className="border-t">
                <td className="p-3">Remote logger pending / failed buffers</td>
                <td className="p-3"><code className="bg-muted px-1 rounded">maxBufferSize</code> each (default 1000)</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="text-muted-foreground">
          Lower <code className="bg-muted px-1 rounded">maxLogs</code> on memory-constrained devices, or clear the store
          when you no longer need it:
        </p>

        <CodeBlock
          code={`import { clearLogs, getKernel } from '@oxog/reactlog'

// Keep fewer entries from now on
getKernel()?.configure({ maxLogs: 200 })

// Drop everything collected so far, e.g. after a route change
clearLogs()`}
          language="typescript"
        />
      </section>

      {/* Finding slow renders */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="slow-renders">Finding Slow Renders</h2>
        <p className="text-muted-foreground">
          <code className="bg-muted px-1 rounded">useLog</code> measures each render from the start of the component's
          render to its commit (including its children) and attaches it as{" "}
          <code className="bg-muted px-1 rounded">renderDuration</code> to mount and update events. The{" "}
          <code className="bg-muted px-1 rounded">renderTimer</code> plugin turns these into statistics and warnings.
          Durations measured in development builds are higher than in production builds.
        </p>

        <CodeBlock
          code={`import { useEffect } from 'react'
import { ReactLogProvider, getPluginAPI, useLog } from '@oxog/reactlog'
import type { RenderTimerAPI } from '@oxog/reactlog'
import { renderTimer } from '@oxog/reactlog/plugins'

const plugins = [renderTimer({ warnThreshold: 8, errorThreshold: 32 })]

function HeavyList({ items }: { items: string[] }) {
  const { componentId } = useLog('HeavyList', { props: { items } })

  useEffect(() => {
    const stats = getPluginAPI<RenderTimerAPI>('render-timer')?.getRenderTime(componentId)
    if (stats && stats.count > 0) {
      console.log(\`HeavyList: last \${stats.last.toFixed(1)} ms, avg \${stats.average.toFixed(1)} ms\`)
    }
  })

  return <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
}

export function Root() {
  return (
    <ReactLogProvider plugins={plugins}>
      <HeavyList items={['a', 'b', 'c']} />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      {/* Plugin Performance */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="plugins">Plugin Performance</h2>
        <p className="text-muted-foreground">
          Plugin hooks run synchronously inside <code className="bg-muted px-1 rounded">kernel.emit</code>, which runs in
          React effects. Defer heavy work and batch network requests.
        </p>

        <CodeBlock
          code={`import { createPlugin } from '@oxog/reactlog'
import type { LogEntry } from '@oxog/reactlog'

// Collects entries and processes them at most once per second
export function batchedAnalyticsPlugin(send: (entries: LogEntry[]) => void) {
  let queue: LogEntry[] = []
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    timer = null
    const batch = queue
    queue = []
    if (batch.length > 0) send(batch)
  }

  return createPlugin({
    name: 'batched-analytics',
    version: '1.0.0',
    hooks: {
      onLog(entry) {
        queue.push(entry)
        timer ??= setTimeout(flush, 1000)
      },
    },
    onUninstall() {
      if (timer) clearTimeout(timer)
      flush()
    },
  })
}`}
          language="typescript"
        />

        <p className="text-muted-foreground">
          For sending logs to a server, the built-in{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">remoteLogger</a> already batches, retries and
          bounds its buffers.
        </p>
      </section>

      {/* Filtering */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="filtering">Reducing Noise</h2>
        <p className="text-muted-foreground">
          Only components that call <code className="bg-muted px-1 rounded">useLog</code> (or are wrapped with{" "}
          <code className="bg-muted px-1 rounded">withLog</code> / <code className="bg-muted px-1 rounded">&lt;Log&gt;</code>) are logged, so
          the cheapest filter is not instrumenting high-frequency components. Beyond that:
        </p>

        <CodeBlock
          code={`import { useLayoutEffect } from 'react'
import { ReactLogProvider, useLogContext } from '@oxog/reactlog'
import type { ConsoleOutputAPI, Plugin } from '@oxog/reactlog'

// Print only some components; the log store still keeps everything above logLevel
function ConsoleFilter() {
  const kernel = useLogContext()
  useLayoutEffect(() => {
    kernel.getPlugin<Plugin & { api: ConsoleOutputAPI }>('console-output')?.api.configure({
      filter: { componentName: /^(?!VirtualRow|Cursor)/ },
    })
  }, [kernel])
  return null
}

export function Root() {
  return (
    // Store and print only unmounts, effect cleanups (info) and errors
    <ReactLogProvider options={{ logLevel: 'info' }}>
      <ConsoleFilter />
      <YourApp />
    </ReactLogProvider>
  )
}`}
          language="tsx"
        />
      </section>

      {/* Performance Checklist */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="checklist">Performance Checklist</h2>

        <div className="space-y-3">
          <Card>
            <CardContent className="flex items-start gap-3 pt-6">
              <span className="text-xl">✅</span>
              <div>
                <p className="font-medium">Disable in production</p>
                <p className="text-sm text-muted-foreground">Pass enabled=&#123;false&#125; outside development</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-3 pt-6">
              <span className="text-xl">✅</span>
              <div>
                <p className="font-medium">Instrument selectively</p>
                <p className="text-sm text-muted-foreground">Add useLog to the components you are investigating, not to every row of a list</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-3 pt-6">
              <span className="text-xl">✅</span>
              <div>
                <p className="font-medium">Limit history size</p>
                <p className="text-sm text-muted-foreground">Lower options.maxLogs if memory matters</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-3 pt-6">
              <span className="text-xl">✅</span>
              <div>
                <p className="font-medium">Filter what is printed or sent</p>
                <p className="text-sm text-muted-foreground">Use logLevel, the console output filter and the remote logger filter</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-start gap-3 pt-6">
              <span className="text-xl">✅</span>
              <div>
                <p className="font-medium">Keep plugins fast</p>
                <p className="text-sm text-muted-foreground">Defer heavy work and batch network requests</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          Have performance concerns? Check the{" "}
          <a href="#/docs/configuration" className="text-primary hover:underline">
            Configuration guide
          </a>{" "}
          for all available options.
        </p>
      </div>
    </div>
  )
}
