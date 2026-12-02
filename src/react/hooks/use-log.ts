import { useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import type {
  UseLogOptions,
  MountEvent,
  UnmountEvent,
  UpdateEvent,
  UpdateReason,
  PropsChangeEvent,
  StateChangeEvent,
} from '../../types'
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
  /** trackState() reported a changed value since the last update event */
  stateChangedSinceUpdate: boolean
  /**
   * Update event whose reason could not be determined when its commit ran.
   * It is emitted as `state` if trackState() reports a change from an effect
   * of the same commit, otherwise as `parent` in a microtask.
   */
  pendingUpdate: UpdateEvent | null
  /** True from this component's commit effects until the next microtask */
  inCommitEffects: boolean
  /** trackState() has been called at least once */
  usesTrackState: boolean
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
      stateChangedSinceUpdate: false,
      pendingUpdate: null,
      inCommitEffects: false,
      usesTrackState: false,
    }
  }

  const state = stateRef.current
  // options.name, when given, is the name shown in the logs
  const displayName = options.name ?? name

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

  // Emit a deferred update event (see LogState.pendingUpdate)
  const flushPendingUpdate = (reason?: UpdateReason): void => {
    const pending = state.pendingUpdate
    if (!pending) return
    state.pendingUpdate = null
    if (!kernel || !kernel.isEnabled()) return
    kernel.emit(reason ? { ...pending, reason } : pending)
  }
  const flushPendingUpdateRef = useRef(flushPendingUpdate)
  flushPendingUpdateRef.current = flushPendingUpdate

  // Marks the passive effects of a commit (the component's own effects run
  // synchronously right after useLog's); ends in a microtask.
  const enterCommitEffects = useCallback((): void => {
    if (state.inCommitEffects) return
    state.inCommitEffects = true
    void Promise.resolve().then(() => {
      state.inCommitEffects = false
      flushPendingUpdateRef.current()
    })
  }, [state])

  // Track mount/unmount
  useEffect(() => {
    isMountedRef.current = true
    if (!kernel || !kernel.isEnabled()) return undefined

    if (!state.mountEmitted) {
      enterCommitEffects()
      state.mountEmitted = true
      const { props: mountProps, trackProps: trackMountProps } = latestRef.current
      if (mountProps && trackMountProps) {
        state.prevProps = { ...mountProps }
      }
      const mountEvent: MountEvent = {
        type: 'mount',
        componentId: state.componentId,
        componentName: displayName,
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
        flushPendingUpdateRef.current()
        state.mountEmitted = false
        const unmountEvent: UnmountEvent = {
          type: 'unmount',
          componentId: state.componentId,
          componentName: displayName,
          timestamp: Date.now(),
          lifetime: Date.now() - state.mountTime,
        }
        kernel.emit(unmountEvent)
      }, 0)
    }
  }, [kernel, displayName, state, enterCommitEffects])

  // Track committed re-renders (runs once per commit, not per effect replay)
  useEffect(() => {
    if (lastCommittedRenderRef.current === renderToken) return
    lastCommittedRenderRef.current = renderToken
    state.commitCount++

    if (state.commitCount <= 1) return // initial render is the mount
    flushPendingUpdate()
    if (!kernel || !kernel.isEnabled()) return

    // Why did this commit happen? Props passed in options.props that changed
    // (the changes a props-change event reports) win; then a state change
    // reported with trackState() before this commit. Otherwise the answer may
    // still come from a trackState() call in one of this commit's effects
    // (they run right after this one), so for components that use
    // trackState() the event is held until then and emitted as 'parent' if
    // no state change is reported.
    const propsChanged = !!props && shouldTrackProps && diffProps(state.prevProps, props).length > 0
    let reason: UpdateReason | null = null
    if (propsChanged) {
      reason = 'props'
    } else if (state.stateChangedSinceUpdate) {
      reason = 'state'
    }
    state.stateChangedSinceUpdate = false

    const updateEvent: UpdateEvent = {
      type: 'update',
      componentId: state.componentId,
      componentName: displayName,
      timestamp: Date.now(),
      reason: reason ?? 'parent',
      renderCount: state.commitCount,
      ...(state.lastRenderDuration !== undefined && { renderDuration: state.lastRenderDuration }),
    }

    enterCommitEffects()
    if (reason || !state.usesTrackState) {
      kernel.emit(updateEvent)
    } else {
      state.pendingUpdate = updateEvent
    }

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
          componentName: displayName,
          timestamp: Date.now(),
          changes,
        }
        kernel.emit(propsEvent)
      }

      state.prevProps = { ...nextProps }
    },
    [kernel, displayName, state, shouldTrackProps]
  )

  // Track state function
  const trackState = useCallback(
    (hookIndex: number, newState: unknown) => {
      if (!kernel || !kernel.isEnabled() || !shouldTrackState) return
      state.usesTrackState = true

      const prevState = state.prevState[hookIndex]
      if (prevState !== newState) {
        if (state.pendingUpdate) {
          // Reported from an effect of the commit that is still waiting for
          // its reason: that commit was caused by this state change.
          flushPendingUpdateRef.current('state')
        } else if (state.mountEmitted && !state.inCommitEffects) {
          // Reported before the re-render it causes (e.g. in an event handler)
          state.stateChangedSinceUpdate = true
        }
        const stateEvent: StateChangeEvent = {
          type: 'state-change',
          componentId: state.componentId,
          componentName: displayName,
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
    [kernel, displayName, state, shouldTrackState]
  )

  return {
    componentId: state.componentId,
    renderCount: state.commitCount + 1,
    trackProps,
    trackState,
  }
}
