# ReactLog

Zero-dependency React lifecycle debugger with micro-kernel plugin architecture.

## Features

- **Zero Dependencies** - No runtime dependencies, everything implemented from scratch
- **Micro-Kernel Architecture** - Minimal core with powerful plugin system
- **Beautiful Console Output** - Styled, collapsible log groups with icons
- **Full Lifecycle Tracking** - Mount, unmount, updates, props, state, effects
- **Debug Panel** - Optional floating UI panel with Shadow DOM isolation
- **Remote Logging** - Send logs to external endpoints
- **Export Functionality** - Export logs as JSON or CSV
- **Tree-Shakeable** - Only bundle what you use
- **TypeScript First** - Full type definitions included

## Installation

```bash
npm install @oxog/reactlog
```

```bash
yarn add @oxog/reactlog
```

```bash
pnpm add @oxog/reactlog
```

## Quick Start

```tsx
import { useEffect, useState } from 'react'
import { ReactLogProvider, useLog } from '@oxog/reactlog'

// Wrap your app with the provider
function App() {
  return (
    <ReactLogProvider enabled={process.env.NODE_ENV !== 'production'}>
      <MyComponent userId={123} />
    </ReactLogProvider>
  )
}

// Add logging to any component
function MyComponent({ userId }: { userId: number }) {
  // Pass the props you want recorded: they are included in the mount event
  // and every change between renders is logged as a props diff.
  const { trackState } = useLog('MyComponent', { props: { userId } })

  const [count, setCount] = useState(0)
  // optional: record a state value after each commit
  useEffect(() => trackState(0, count), [trackState, count])

  return (
    <button onClick={() => setCount(c => c + 1)}>
      Count: {count}
    </button>
  )
}
```

`withLog(Component)` and `<Log name="...">` pass the wrapped component's props
to `useLog` for you.

What is tracked automatically: mount, every committed re-render (update) and
unmount. Props are tracked when given via `props` (or `withLog` / `<Log>`),
state via `trackState`. Effects and context reads are **not** intercepted
automatically — the effect/context trackers record `effect-run`,
`effect-cleanup` and `context-change` events that you emit through the kernel
(`useLogContext().emit(...)`).

## Console Output

```
⬆️ MOUNT MyComponent | 1 props                 12:34:56.789
🔃 UPDATE MyComponent (props, render #2)       12:34:58.123
📦 PROPS MyComponent (1 change)                12:34:58.124
     userId: 123 → 456
⬇️ UNMOUNT MyComponent (lifetime: 4.67s)       12:35:01.456
```

## Production, privacy and SSR

- Logging is **enabled by default in the browser** (`enabled` defaults to
  `typeof window !== 'undefined'`); it is not stripped from production builds.
  Pass `enabled={process.env.NODE_ENV !== 'production'}` (or your bundler's
  equivalent) to turn it off. When disabled, nothing is logged and optional
  plugins (debug panel, remote logger, ...) are not installed.
- Logged events contain the props and state values you track. They are printed
  to the console and, with `remoteLogger`, sent to your endpoint. Use
  `remoteLogger({ filter, transform })` to drop or redact sensitive fields.
- Safe to import and render on the server: nothing touches `window` or
  `document` at import time or during server rendering.
- React StrictMode: the development-only double render / effect replay does
  not produce duplicate mount or phantom unmount events.
- Memory is bounded: the kernel keeps the last `maxLogs` (default 1000)
  entries, tracking plugins keep history for at most 1000 components and 100
  records per component, the debug panel keeps at most `maxLogs` (500) rows
  and the remote logger buffers at most `maxBufferSize` (1000) entries.

## Core Plugins (Always Loaded)

1. **lifecycle-logger** - Tracks mount, unmount, and update events
2. **props-tracker** - Tracks props changes (from `useLog({ props })`, `withLog`, `<Log>`, `trackProps`) with diff analysis
3. **state-tracker** - Tracks state values reported with `trackState`
4. **effect-tracker** - Records `effect-run` / `effect-cleanup` events emitted through the kernel
5. **console-output** - Formats beautiful console logs

## Optional Plugins

```tsx
import { panelUI, fileExporter, remoteLogger } from '@oxog/reactlog/plugins'

<ReactLogProvider plugins={[
  panelUI({ position: 'bottom-right' }),
  fileExporter({ format: 'json' }),
  remoteLogger({ endpoint: 'https://logs.example.com' }),
]}>
  <App />
</ReactLogProvider>
```

The `plugins` array is read once, when the provider mounts. Plugins are
installed while the provider is mounted and enabled, and uninstalled (the
panel is removed from the DOM, timers and listeners are released) when it
unmounts or `enabled` becomes `false`.

- **context-tracker** - Records `context-change` events emitted through the kernel
- **error-tracker** - Tracks Error Boundary catches
- **render-timer** - Measures render duration (time from a component's render start to commit, including its children)
- **render-chain** - Tracks parent→child render propagation
- **panel-ui** - Debug panel overlay with Shadow DOM
- **file-exporter** - Export logs to JSON/CSV
- **remote-logger** - Send logs to remote endpoint: batches of `batchSize`
  or whatever is pending after `batchInterval` ms, retries with backoff,
  circular/BigInt values in props are serialized safely, and pending logs are
  sent with `navigator.sendBeacon` (or `fetch` with `keepalive`) when the page
  is hidden or unloaded (`flushOnUnload`, default `true`)

## API Reference

### Components

- `<ReactLogProvider>` - Main provider component
- `<DebugPanel>` - Debug panel (requires panelUI plugin)
- `<Log>` - Wrapper component for logging

### Hooks

- `useLog(name, options)` - Main debug hook
- `useLogContext()` - Access kernel directly
- `useLogMetrics(componentName)` - Get metrics for a component (use it in a
  different component than the one being measured: a component that renders
  its own metrics re-renders itself on every update)

### HOC

- `withLog(Component, options)` - Higher-order component wrapper

### Programmatic API

- `getKernel()` - Access kernel instance
- `getLogs()` - Get all logs
- `clearLogs()` - Clear all logs
- `filterLogs(filter)` - Filter logs
- `exportLogs()` - Export as JSON string
- `createPlugin(config)` - Create custom plugin

## Creating Custom Plugins

```tsx
import { createPlugin } from '@oxog/reactlog'

const analyticsPlugin = createPlugin({
  name: 'my-analytics',
  version: '1.0.0',
  type: 'optional',
  hooks: {
    onMount: (event) => {
      analytics.track('component_mount', {
        name: event.componentName,
      })
    },
    onError: (event) => {
      errorReporter.capture(event.error)
    },
  },
})
```

Errors thrown by plugin hooks, `kernel.on()` / `kernel.onLog()` handlers, the
provider's `onReady` and `remoteLogger`'s `onSuccess` / `onError` (or a promise
they return that rejects) are logged with `console.error` and a `[ReactLog]`
prefix; they don't stop the other plugins and handlers. A plugin whose
`install()` throws is logged and stays registered but disabled.

## Documentation

Full documentation available at [https://reactlog.oxog.dev](https://reactlog.oxog.dev)

## License

MIT
