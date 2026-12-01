import { CodeBlock } from "@/components/code-block"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function HooksPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold mb-4">Hooks</h1>
        <p className="text-lg text-muted-foreground">
          ReactLog exports five hooks: <code className="bg-muted px-1 rounded">useLog</code>,{" "}
          <code className="bg-muted px-1 rounded">useLogContext</code>,{" "}
          <code className="bg-muted px-1 rounded">useOptionalLogContext</code>,{" "}
          <code className="bg-muted px-1 rounded">useLogMetrics</code> and{" "}
          <code className="bg-muted px-1 rounded">useAllMetrics</code>. All of them must be used inside a{" "}
          <code className="bg-muted px-1 rounded">ReactLogProvider</code> to log anything.
        </p>
      </div>

      {/* useLog */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="uselog">useLog</h2>
        <p className="text-muted-foreground">
          The primary hook. Logs mount, every committed re-render and unmount of the component that calls it.
        </p>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Basic Usage</CardTitle>
            <CardDescription>Add to any component to start logging</CardDescription>
          </CardHeader>
          <CardContent>
            <CodeBlock
              code={`import { useLog } from '@oxog/reactlog'

export function MyComponent() {
  useLog('MyComponent')

  return <div>Hello World</div>
}`}
              language="tsx"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">With Props Tracking</CardTitle>
            <CardDescription>
              Props passed in <code className="bg-muted px-1 rounded">props</code> are part of the mount event and
              diffed on every commit. Values that are deeply equal are not reported.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CodeBlock
              code={`import { useLog } from '@oxog/reactlog'

interface User {
  id: number
  name: string
}

export function UserCard({ user, onEdit }: { user: User; onEdit: () => void }) {
  useLog('UserCard', { props: { user, onEdit } })

  return (
    <div>
      <h2>{user.name}</h2>
      <button onClick={onEdit}>Edit</button>
    </div>
  )
}`}
              language="tsx"
            />
            <div className="bg-zinc-900 text-zinc-100 p-4 rounded-lg font-mono text-sm">
              <div className="text-zinc-500">{"// user changes from { id: 1, name: \"Ada\" } to { id: 1, name: \"Grace\" }"}</div>
              <div><span className="text-blue-400">🔃 UPDATE</span> UserCard (props, render #2)</div>
              <div><span className="text-orange-400">📦 PROPS</span> UserCard (1 change)</div>
              <div className="pl-4">user: {"{ id: 1, name: \"Ada\" }"} → {"{ id: 1, name: \"Grace\" }"}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">With State Tracking</CardTitle>
            <CardDescription>
              State is not intercepted. Report it with the returned{" "}
              <code className="bg-muted px-1 rounded">trackState(hookIndex, value)</code> after each commit.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <CodeBlock
              code={`import { useEffect, useState } from 'react'
import { useLog } from '@oxog/reactlog'

export function Counter() {
  const { trackState } = useLog('Counter')
  const [count, setCount] = useState(0)

  useEffect(() => trackState(0, count), [trackState, count])

  return (
    <button onClick={() => setCount((c) => c + 1)}>
      Count: {count}
    </button>
  )
}`}
              language="tsx"
            />
            <div className="bg-zinc-900 text-zinc-100 p-4 rounded-lg font-mono text-sm">
              <div><span className="text-green-400">⬆️ MOUNT</span> Counter</div>
              <div><span className="text-purple-400">📊 STATE</span> Counter [0] undefined → 0</div>
              <div><span className="text-blue-400">🔃 UPDATE</span> Counter (state, render #2)</div>
              <div><span className="text-purple-400">📊 STATE</span> Counter [0] 0 → 1</div>
            </div>
            <p className="text-sm text-muted-foreground">
              The reason in UPDATE lines is <code className="bg-muted px-1 rounded">state</code> when{" "}
              <code className="bg-muted px-1 rounded">trackState</code> reports a change for that render,{" "}
              <code className="bg-muted px-1 rounded">props</code> when a value passed in{" "}
              <code className="bg-muted px-1 rounded">props</code> changed, and{" "}
              <code className="bg-muted px-1 rounded">parent</code> when nothing ReactLog tracks changed.
            </p>
          </CardContent>
        </Card>
      </section>

      {/* useLogContext */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="uselogcontext">useLogContext</h2>
        <p className="text-muted-foreground">
          Returns the provider's kernel (throws outside a provider). Use it to emit the events ReactLog cannot
          see by itself, such as effect runs. The <code className="bg-muted px-1 rounded">componentId</code> returned by{" "}
          <code className="bg-muted px-1 rounded">useLog</code> ties the events to the component.
        </p>

        <CodeBlock
          code={`import { useEffect, useRef } from 'react'
import { useLog, useLogContext } from '@oxog/reactlog'

export function ChatRoom({ roomId }: { roomId: string }) {
  const { componentId } = useLog('ChatRoom', { props: { roomId } })
  const kernel = useLogContext()
  const prevRoomId = useRef<string | null>(null)

  useEffect(() => {
    const changed = prevRoomId.current !== null && prevRoomId.current !== roomId
    prevRoomId.current = roomId
    kernel.emit({
      type: 'effect-run',
      componentId,
      componentName: 'ChatRoom',
      timestamp: Date.now(),
      effectIndex: 0,
      dependencies: [roomId],
      dependenciesChanged: changed ? [0] : [],
    })

    const connection = connect(roomId)
    return () => connection.close()
  }, [kernel, componentId, roomId])

  return <h1>Room {roomId}</h1>
}`}
          language="tsx"
        />

        <div className="space-y-2">
          <h3 className="text-lg font-medium">Console Output</h3>
          <div className="bg-zinc-900 text-zinc-100 p-4 rounded-lg font-mono text-sm">
            <div><span className="text-green-400">⬆️ MOUNT</span> ChatRoom | 1 props</div>
            <div><span className="text-cyan-400">🔄 EFFECT RUN</span> ChatRoom [0] (mount)</div>
            <div className="text-zinc-500">{"// roomId changes from \"general\" to \"random\""}</div>
            <div><span className="text-blue-400">🔃 UPDATE</span> ChatRoom (props, render #2)</div>
            <div><span className="text-orange-400">📦 PROPS</span> ChatRoom (1 change)</div>
            <div className="pl-4">roomId: "general" → "random"</div>
            <div><span className="text-cyan-400">🔄 EFFECT RUN</span> ChatRoom [0] (deps changed: [0])</div>
          </div>
        </div>

        <p className="text-muted-foreground">
          Cleanups are reported the same way with <code className="bg-muted px-1 rounded">type: 'effect-cleanup'</code>,{" "}
          <code className="bg-muted px-1 rounded">effectIndex</code> and{" "}
          <code className="bg-muted px-1 rounded">reason: 'unmount' | 'deps-change'</code>. In StrictMode development
          builds React runs each effect twice on mount, so you will see the run twice.
        </p>
      </section>

      {/* useOptionalLogContext */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="useoptionallogcontext">useOptionalLogContext</h2>
        <p className="text-muted-foreground">
          Same as <code className="bg-muted px-1 rounded">useLogContext</code> but returns{" "}
          <code className="bg-muted px-1 rounded">null</code> outside a provider, for components that may be rendered
          without one.
        </p>

        <CodeBlock
          code={`import { useOptionalLogContext } from '@oxog/reactlog'

export function LogCount() {
  const kernel = useOptionalLogContext()
  if (!kernel) return null // rendered outside ReactLogProvider

  return <small>{kernel.getLogs().entries.length} log entries</small>
}`}
          language="tsx"
        />
      </section>

      {/* useLogMetrics */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="uselogmetrics">useLogMetrics</h2>
        <p className="text-muted-foreground">
          Metrics for a component name, computed from the log store and refreshed when that component logs.
          Returns <code className="bg-muted px-1 rounded">null</code> until it has logged something. Use it in a
          different component than the one being measured.
        </p>

        <CodeBlock
          code={`import { useLogMetrics } from '@oxog/reactlog'

export function CounterStats() {
  const metrics = useLogMetrics('Counter')
  if (!metrics) return <p>Counter has not mounted yet</p>

  return (
    <p>
      Counter: {metrics.renderCount} renders, {metrics.updateCount} updates,
      mounted: {String(metrics.isCurrentlyMounted)}
    </p>
  )
}`}
          language="tsx"
        />
      </section>

      {/* useAllMetrics */}
      <section className="space-y-4">
        <h2 className="text-2xl font-semibold" id="useallmetrics">useAllMetrics</h2>
        <p className="text-muted-foreground">
          The same metrics for every component instance in the log store.
        </p>

        <CodeBlock
          code={`import { useAllMetrics } from '@oxog/reactlog'

export function MetricsList() {
  const metrics = useAllMetrics()

  return (
    <ul>
      {metrics.map((m) => (
        <li key={m.componentId}>
          {m.componentName}: {m.renderCount} renders
        </li>
      ))}
    </ul>
  )
}`}
          language="tsx"
        />

        <Card className="border-blue-500/50 bg-blue-500/5">
          <CardHeader>
            <CardTitle className="text-lg">Production Tip</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground space-y-2">
            <p>
              Don't call hooks conditionally (it breaks the rules of hooks). Logging is on by default in the
              browser, also in production builds; turn it off at the provider instead. When disabled the hooks
              still run but emit nothing.
            </p>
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
          </CardContent>
        </Card>
      </section>

      <div className="border-t pt-8 mt-12">
        <p className="text-sm text-muted-foreground">
          See the{" "}
          <a href="#/docs/api" className="text-primary hover:underline">
            API Reference
          </a>{" "}
          for complete hook signatures and options.
        </p>
      </div>
    </div>
  )
}
