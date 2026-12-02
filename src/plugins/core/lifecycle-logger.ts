import type {
  Plugin,
  Kernel,
  MountEvent,
  UnmountEvent,
  UpdateEvent,
  LifecycleLoggerAPI,
  LifecycleRecord,
} from '../../types'
import {
  setBounded,
  pushBounded,
  MAX_TRACKED_COMPONENTS,
  MAX_HISTORY_PER_COMPONENT,
} from '../../utils'

/**
 * Component lifecycle data
 */
interface ComponentLifecycle {
  componentId: string
  componentName: string
  mountTime: number
  unmountTime: number | null
  updateCount: number
  history: LifecycleRecord[]
}

/**
 * Creates the lifecycle-logger plugin
 * Tracks mount, unmount, and update events for components
 */
export function lifecycleLogger(): Plugin & { api: LifecycleLoggerAPI } {
  const components = new Map<string, ComponentLifecycle>()

  const api: LifecycleLoggerAPI = {
    getMountTime(componentId: string): number | null {
      return components.get(componentId)?.mountTime ?? null
    },

    getUnmountTime(componentId: string): number | null {
      return components.get(componentId)?.unmountTime ?? null
    },

    getLifetime(componentId: string): number | null {
      const component = components.get(componentId)
      if (!component) return null
      const endTime = component.unmountTime ?? Date.now()
      return endTime - component.mountTime
    },

    getUpdateCount(componentId: string): number {
      return components.get(componentId)?.updateCount ?? 0
    },

    isCurrentlyMounted(componentId: string): boolean {
      const component = components.get(componentId)
      return component !== undefined && component.unmountTime === null
    },

    getLifecycleHistory(componentId: string): LifecycleRecord[] {
      return components.get(componentId)?.history ?? []
    },
  }

  const plugin: Plugin = {
    name: 'lifecycle-logger',
    version: '1.0.0',
    type: 'core',

    install(_k: Kernel): void {
      // No kernel access needed
    },

    uninstall(): void {
      components.clear()
    },

    api: api as unknown as Record<string, unknown>,

    hooks: {
      onMount(event: MountEvent): void {
        const lifecycle: ComponentLifecycle = {
          componentId: event.componentId,
          componentName: event.componentName,
          mountTime: event.timestamp,
          unmountTime: null,
          updateCount: 0,
          history: [
            {
              type: 'mount',
              timestamp: event.timestamp,
              details: `Mounted with ${Object.keys(event.props).length} props`,
            },
          ],
        }
        setBounded(components, event.componentId, lifecycle, MAX_TRACKED_COMPONENTS)
      },

      onUnmount(event: UnmountEvent): void {
        const component = components.get(event.componentId)
        if (component) {
          component.unmountTime = event.timestamp
          pushBounded(
            component.history,
            {
              type: 'unmount',
              timestamp: event.timestamp,
              details: `Unmounted after ${event.lifetime}ms`,
            },
            MAX_HISTORY_PER_COMPONENT
          )
        }
      },

      onUpdate(event: UpdateEvent): void {
        const component = components.get(event.componentId)
        if (component) {
          component.updateCount++
          pushBounded(
            component.history,
            {
              type: 'update',
              timestamp: event.timestamp,
              details: `Update #${event.renderCount} (${event.reason})`,
            },
            MAX_HISTORY_PER_COMPONENT
          )
        }
      },
    },
  }

  return plugin as Plugin & { api: LifecycleLoggerAPI }
}
