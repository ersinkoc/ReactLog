import { CodeBlock } from "@/components/code-block"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

export function CustomPluginsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">Creating Custom Plugins</h1>
        <p className="text-lg text-muted-foreground">
          A plugin is an object the kernel calls for every event. Pass it to{" "}
          <code className="bg-muted px-1 rounded">ReactLogProvider</code> in the <code className="bg-muted px-1 rounded">plugins</code> prop,
          or register it on a kernel you created yourself.
        </p>
      </div>

      {/* Plugin Interface */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="interface">Plugin Interface</h2>
        <p className="text-muted-foreground">
          Each event type has a hook. <code className="bg-muted px-1 rounded">onLog</code> receives the stored{" "}
          <code className="bg-muted px-1 rounded">LogEntry</code> (only entries at or above the provider's{" "}
          <code className="bg-muted px-1 rounded">logLevel</code>); the event hooks receive every event.
        </p>

        <CodeBlock
          code={`interface Plugin {
  name: string
  version: string
  type: 'core' | 'optional'
  install(kernel: Kernel): void
  uninstall(): void
  hooks?: PluginHooks
  api?: Record<string, unknown>
}

interface PluginHooks {
  onMount?: (event: MountEvent) => void
  onUnmount?: (event: UnmountEvent) => void
  onUpdate?: (event: UpdateEvent) => void
  onPropsChange?: (event: PropsChangeEvent) => void
  onStateChange?: (event: StateChangeEvent) => void
  onEffectRun?: (event: EffectRunEvent) => void
  onEffectCleanup?: (event: EffectCleanupEvent) => void
  onContextChange?: (event: ContextChangeEvent) => void
  onError?: (event: ErrorEvent) => void
  onLog?: (entry: LogEntry) => void
}`}
          language="typescript"
        />

        <p className="text-muted-foreground">
          <code className="bg-muted px-1 rounded">createPlugin(config)</code> builds this object for you:{" "}
          <code className="bg-muted px-1 rounded">name</code> and <code className="bg-muted px-1 rounded">version</code> are required,{" "}
          <code className="bg-muted px-1 rounded">type</code> defaults to <code className="bg-muted px-1 rounded">'optional'</code>, and{" "}
          <code className="bg-muted px-1 rounded">onInstall(kernel)</code> / <code className="bg-muted px-1 rounded">onUninstall()</code> become{" "}
          <code className="bg-muted px-1 rounded">install</code> / <code className="bg-muted px-1 rounded">uninstall</code>.
        </p>
      </section>

      {/* Basic Plugin */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="basic">Basic Plugin Example</h2>
        <p className="text-muted-foreground">
          A plugin that prints mount and unmount events.
        </p>

        <CodeBlock
          code={`import { createPlugin } from '@oxog/reactlog'

export const mountLogger = createPlugin({
  name: 'mount-logger',
  version: '1.0.0',
  hooks: {
    onMount(event) {
      console.log(\`✅ \${event.componentName} mounted\`)
    },
    onUnmount(event) {
      console.log(\`❌ \${event.componentName} unmounted after \${event.lifetime} ms\`)
    },
  },
})

// Usage: <ReactLogProvider plugins={[mountLogger]}>`}
          language="typescript"
        />
      </section>

      {/* Plugin with Options */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="options">Plugin with Options and an API</h2>
        <p className="text-muted-foreground">
          Use a factory function for options. Whatever you put in <code className="bg-muted px-1 rounded">api</code> is
          available through <code className="bg-muted px-1 rounded">getPluginAPI(name)</code>.
        </p>

        <CodeBlock
          code={`import { createPlugin, getPluginAPI } from '@oxog/reactlog'

interface SlowUpdateOptions {
  thresholdMs?: number
  onSlowUpdate?: (componentName: string, durationMs: number) => void
}

type SlowUpdateAPI = {
  getSlowUpdateCount(): number
  reset(): void
}

export function slowUpdatePlugin(options: SlowUpdateOptions = {}) {
  const { thresholdMs = 16, onSlowUpdate } = options
  let count = 0

  const api: SlowUpdateAPI = {
    getSlowUpdateCount: () => count,
    reset: () => {
      count = 0
    },
  }

  return createPlugin({
    name: 'slow-updates',
    version: '1.0.0',
    api,
    hooks: {
      onUpdate(event) {
        // renderDuration: render start to commit, measured by useLog
        const duration = event.renderDuration
        if (duration === undefined || duration < thresholdMs) return
        count++
        onSlowUpdate?.(event.componentName, duration)
      },
    },
  })
}

// Later, anywhere in the app:
export function reportSlowUpdates() {
  const slow = getPluginAPI<SlowUpdateAPI>('slow-updates')
  console.log('slow updates:', slow?.getSlowUpdateCount() ?? 0)
}`}
          language="typescript"
        />
      </section>

      {/* Plugin with State */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="state">Plugin with Internal State</h2>
        <p className="text-muted-foreground">
          Key per-component state by <code className="bg-muted px-1 rounded">componentId</code> (names are not unique),
          drop it on unmount and clear everything in <code className="bg-muted px-1 rounded">onUninstall</code>, which runs
          when the provider unmounts or is disabled.
        </p>

        <CodeBlock
          code={`// render-counter.ts
import { createPlugin } from '@oxog/reactlog'

export type RenderCounterAPI = {
  getRenderCount(componentId: string): number
}

export function renderCounterPlugin(warnAt = 100) {
  const renders = new Map<string, number>()

  const api: RenderCounterAPI = {
    getRenderCount: (componentId) => renders.get(componentId) ?? 0,
  }

  return createPlugin({
    name: 'render-counter',
    version: '1.0.0',
    api,
    hooks: {
      onMount(event) {
        renders.set(event.componentId, 1)
      },
      onUpdate(event) {
        const count = (renders.get(event.componentId) ?? 0) + 1
        renders.set(event.componentId, count)
        if (count === warnAt) {
          console.warn(\`⚠️ \${event.componentName} has rendered \${count} times\`)
        }
      },
      onUnmount(event) {
        renders.delete(event.componentId)
      },
    },
    onUninstall() {
      renders.clear()
    },
  })
}`}
          language="typescript"
        />
      </section>

      {/* Advanced: Error Tracking */}
      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-2xl font-semibold" id="error-reporting">Error Reporting Plugin</h2>
          <Badge variant="outline">Advanced</Badge>
        </div>
        <p className="text-muted-foreground">
          Forward <code className="bg-muted px-1 rounded">error</code> events (emitted from your error boundary, see{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">errorTracker</a>) to a reporting service,
          together with the last props ReactLog saw for that component.
        </p>

        <CodeBlock
          code={`import { createPlugin } from '@oxog/reactlog'

interface ErrorReport {
  componentName: string
  message: string
  componentStack: string | null | undefined
  lastProps: Record<string, unknown> | undefined
}

export function errorReportingPlugin(send: (report: ErrorReport) => void) {
  const lastProps = new Map<string, Record<string, unknown>>()

  return createPlugin({
    name: 'error-reporting',
    version: '1.0.0',
    hooks: {
      onMount(event) {
        lastProps.set(event.componentId, event.props)
      },
      onUnmount(event) {
        lastProps.delete(event.componentId)
      },
      onError(event) {
        send({
          componentName: event.componentName,
          message: event.error.message,
          componentStack: event.errorInfo.componentStack,
          lastProps: lastProps.get(event.componentId),
        })
      },
    },
    onUninstall() {
      lastProps.clear()
    },
  })
}`}
          language="typescript"
        />
      </section>

      {/* Testing Plugins */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="testing">Testing Your Plugin</h2>
        <p className="text-muted-foreground">
          Plugins don't need React to be tested: register them on a kernel from{" "}
          <code className="bg-muted px-1 rounded">createKernel()</code> and emit events. This works with any test runner;
          here with plain <code className="bg-muted px-1 rounded">node:assert</code>.
        </p>

        <CodeBlock
          code={`import assert from 'node:assert/strict'
import { createKernel } from '@oxog/reactlog'
import type { Plugin } from '@oxog/reactlog'
import { renderCounterPlugin, type RenderCounterAPI } from './render-counter'

const kernel = createKernel()
kernel.register(renderCounterPlugin())

const base = { componentId: 'list-1', componentName: 'List', timestamp: Date.now() }
kernel.emit({ ...base, type: 'mount', props: {}, initialState: {} })
kernel.emit({ ...base, type: 'update', reason: 'props', renderCount: 2 })
kernel.emit({ ...base, type: 'update', reason: 'props', renderCount: 3 })

const api = kernel.getPlugin<Plugin & { api: RenderCounterAPI }>('render-counter')?.api
assert.equal(api?.getRenderCount('list-1'), 3)

kernel.unregister('render-counter') // calls onUninstall
console.log('render-counter: ok')`}
          language="typescript"
        />
      </section>

      {/* Best Practices */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="best-practices">Best Practices</h2>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Use Unique Names</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              Registering a second plugin with the same name throws (the provider logs the error and skips it).
              The name is also how <code className="bg-muted px-1 rounded">getPluginAPI</code> and{" "}
              <code className="bg-muted px-1 rounded">kernel.unregister</code> find the plugin.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Clean Up in onUninstall</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              Release timers, listeners and DOM nodes and flush pending data there. The provider uninstalls optional
              plugins when it unmounts or <code className="bg-muted px-1 rounded">enabled</code> becomes false, and installs
              them again when it is re-enabled.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Keep Handlers Fast</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              Hooks run synchronously inside <code className="bg-muted px-1 rounded">kernel.emit</code>, which{" "}
              <code className="bg-muted px-1 rounded">useLog</code> calls from React effects. Queue heavy or network work
              and process it later.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Handle Errors Gracefully</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              A hook that throws synchronously is caught and logged as{" "}
              <code className="bg-muted px-1 rounded">[ReactLog] Plugin "name" hook error</code>; other plugins still run.
              Rejected promises are not caught for you, so handle them in the plugin.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Bound Your Memory</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground">
              Apps can mount thousands of component instances. Drop per-component state on unmount and cap any
              history you keep, as the built-in plugins do.
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Publishing */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="publishing">Publishing Your Plugin</h2>
        <p className="text-muted-foreground">
          Declare ReactLog as a peer dependency so the plugin uses the app's copy.
        </p>

        <CodeBlock
          code={`{
  "name": "reactlog-plugin-myfeature",
  "version": "1.0.0",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "peerDependencies": {
    "@oxog/reactlog": "^1.1.1"
  },
  "keywords": ["reactlog", "reactlog-plugin", "react", "debugging"]
}`}
          language="json"
        />
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          Check out the{" "}
          <a href="#/docs/plugins" className="text-primary hover:underline">
            built-in plugins
          </a>{" "}
          for more examples.
        </p>
      </div>
    </div>
  )
}
