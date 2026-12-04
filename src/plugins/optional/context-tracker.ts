import type {
  Plugin,
  Kernel,
  ContextChangeEvent,
  ContextTrackerOptions,
  ContextTrackerAPI,
  ContextRecord,
} from '../../types'
import {
  setBounded,
  pushBounded,
  MAX_TRACKED_COMPONENTS,
  MAX_HISTORY_PER_COMPONENT,
} from '../../utils'
import { withDefaults } from '../../utils/options'

/**
 * Component context data
 */
interface ComponentContext {
  componentId: string
  componentName: string
  contexts: Map<string, unknown>
  history: Map<string, ContextRecord[]>
}

/**
 * Default options for context tracker
 */
const DEFAULT_OPTIONS: ContextTrackerOptions = {
  contexts: undefined,
  trackAll: true,
}

/**
 * Creates the context-tracker plugin
 * Tracks useContext value changes
 */
export function contextTracker(
  userOptions: Partial<ContextTrackerOptions> = {}
): Plugin & { api: ContextTrackerAPI } {
  const options: ContextTrackerOptions = withDefaults(DEFAULT_OPTIONS, userOptions)
  const components = new Map<string, ComponentContext>()
  const trackedContexts = new Set<string>()

  // Initialize tracked contexts from options
  function resetTrackedContexts(): void {
    trackedContexts.clear()
    if (options.contexts) {
      for (const ctx of options.contexts) {
        trackedContexts.add(ctx)
      }
    }
  }
  resetTrackedContexts()

  function shouldTrack(contextName: string): boolean {
    if (options.trackAll) return true
    return trackedContexts.has(contextName)
  }

  const api: ContextTrackerAPI = {
    getContextValue(componentId: string, contextName: string): unknown {
      const component = components.get(componentId)
      return component?.contexts.get(contextName)
    },

    getContextHistory(componentId: string, contextName: string): ContextRecord[] {
      const component = components.get(componentId)
      return component?.history.get(contextName) ?? []
    },

    getTrackedContexts(): string[] {
      return Array.from(trackedContexts)
    },
  }

  const plugin: Plugin = {
    name: 'context-tracker',
    version: '1.0.0',
    type: 'optional',

    install(_k: Kernel): void {
      // Plugin installed
    },

    uninstall(): void {
      components.clear()
      // Keep the configured contexts so a re-install keeps tracking them
      resetTrackedContexts()
    },

    hooks: {
      onContextChange(event: ContextChangeEvent): void {
        if (!shouldTrack(event.contextName)) return

        // Track context name
        trackedContexts.add(event.contextName)

        // Ensure component exists
        let component = components.get(event.componentId)
        if (!component) {
          component = {
            componentId: event.componentId,
            componentName: event.componentName,
            contexts: new Map(),
            history: new Map(),
          }
          setBounded(components, event.componentId, component, MAX_TRACKED_COMPONENTS)
        }

        // Update current context value
        component.contexts.set(event.contextName, event.nextValue)

        // Add to history
        let contextHistory = component.history.get(event.contextName)
        if (!contextHistory) {
          contextHistory = []
          component.history.set(event.contextName, contextHistory)
        }

        pushBounded(
          contextHistory,
          {
            timestamp: event.timestamp,
            contextName: event.contextName,
            prevValue: event.prevValue,
            nextValue: event.nextValue,
          },
          MAX_HISTORY_PER_COMPONENT
        )
      },
    },

    api: api as unknown as Record<string, unknown>,
  }

  return plugin as Plugin & { api: ContextTrackerAPI }
}
