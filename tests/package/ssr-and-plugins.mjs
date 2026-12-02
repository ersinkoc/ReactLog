// Smoke test against the installed package (ESM), run by scripts/check-package.mjs.
// Proves the package is SSR-safe: importing it and rendering on the server
// in plain Node (no window/document) works and touches no DOM.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import React from 'react'
import { renderToString } from 'react-dom/server'
import {
  ReactLogProvider,
  useLog,
  withLog,
  createPlugin,
  createKernel,
  getKernel,
  exportLogs,
} from '@oxog/reactlog'
import { panelUI, remoteLogger, fileExporter, renderTimer } from '@oxog/reactlog/plugins'

assert.equal(typeof globalThis.window, 'undefined')
assert.equal(typeof globalThis.document, 'undefined')

// Server render with every DOM-touching plugin configured
function Counter({ start }) {
  useLog('Counter', { props: { start } })
  return React.createElement('span', null, String(start))
}
const Logged = withLog(Counter, { name: 'LoggedCounter' })
const html = renderToString(
  React.createElement(
    ReactLogProvider,
    { plugins: [panelUI(), remoteLogger({ endpoint: 'https://logs.invalid/' }), fileExporter()] },
    React.createElement(Logged, { start: 3 })
  )
)
assert.equal(html, '<span>3</span>')
assert.equal(getKernel(), null, 'no global kernel is published during SSR')
assert.equal(JSON.parse(exportLogs()).entries.length, 0)

// README "Creating Custom Plugins" example
const seen = []
const analyticsPlugin = createPlugin({
  name: 'my-analytics',
  version: '1.0.0',
  type: 'optional',
  hooks: {
    onMount: (event) => seen.push(['mount', event.componentName]),
    onError: (event) => seen.push(['error', event.error.message]),
  },
})
const kernel = createKernel()
kernel.register(analyticsPlugin)
kernel.register(renderTimer({ warnThreshold: 1e9, errorThreshold: 1e9 }))
kernel.emit({
  type: 'mount',
  componentId: 'a',
  componentName: 'A',
  timestamp: Date.now(),
  props: {},
  initialState: {},
  renderDuration: 2,
})
kernel.emit({
  type: 'error',
  componentId: 'a',
  componentName: 'A',
  timestamp: Date.now(),
  error: new Error('boom'),
  errorInfo: { componentStack: '' },
  recovered: false,
})
assert.deepEqual(seen, [
  ['mount', 'A'],
  ['error', 'boom'],
])
assert.equal(kernel.getPlugin('render-timer').api.getRenderTime('a').last, 2)

// remote-logger: a partial batch is sent after batchInterval, with circular props
const bodies = []
globalThis.fetch = async (_url, init) => {
  bodies.push(JSON.parse(init.body))
  return { ok: true, status: 200 }
}
const remote = remoteLogger({ endpoint: 'https://logs.invalid/', batchSize: 10, batchInterval: 20 })
const k2 = createKernel()
k2.register(remote)
const circular = { name: 'x' }
circular.self = circular
k2.emit({
  type: 'mount',
  componentId: 'b',
  componentName: 'B',
  timestamp: Date.now(),
  props: { circular },
  initialState: {},
})
await new Promise((r) => setTimeout(r, 60))
assert.equal(bodies.length, 1)
assert.equal(bodies[0][0].event.props.circular.self, '[Circular]')
k2.destroy()

// Both entries share one chunk for kernel/utils code (splitting: true)
const require = createRequire(import.meta.url)
const indexFile = readFileSync(
  require.resolve('@oxog/reactlog').replace(/index\.cjs$/, 'index.js'),
  'utf8'
)
const pluginsFile = readFileSync(
  require.resolve('@oxog/reactlog/plugins').replace(/index\.cjs$/, 'index.js'),
  'utf8'
)
const chunkOf = (src) => (src.match(/from '\.{1,2}\/(?:\.\.\/)?(chunk-[\w-]+\.js)'/) ?? [])[1]
assert.ok(chunkOf(indexFile), 'index imports the shared chunk')
assert.equal(chunkOf(indexFile), chunkOf(pluginsFile))

console.log('ESM smoke ok')
