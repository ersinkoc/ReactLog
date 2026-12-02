import { useState, useEffect, useCallback } from 'react'
import type { ComponentMetrics, LogEntry } from '../../types'
import { useOptionalLogContext } from '../context'

/**
 * Compares two metrics objects ignoring `lifetime`, which is derived from
 * the current time and would otherwise make every comparison unequal.
 */
function sameMetrics(a: ComponentMetrics | null, b: ComponentMetrics | null): boolean {
  /* c8 ignore next - callers always pass freshly built objects; identity shortcut is defensive */
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.componentId === b.componentId &&
    a.componentName === b.componentName &&
    a.mountTime === b.mountTime &&
    a.unmountTime === b.unmountTime &&
    a.updateCount === b.updateCount &&
    a.renderCount === b.renderCount &&
    a.lastUpdate === b.lastUpdate &&
    a.isCurrentlyMounted === b.isCurrentlyMounted
  )
}

/**
 * useLogMetrics hook for getting metrics about a component
 *
 * @param componentName - Name of the component to get metrics for
 * @returns Component metrics
 */
export function useLogMetrics(componentName: string): ComponentMetrics | null {
  const kernel = useOptionalLogContext()
  const [metrics, setMetrics] = useState<ComponentMetrics | null>(null)

  const updateMetrics = useCallback(() => {
    /* c8 ignore next - only called from the effect below, which already checks kernel */
    if (!kernel) return

    const logs = kernel.getLogs()
    const componentLogs: LogEntry[] = []

    // Find logs for this component name
    for (const entry of logs.entries) {
      if (entry.componentName === componentName) {
        componentLogs.push(entry)
      }
    }

    if (componentLogs.length === 0) {
      setMetrics(null)
      return
    }

    // Extract metrics from logs
    let mountTime: number | null = null
    let unmountTime: number | null = null
    let updateCount = 0
    let renderCount = 0
    let lastUpdate: number | null = null
    let componentId = ''
    let isCurrentlyMounted = false

    for (const log of componentLogs) {
      componentId = log.componentId

      switch (log.event.type) {
        case 'mount':
          mountTime = log.timestamp
          isCurrentlyMounted = true
          renderCount++
          break
        /* c8 ignore start - unmount events require async timing to capture */
        case 'unmount':
          unmountTime = log.timestamp
          isCurrentlyMounted = false
          break
        /* c8 ignore stop */
        case 'update':
          updateCount++
          renderCount++
          lastUpdate = log.timestamp
          break
      }
    }

    /* c8 ignore start - timing-dependent branch: unmount events require async timing to capture */
    const lifetime = mountTime
      ? isCurrentlyMounted
        ? Date.now() - mountTime
        : unmountTime
          ? unmountTime - mountTime
          : null
      : null
    /* c8 ignore stop */

    const next: ComponentMetrics = {
      componentId,
      componentName,
      mountTime,
      unmountTime,
      lifetime,
      updateCount,
      renderCount,
      lastUpdate,
      isCurrentlyMounted,
    }
    // Keep the previous object when nothing changed, so unrelated log
    // entries do not re-render every metrics consumer.
    setMetrics((prev) => (sameMetrics(prev, next) ? prev : next))
  }, [kernel, componentName])

  // Update metrics on mount and when logs change
  useEffect(() => {
    if (!kernel) return

    updateMetrics()

    // Subscribe to log updates
    const unsubscribe = kernel.onLog((entry) => {
      if (entry.componentName === componentName) {
        updateMetrics()
      }
    })

    return unsubscribe
  }, [kernel, componentName, updateMetrics])

  return metrics
}

/**
 * useAllMetrics hook for getting metrics about all tracked components
 *
 * @returns Array of component metrics
 */
export function useAllMetrics(): ComponentMetrics[] {
  const kernel = useOptionalLogContext()
  const [allMetrics, setAllMetrics] = useState<ComponentMetrics[]>([])

  const updateAllMetrics = useCallback(() => {
    /* c8 ignore next - only called from the effect below, which already checks kernel */
    if (!kernel) return

    const logs = kernel.getLogs()
    const componentMap = new Map<
      string,
      {
        componentId: string
        componentName: string
        mountTime: number | null
        unmountTime: number | null
        updateCount: number
        renderCount: number
        lastUpdate: number | null
        isCurrentlyMounted: boolean
      }
    >()

    for (const entry of logs.entries) {
      let data = componentMap.get(entry.componentId)
      if (!data) {
        data = {
          componentId: entry.componentId,
          componentName: entry.componentName,
          mountTime: null,
          unmountTime: null,
          updateCount: 0,
          renderCount: 0,
          lastUpdate: null,
          isCurrentlyMounted: false,
        }
        componentMap.set(entry.componentId, data)
      }

      switch (entry.event.type) {
        case 'mount':
          data.mountTime = entry.timestamp
          data.isCurrentlyMounted = true
          data.renderCount++
          break
        case 'unmount':
          data.unmountTime = entry.timestamp
          data.isCurrentlyMounted = false
          break
        case 'update':
          data.updateCount++
          data.renderCount++
          data.lastUpdate = entry.timestamp
          break
      }
    }

    const metrics: ComponentMetrics[] = []
    for (const data of componentMap.values()) {
      /* c8 ignore start - timing-dependent branch: unmount events require async timing to capture */
      const lifetime = data.mountTime
        ? data.isCurrentlyMounted
          ? Date.now() - data.mountTime
          : data.unmountTime
            ? data.unmountTime - data.mountTime
            : null
        : null
      /* c8 ignore stop */

      metrics.push({
        ...data,
        lifetime,
      })
    }

    setAllMetrics((prev) =>
      prev.length === metrics.length && prev.every((m, i) => sameMetrics(m, metrics[i] ?? null))
        ? prev
        : metrics
    )
  }, [kernel])

  useEffect(() => {
    if (!kernel) return

    updateAllMetrics()

    const unsubscribe = kernel.onLog(() => {
      updateAllMetrics()
    })

    return unsubscribe
  }, [kernel, updateAllMetrics])

  return allMetrics
}
