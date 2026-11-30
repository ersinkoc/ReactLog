import { useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import type { UseLogOptions, MountEvent, UnmountEvent, UpdateEvent, PropsChangeEvent, StateChangeEvent } from '../../types'
import { useOptionalLogContext } from '../context'
import { generateUID, diffProps } from '../../utils'

/**
 * Internal state for tracking component lifecycle
 */
interface LogState {
  componentId: string
  /** Number of committed renders */
  commitCount: number
  mountTime: number
  prevProps: Record<string, unknown>
  prevState: unknown[]
  /** Whether a mount event was emitted and not yet matched by an unmount */
  mountEmitted: boolean
  /** Duration of the last committed render, measured in a layout effect */
  lastRenderDuration: number | undefined
}

/* c8 ignore start - environment fallback for runtimes without performance.now */
const now: () => number =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now()
/* c8 ignore stop */

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * useLog hook for tracking component lifecycle
 *
 * Emits `mount`, `update` (one per committed re-render) and `unmount` events.
 * Pass `options.props` to also record props; use the returned `trackProps`
 * / `trackState` functions to record values manually.
 *
 * Safe under React StrictMode: the simulated unmount/remount of effects does
 * not produce duplicate mount events or a phantom unmount, and the real
 * unmount is still reported.
 *
 * @param name - Component name for logging
 * @param options - Tracking options
 * @returns Tracking utilities
 */
export function useLog(
  name: string,
  options: UseLogOptions = {}
): {
  componentId: string
  renderCount: number
  trackProps: (props: Record<string, unknown>) => void
  trackState: (hookIndex: number, state: unknown) => void
} {
  const kernel = useOptionalLogContext()
  const stateRef = useRef<LogState | null>(null)
  const isMountedRef = useRef(false)
  const lastCommittedRenderRef = useRef<object | null>(null)
  // Latest render inputs, published in a layout effect for the mount effect
  const latestRef = useRef<{ props: Record<string, unknown> | undefined; trackProps: boolean }>({
    props: undefined,
    trackProps: true,
  })

  // Lazily initialize per-instance state (the only render-phase write)
  if (!stateRef.current) {
    stateRef.current = {
      componentId: generateUID(),
      commitCount: 0,
      mountTime: Date.now(),
      prevProps: {},
      prevState: [],
      mountEmitted: false,
      lastRenderDuration: undefined,
    }
  }

  const state = stateRef.current

  // Identity of this render and its start time. Nothing is mutated during
  // render, so StrictMode's double render cannot double-count.
  const renderToken = {}
  const renderStart = now()

  const {
    props,
    trackProps: shouldTrackProps = true,
    trackState: shouldTrackState = true,
  } = options

  // Measure render -> commit time for this render
  useIsomorphicLayoutEffect(() => {
    state.lastRenderDuration = Math.max(0, now() - renderStart)
    latestRef.current = { props, trackProps: shouldTrackProps }
  })

  // Track mount/unmount
  useEffect(() => {
    isMountedRef.current = true
    if (!kernel || !kernel.isEnabled()) return undefined

    if (!state.mountEmitted) {
      state.mountEmitted = true
      const { props: mountProps, trackProps: trackMountProps } = latestRef.current
      if (mountProps && trackMountProps) {
        state.prevProps = { ...mountProps }
      }
      const mountEvent: MountEvent = {
        type: 'mount',
        componentId: state.componentId,
        componentName: name,
        timestamp: state.mountTime,
        props: { ...state.prevProps },
        initialState: {},
        ...(state.lastRenderDuration !== undefined && { renderDuration: state.lastRenderDuration }),
      }
      kernel.emit(mountEvent)
    }

    return () => {
      isMountedRef.current = false

      // StrictMode runs this cleanup and then the effect again immediately.
      // Only report an unmount if the component did not come back.
      setTimeout(() => {
        if (isMountedRef.current || !state.mountEmitted) return
        state.mountEmitted = false
        const unmountEvent: UnmountEvent = {
          type: 'unmount',
          componentId: state.componentId,
          componentName: name,
          timestamp: Date.now(),
          lifetime: Date.now() - state.mountTime,
        }
        kernel.emit(unmountEvent)
      }, 0)
    }
  }, [kernel, name, state])

  // Track committed re-renders (runs once per commit, not per effect replay)
  useEffect(() => {
    if (lastCommittedRenderRef.current === renderToken) return
    lastCommittedRenderRef.current = renderToken
    state.commitCount++

    if (state.commitCount <= 1) return // initial render is the mount
    if (!kernel || !kernel.isEnabled()) return

    const updateEvent: UpdateEvent = {
      type: 'update',
      componentId: state.componentId,
      componentName: name,
      timestamp: Date.now(),
      reason: 'props', // Will be refined based on what changed
      renderCount: state.commitCount,
      ...(state.lastRenderDuration !== undefined && { renderDuration: state.lastRenderDuration }),
    }
    kernel.emit(updateEvent)

    if (props && shouldTrackProps) {
      trackProps(props)
    }
  })

  // Track props function
  const trackProps = useCallback(
    (nextProps: Record<string, unknown>) => {
    if (!kernel || !kernel.isEnabled() || !shouldTrackProps) return

    const changes = diffProps(state.prevProps, nextProps)
    if (changes.length > 0) {
      const propsEvent: PropsChangeEvent = {
        type: 'props-change',
        componentId: state.componentId,
        componentName: name,
        timestamp: Date.now(),
        changes,
      }
      kernel.emit(propsEvent)
    }

    state.prevProps = { ...nextProps }
    },
    [kernel, name, state, shouldTrackProps]
  )

  // Track state function
  const trackState = useCallback(
    (hookIndex: number, newState: unknown) => {
      if (!kernel || !kernel.isEnabled() || !shouldTrackState) return

      const prevState = state.prevState[hookIndex]
      if (prevState !== newState) {
        const stateEvent: StateChangeEvent = {
          type: 'state-change',
          componentId: state.componentId,
          componentName: name,
          timestamp: Date.now(),
          hookIndex,
          hookType: 'useState',
          prevState,
          nextState: newState,
        }
        kernel.emit(stateEvent)

        state.prevState[hookIndex] = newState
      }
    },
    [kernel, name, state, shouldTrackState]
  )

  return {
    componentId: state.componentId,
    renderCount: state.commitCount + 1,
    trackProps,
    trackState,
  }
}
