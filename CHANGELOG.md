# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- `ReactLogProvider`: an error thrown by `onReady` is logged with `console.error`.
  Before, it escaped from the provider's layout effect: React unmounted the app
  (or showed the nearest error boundary), the optional plugins were never
  uninstalled and `getKernel()` kept returning the dead kernel.
- A promise returned by a `kernel.on()` / `kernel.onLog()` handler, a plugin hook,
  `onReady` or `remoteLogger`'s `onSuccess` / `onError` that rejects is logged with
  `console.error`, like a thrown error. Before, it was an unhandled promise
  rejection, which stops a Node process (tests, SSR) by default.

## [1.2.5] - 2026-12-04

### Fixed

- `fileExporter`: the export summary `byComponent` counts components named
  `constructor`, `toString`, `__proto__` (or any other `Object.prototype` member)
  correctly. Before, such a name was counted as text like
  `"function Object() { [native code] }1"`, and `__proto__` was left out of the
  summary.

## [1.2.4] - 2026-12-04

### Fixed

- An option passed as `undefined` now keeps its default in `createKernel`,
  `consoleOutput` (and its `configure`), `remoteLogger`, `errorTracker`,
  `contextTracker`, `renderTimer`, `renderChain`, `panelUI` and `fileExporter`.
  It replaced the default, so for example `createKernel({ enabled: undefined })`
  logged nothing, `remoteLogger({ method: undefined })` sent a GET with a body
  that `fetch` rejects, `errorTracker({ maxErrors: undefined })` kept every
  error, and `panelUI({ shortcut: undefined })` threw on every key press.
- `remoteLogger({ batchInterval: Infinity })` (or any value above 2^31-1 ms) no
  longer sends each log on its own after about 1 ms. Timers clamp such delays,
  so batching was lost; logs are now sent when a batch is full, on `flush()`
  or when the page is hidden.

## [1.2.3] - 2026-12-03

### Fixed

- `deepEqual` (and so `diffProps` / `diffObjects`): an object referenced twice in
  a value, such as `{ selected: item, items: [item] }`, now equals a copy where the
  two references are separate equal objects, and Sets of objects match in any
  order. Both compared unequal, so props that were deep-equal were reported as a
  `props-change` with `isDeepEqual: false` and the update reason `'props'`.
- `formatDuration` (unmount lifetime in the console output): a value that rounds
  up to the next unit is shown in that unit, e.g. `999.96` is `1.00s` and
  `119999` is `2m 0.0s` (they were `1000.0ms` and `1m 60.0s`).

## [1.2.2] - 2026-12-02

## [1.2.1] - 2026-12-02

### Fixed

- **Global/sticky RegExp filters**: a `componentName` filter such as `/User/g`
  matched only every other entry, because `RegExp.test` resumes from the
  pattern's `lastIndex`. `filterLogs`, the console-output filter and the
  remote-logger filter now reset it, so `g`/`y` patterns match like plain ones.
- **Console output with `%` in data**: component names, state/props/context
  values and error messages containing `%s`, `%o`, `%c`, ... were read by the
  console as format substitutions, which printed the style strings inline
  (e.g. `"50'color: #888; font-size: 0.9em'ff"` for `"50%off"`). Such text is
  now printed verbatim, with and without `colors`.
- **CSV export**: component names (and ids) containing a comma, double quote or
  line break were written unquoted, shifting columns or splitting the row. They
  are now quoted per RFC 4180; ordinary values are unchanged.
- **CSV formula injection**: cells starting with `=`, `+`, `-`, `@`, a tab or a
  carriage return were opened as formulas by spreadsheet applications. Such
  cells are now prefixed with `'` (OWASP CSV injection guidance).
- **remote-logger `retryAttempts`**: `NaN` sent nothing, `Infinity` retried
  forever, and negative or fractional values changed the number of attempts.
  Values other than a non-negative integer now use the default of 3.
- **remote-logger after `uninstall()`**: a send that was still retrying kept
  retrying and stored its batch in the failed-log buffer of the uninstalled
  plugin (and kept its retry timer alive). In-flight sends now stop at
  uninstall without further attempts, callbacks or stored failures; the final
  best-effort flush of pending logs reports a failure through `onError` but no
  longer stores it.
- **`maxLogs`**: `NaN` and `Infinity` disabled log trimming, and a negative value
  dropped every log. Such values now use the default of 1000 (kernel,
  `ReactLogProvider` options, `configure()`); the panel UI's `maxLogs` falls
  back to 500 when it is not at least 1 (`0` and `NaN` showed every log).

## [1.2.0] - 2026-12-02

### Added

- `typesVersions` for TypeScript projects with `moduleResolution: "node"`
  (node10), which ignores `exports`: `@oxog/reactlog/plugins` now resolves to
  its type declarations there.

### Changed

- `@types/react` (`>=17.0.0`) is declared as an optional peer dependency: the
  type declarations import `react`, so TypeScript users need it. npm does not
  install optional peers; the runtime is unchanged.
- Type declarations: `HookState.prevValue` is declared `unknown` instead of
  `unknown | null` (the same type).
- Tooling: adopted oxog-standard (ESLint 10 with typescript-eslint type-checked
  rules, TypeScript 5.9, tsup 8.5, publint and Are The Types Wrong in
  `test:package`, managed CI and tag-triggered npm Trusted Publishing). Lint
  fixes in the sources only remove redundant type assertions and turn type-only
  imports into `import type`; the built JavaScript is unchanged apart from a
  bundler-internal identifier name.

## [1.1.1] - 2026-12-01

### Fixed

- **errorTracker** now records errors that an error boundary catches while
  the app first mounts. Optional plugins are installed before the children
  commit (previously after their `componentDidCatch`, so the console printed
  the error but `getErrorCount()` stayed 0). `onReady` now also runs before
  the children's first effects, so it can configure plugins before the first
  mount events are logged.
- **useLog**: update events report why the component re-rendered instead of
  always `props`: `props` when a value passed in `options.props` changed,
  `state` when `trackState()` reported a change for that commit (from an
  event handler or from an effect of the same commit), otherwise `parent`.
  An update whose reason is only known after the component's own effects
  have run is emitted at the end of that commit (in a microtask), still
  before the `state-change` event it was caused by.
- **useLog**: `options.name` was ignored; when given it is the name shown in
  the logs.
- **panelUI** and **DebugPanel**: `draggable` and `resizable` now work (they
  only changed the cursor). Drag the header to move the panel; drag the
  handle in the bottom-right corner to resize it. A drag no longer toggles
  `DebugPanel`. `panelUI`'s `setPosition()` moves a dragged panel back to the
  chosen corner.
- **fileExporter**: `format` and `includeMetadata` were ignored. The new
  `export(filename?)` downloads in the configured `format`, and
  `includeMetadata: false` leaves the `metadata` block out of JSON exports.

## [1.1.0] - 2026-11-30

### Fixed

- **StrictMode**: `useLog` no longer emits a phantom `unmount` right after
  mount under React 18 StrictMode, and the real unmount is reported again
  (1.0.1 lost it). Update events are counted once per commit, so
  `renderCount` no longer jumps by two in StrictMode.
- **StrictMode**: the programmatic API (`getKernel()`, `getLogs()`, ...)
  returned `null` after StrictMode's effect replay; it now keeps working.
- **Provider plugin lifecycle**: optional plugins are now installed in a
  layout effect instead of during render. The debug panel is no longer
  created twice under StrictMode, it is removed (with its keyboard listener)
  when `ReactLogProvider` unmounts, and it is not created at all when
  `enabled={false}`. Plugins still receive the first mount events.
- **Provider**: an inline `onReady` callback was called on every re-render;
  it is now called once per provider.
- **remote-logger**: logs below `batchSize` were never sent (the
  `batchInterval` timer only re-checked for a full batch); they are now sent
  when `batchInterval` elapses.
- **remote-logger**: a throwing `onSuccess` callback caused an already
  delivered batch to be retried and sent again; a throwing `transform`
  caused an unhandled promise rejection. Both are now reported without
  side effects.
- **remote-logger / exportLogs / fileExporter**: entries whose props contain
  circular structures (for example React elements passed as `children`) or
  `BigInt` values made `JSON.stringify` throw, so the whole batch/export
  failed. They are now serialized (`"[Circular]"`, decimal strings, ...).
- **remote-logger**: the failed-log buffer grew without limit while the
  endpoint was down; it is now capped (`maxBufferSize`, default 1000).
- **render-chain**: two components re-rendering each other alternately
  created a parent cycle; `getRootCause()` then looped forever and
  `visualizeChain()` recursed until stack overflow. Cycles are no longer
  created, re-parented nodes are detached from their old parent, and walks
  are guarded.
- **render-timer**: the time between two updates (idle time) was reported as
  render time, producing false "Slow render" warnings; each update also
  recomputed statistics over every past render (quadratic, and
  `Math.min(...times)` overflows the stack on very long sessions). Render
  time is now measured by `useLog` (`renderDuration`, render start to
  commit) and statistics are kept as running values.
- **Memory**: lifecycle-logger, props-tracker, state-tracker, effect-tracker,
  context-tracker, render-timer and render-chain kept per-component state
  and history forever. They now keep at most 1000 components and 100 history
  records per component.
- **panel-ui**: the filter input lost focus after every keystroke because
  each re-render replaced it; focus and caret are now preserved. Installing
  the same panel plugin instance twice no longer leaks a second panel.
- **context-tracker**: after uninstall + install (as happens when the
  provider is toggled) the contexts configured with `contexts: [...]` were
  forgotten.
- **Formatting**: emitting an event whose value is an invalid `Date` threw
  `RangeError: Invalid time value` from `kernel.emit`.
- **useLogMetrics / useAllMetrics**: no longer re-render their component for
  log entries that do not change the returned metrics.

### Added

- `useLog(name, { props })`: records the given props in the mount event and
  logs a props diff on every committed re-render. `withLog` and `<Log>` use
  it, so their mount events now include the initial props.
- `renderDuration` on `mount` / `update` events emitted by `useLog`.
- `remoteLogger` options `maxBufferSize` (default 1000) and `flushOnUnload`
  (default `true`): pending logs are sent with `navigator.sendBeacon` (or
  `fetch` with `keepalive` when custom headers are set) on `pagehide` /
  when the page becomes hidden. The batch timer is `unref`'d in Node.

### Changed

- `remoteLogger` sends a partial batch after `batchInterval` (previously
  never) — expect more, smaller requests on low-traffic pages.
- `withLog` / `<Log>`: the first props are part of the `mount` event instead
  of a separate `props-change` event listing every prop as added.
- Optional plugins are uninstalled when the provider unmounts or becomes
  disabled, and re-installed when it is enabled again.
- `react-dom` is now an optional peer dependency (the package never imports
  it).
- Packaging: shared code is emitted once in a chunk used by both entry
  points (`splitting: true`); `./package.json` is exported; README,
  CHANGELOG and LICENSE are included in the archive.
- Tooling: ESLint (including `react-hooks` rules), `check`,
  `test:package` (installs the packed archive and runs ESM/CJS/type checks
  and SSR smoke tests in plain Node), CI on Node 18–24, and a manual
  trusted-publishing workflow replacing the token-based release workflow.

### Documentation

- README: documents what is and is not tracked automatically (effects and
  context reads are not intercepted), that logging is enabled in production
  unless `enabled` is set, privacy considerations for remote logging, SSR and
  StrictMode behavior, and memory bounds.

---

## [1.0.1] - 2025-12-28

### Fixed

- **Build**: Fixed tsup build crash on Windows due to `publicDir` configuration issue
- **Debug Panel**: Fixed duplicate React key warning in Playground component's log entries
- **React 18**: Improved StrictMode double-invoke handling for more reliable behavior

### Changed

- **Test Coverage**: Achieved 100% test coverage (statements, lines, functions) with 580+ passing tests
- **Code Quality**: Added comprehensive unit tests for all kernel event types, deep equality, and formatting utilities
- **Type Safety**: Enhanced defensive code patterns with proper coverage ignore annotations

### Documentation

- Updated vitest coverage thresholds to enforce 100% coverage on statements, lines, and functions

---

## [1.0.0] - 2025-12-28

### Added

- Initial release of ReactLog
- **Micro-kernel architecture** with plugin system
- **Zero runtime dependencies** - everything implemented from scratch

#### Core Features
- `ReactLogProvider` - Main provider component
- `useLog` - Hook for tracking component lifecycle
- `useLogContext` - Hook to access kernel directly
- `useLogMetrics` - Hook for component metrics
- `Log` - Wrapper component for logging
- `DebugPanel` - Debug panel component
- `withLog` - Higher-order component

#### Core Plugins (Always Loaded)
- `lifecycle-logger` - Tracks mount, unmount, and update events
- `props-tracker` - Tracks props changes with diff analysis
- `state-tracker` - Tracks useState and useReducer changes
- `effect-tracker` - Tracks useEffect execution and cleanup
- `console-output` - Beautiful console output with colors and icons

#### Optional Plugins
- `contextTracker` - Tracks useContext value changes
- `errorTracker` - Tracks Error Boundary catches
- `renderTimer` - Measures render duration
- `renderChain` - Tracks parent→child render propagation
- `panelUI` - Debug panel overlay with Shadow DOM isolation
- `fileExporter` - Exports logs to JSON/CSV files
- `remoteLogger` - Sends logs to remote HTTP endpoint

#### Programmatic API
- `getKernel()` - Access kernel instance
- `getLogs()` - Get all logs
- `clearLogs()` - Clear all logs
- `filterLogs()` - Filter logs by criteria
- `exportLogs()` - Export logs as JSON
- `createPlugin()` - Create custom plugins

#### Developer Experience
- Full TypeScript support with strict mode
- Tree-shakeable exports
- ESM and CJS dual package
- React 17, 18, 19 compatibility
- StrictMode handling
