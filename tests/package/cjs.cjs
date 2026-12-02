// CommonJS smoke test against the installed package.
const assert = require('node:assert/strict')
const React = require('react')
const { renderToString } = require('react-dom/server')
const { ReactLogProvider, useLog, createKernel, Kernel } = require('@oxog/reactlog')
const { panelUI, errorTracker } = require('@oxog/reactlog/plugins')

function App() {
  useLog('App')
  return React.createElement('p', null, 'hi')
}
const html = renderToString(
  React.createElement(ReactLogProvider, { plugins: [panelUI()] }, React.createElement(App))
)
assert.equal(html, '<p>hi</p>')

const kernel = createKernel()
assert.ok(kernel instanceof Kernel)
const tracker = errorTracker()
kernel.register(tracker)
kernel.emit({
  type: 'error',
  componentId: 'c',
  componentName: 'C',
  timestamp: 1,
  error: new Error('x'),
  errorInfo: { componentStack: '' },
  recovered: false,
})
assert.equal(tracker.api.getErrorCount(), 1)
console.log('CJS smoke ok')
