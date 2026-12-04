import type {
  Plugin,
  Kernel,
  MountEvent,
  UpdateEvent,
  RenderTimerOptions,
  RenderTimerAPI,
  RenderTimeStats,
  RenderTimeRecord,
} from '../../types'
import { setBounded, MAX_TRACKED_COMPONENTS } from '../../utils'
import { withDefaults } from '../../utils/options'

/**
 * Component render time data
 */
interface ComponentRenderData {
  componentId: string
  componentName: string
  stats: RenderTimeStats
}

/**
 * Default options for render timer
 */
const DEFAULT_OPTIONS: RenderTimerOptions = {
  warnThreshold: 16, // One frame at 60fps
  errorThreshold: 50,
}

/**
 * Maximum number of render records kept for getSlowestRenders()
 */
const MAX_RENDER_RECORDS = 1000

function emptyStats(): RenderTimeStats {
  return { count: 0, total: 0, average: 0, min: 0, max: 0, last: 0 }
}

/**
 * Creates the render-timer plugin
 * Measures render duration.
 *
 * Durations come from the `renderDuration` field that `useLog` attaches to
 * mount and update events (time from the component's render start to commit).
 * For mount events without that field the time from the event timestamp to
 * the hook call is used; update events without it are not timed, because the
 * gap between two updates is idle time, not render time.
 */
export function renderTimer(
  userOptions: Partial<RenderTimerOptions> = {}
): Plugin & { api: RenderTimerAPI } {
  const options: RenderTimerOptions = withDefaults(DEFAULT_OPTIONS, userOptions)
  const components = new Map<string, ComponentRenderData>()
  const allRenders: RenderTimeRecord[] = []

  function getData(componentId: string, componentName: string): ComponentRenderData {
    let data = components.get(componentId)
    if (!data) {
      data = { componentId, componentName, stats: emptyStats() }
      setBounded(components, componentId, data, MAX_TRACKED_COMPONENTS)
    }
    return data
  }

  function recordRender(
    componentId: string,
    componentName: string,
    duration: number,
    timestamp: number
  ): void {
    const data = getData(componentId, componentName)

    // Running statistics: O(1) per render, no unbounded sample array
    const stats = data.stats
    stats.min = stats.count === 0 ? duration : Math.min(stats.min, duration)
    stats.max = stats.count === 0 ? duration : Math.max(stats.max, duration)
    stats.count++
    stats.total += duration
    stats.average = stats.total / stats.count
    stats.last = duration

    // Keep global record
    allRenders.push({ componentId, componentName, duration, timestamp })
    if (allRenders.length > MAX_RENDER_RECORDS) {
      allRenders.splice(0, allRenders.length - MAX_RENDER_RECORDS)
    }

    // Log warning if render is slow
    if (duration >= options.errorThreshold) {
      console.warn(
        `[ReactLog] Slow render: ${componentName} took ${duration.toFixed(2)}ms (threshold: ${options.errorThreshold}ms)`
      )
    } else if (duration >= options.warnThreshold) {
      console.debug(
        `[ReactLog] Render warning: ${componentName} took ${duration.toFixed(2)}ms (threshold: ${options.warnThreshold}ms)`
      )
    }
  }

  function isValidDuration(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0
  }

  const api: RenderTimerAPI = {
    getRenderTime(componentId: string): RenderTimeStats {
      const data = components.get(componentId)
      return data ? { ...data.stats } : emptyStats()
    },

    getSlowestRenders(limit: number = 10): RenderTimeRecord[] {
      return [...allRenders].sort((a, b) => b.duration - a.duration).slice(0, limit)
    },

    getAverageRenderTime(componentId: string): number {
      return components.get(componentId)?.stats.average ?? 0
    },

    getTotalRenderTime(componentId: string): number {
      return components.get(componentId)?.stats.total ?? 0
    },
  }

  const plugin: Plugin = {
    name: 'render-timer',
    version: '1.0.0',
    type: 'optional',

    install(_k: Kernel): void {
      // Plugin installed
    },

    uninstall(): void {
      components.clear()
      allRenders.length = 0
    },

    hooks: {
      onMount(event: MountEvent): void {
        // A (re)mount starts fresh statistics for this component instance
        components.delete(event.componentId)
        getData(event.componentId, event.componentName)

        const duration = isValidDuration(event.renderDuration)
          ? event.renderDuration
          : Date.now() - event.timestamp
        if (duration > 0) {
          recordRender(event.componentId, event.componentName, duration, event.timestamp)
        }
      },

      onUpdate(event: UpdateEvent): void {
        if (!isValidDuration(event.renderDuration)) return
        recordRender(event.componentId, event.componentName, event.renderDuration, event.timestamp)
      },
    },

    api: api as unknown as Record<string, unknown>,
  }

  return plugin as Plugin & { api: RenderTimerAPI }
}
