import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactLogProviderProps, Kernel, Plugin } from '../types'
import { createKernel } from '../kernel'
import { installCorePlugins } from '../plugins/core'
import { ReactLogContext, PluginsVersionContext } from './context'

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
 * ReactLogProvider component
 * Wraps the application and provides the kernel context.
 *
 * Optional plugins are installed in a (layout) effect rather than during
 * render, so that:
 * - React StrictMode's double render does not install them twice (e.g. two
 *   debug panels in the DOM),
 * - they are uninstalled (panel removed, timers/listeners released) when the
 *   provider unmounts or `enabled` becomes false,
 * - nothing touches the DOM during server rendering.
 * Layout effects run before any child's passive effects, so plugins still
 * receive the first mount events of children.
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
  const readyCalledForRef = useRef<Kernel | null>(null)
  const [pluginsVersion, setPluginsVersion] = useState(0)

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

  // Enable/disable, install/uninstall optional plugins, publish global kernel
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
      setPluginsVersion((v) => v + 1)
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

  // Handle options changes
  useEffect(() => {
    const config: Record<string, unknown> = {}
    if (options.maxLogs !== undefined) config['maxLogs'] = options.maxLogs
    if (options.logLevel !== undefined) config['logLevel'] = options.logLevel
    if (Object.keys(config).length > 0) {
      kernel.configure(config as Parameters<typeof kernel.configure>[0])
    }
  }, [options.maxLogs, options.logLevel, kernel])

  // Call onReady once per kernel, after optional plugins are installed.
  // The callback is read from a ref so an inline arrow function does not
  // trigger it on every render.
  useEffect(() => {
    if (!enabled || readyCalledForRef.current === kernel) return
    readyCalledForRef.current = kernel
    onReadyRef.current?.(kernel)
  }, [enabled, kernel])

  return (
    <ReactLogContext.Provider value={kernel}>
      <PluginsVersionContext.Provider value={pluginsVersion}>
        {children}
      </PluginsVersionContext.Provider>
    </ReactLogContext.Provider>
  )
}
