import type React from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactLogProviderProps, Kernel, Plugin } from '../types'
import { createKernel } from '../kernel'
import { installCorePlugins } from '../plugins/core'
import { ReactLogContext, PluginsVersionContext } from './context'
import { callReported } from '../utils/report'

/**
 * Global kernel reference for programmatic API
 */
let globalKernel: Kernel | null = null

/**
 * Get the global kernel instance
 */
export function getGlobalKernel(): Kernel | null {
  return globalKernel
}

/**
 * useLayoutEffect on the client, useEffect on the server (avoids React's
 * SSR warning; neither runs during server rendering anyway).
 */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Installs the provider's optional plugins and calls `onReady`.
 *
 * Rendered as the provider's first child so that its layout effect runs
 * before any layout-phase work of the children in the same commit: React
 * commits siblings in order, so error boundaries' `componentDidCatch`,
 * children's layout effects and all passive effects (where `useLog` emits
 * mount events) come after it. Plugins therefore see errors caught while
 * the app first mounts, and `onReady` runs before the children's effects.
 */
function PluginInstaller({
  kernel,
  enabled,
  pluginsRef,
  onReadyRef,
  onInstalled,
}: {
  kernel: Kernel
  enabled: boolean
  pluginsRef: React.MutableRefObject<Plugin[]>
  onReadyRef: React.MutableRefObject<ReactLogProviderProps['onReady']>
  onInstalled: () => void
}): null {
  const readyCalledForRef = useRef<Kernel | null>(null)

  useIsomorphicLayoutEffect(() => {
    globalKernel = kernel
    const installed: string[] = []

    if (enabled) {
      kernel.enable()
      for (const plugin of pluginsRef.current) {
        try {
          kernel.register(plugin)
          installed.push(plugin.name)
        } catch (error) {
          console.error(`[ReactLog] Failed to register plugin "${plugin.name}":`, error)
        }
      }
      onInstalled()

      // Call onReady once per kernel, after optional plugins are installed.
      // The callback is read from a ref so an inline arrow function does not
      // trigger it on every render.
      if (readyCalledForRef.current !== kernel) {
        readyCalledForRef.current = kernel
        // Nobody can catch an error thrown from this effect: report it, so it
        // neither unmounts the app nor skips the cleanup below
        callReported('[ReactLog] onReady callback threw:', () => onReadyRef.current?.(kernel))
      }
    } else {
      kernel.disable()
    }

    return () => {
      kernel.disable()
      for (const name of installed) {
        kernel.unregister(name)
      }
      if (globalKernel === kernel) {
        globalKernel = null
      }
    }
  }, [enabled, kernel])

  return null
}

/**
 * ReactLogProvider component
 * Wraps the application and provides the kernel context.
 *
 * Optional plugins are installed in a layout effect rather than during
 * render, so that:
 * - React StrictMode's double render does not install them twice (e.g. two
 *   debug panels in the DOM),
 * - they are uninstalled (panel removed, timers/listeners released) when the
 *   provider unmounts or `enabled` becomes false,
 * - nothing touches the DOM during server rendering.
 * The effect belongs to a component rendered before the children, so it runs
 * before the children's error boundaries and effects in the first commit.
 */
export function ReactLogProvider({
  children,
  enabled = typeof window !== 'undefined',
  plugins = [],
  options = {},
  onReady,
}: ReactLogProviderProps): React.ReactElement {
  // Plugins are read once, like the kernel itself.
  const pluginsRef = useRef<Plugin[]>(plugins)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const [pluginsVersion, setPluginsVersion] = useState(0)
  const bumpPluginsVersion = useCallback(() => setPluginsVersion((v) => v + 1), [])

  // Create kernel only once. Core plugins have no side effects outside the
  // kernel, so creating them during render is safe.
  const [kernel] = useState(() => {
    const k = createKernel({
      enabled,
      ...(options.maxLogs !== undefined && { maxLogs: options.maxLogs }),
      ...(options.logLevel !== undefined && { logLevel: options.logLevel }),
    })
    installCorePlugins(k)
    return k
  })

  // Handle options changes
  useEffect(() => {
    const config: Record<string, unknown> = {}
    if (options.maxLogs !== undefined) config['maxLogs'] = options.maxLogs
    if (options.logLevel !== undefined) config['logLevel'] = options.logLevel
    if (Object.keys(config).length > 0) {
      kernel.configure(config)
    }
  }, [options.maxLogs, options.logLevel, kernel])

  return (
    <ReactLogContext.Provider value={kernel}>
      <PluginsVersionContext.Provider value={pluginsVersion}>
        <PluginInstaller
          kernel={kernel}
          enabled={enabled}
          pluginsRef={pluginsRef}
          onReadyRef={onReadyRef}
          onInstalled={bumpPluginsVersion}
        />
        {children}
      </PluginsVersionContext.Provider>
    </ReactLogContext.Provider>
  )
}
