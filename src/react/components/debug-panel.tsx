import type React from 'react'
import { useContext, useEffect, useRef, useState, useCallback } from 'react'
import type { DebugPanelProps, LogEntry, PanelUIAPI, Plugin } from '../../types'
import { useOptionalLogContext, PluginsVersionContext } from '../context'

/**
 * DebugPanel component for displaying logs
 *
 * Note: For full functionality, use with the panelUI plugin from '@oxog/reactlog/plugins'
 * This component provides a basic fallback UI when the plugin is not installed.
 */
export function DebugPanel({
  position = 'bottom-right',
  shortcut = 'ctrl+shift+l',
  draggable = true,
  resizable = true,
  defaultCollapsed = false,
}: DebugPanelProps): React.ReactElement | null {
  const kernel = useOptionalLogContext()
  // Re-render when the provider installs/uninstalls optional plugins
  useContext(PluginsVersionContext)
  const [isOpen, setIsOpen] = useState(!defaultCollapsed)
  const [logs, setLogs] = useState<LogEntry[]>([])
  // Set once the panel is dragged or resized (replaces the corner position)
  const [offset, setOffset] = useState<{ left: number; top: number } | null>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 400, height: 300 })
  const [resized, setResized] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)
  // Ends the drag/resize in progress; also suppresses the toggle click that
  // follows a drag of the header
  const stopPointerRef = useRef<(() => void) | null>(null)
  const draggedRef = useRef(false)

  useEffect(() => () => stopPointerRef.current?.(), [])

  // Check if panelUI plugin is available
  const panelPlugin = kernel?.getPlugin<Plugin & { api: PanelUIAPI }>('panel-ui')

  // If panelUI plugin is available, delegate to it
  useEffect(() => {
    if (panelPlugin?.api) {
      if (isOpen) {
        panelPlugin.api.open()
      } else {
        panelPlugin.api.close()
      }
    }
  }, [panelPlugin, isOpen])

  // Subscribe to logs
  useEffect(() => {
    if (!kernel) return

    const updateLogs = () => {
      const logStore = kernel.getLogs()
      setLogs([...logStore.entries].slice(-100)) // Last 100 logs
    }

    updateLogs()
    const unsubscribe = kernel.onLog(updateLogs)

    return unsubscribe
  }, [kernel])

  // Keyboard shortcut handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const parts = shortcut.toLowerCase().split('+')
      const key = parts[parts.length - 1]
      const needsCtrl = parts.includes('ctrl')
      const needsShift = parts.includes('shift')
      const needsAlt = parts.includes('alt')

      if (
        e.key.toLowerCase() === key &&
        e.ctrlKey === needsCtrl &&
        e.shiftKey === needsShift &&
        e.altKey === needsAlt
      ) {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [shortcut])

  const handleClear = useCallback(() => {
    kernel?.clearLogs()
    setLogs([])
  }, [kernel])

  const handleToggle = useCallback(() => {
    if (draggedRef.current) {
      draggedRef.current = false
      return
    }
    setIsOpen((prev) => !prev)
  }, [])

  // Follows the pointer from pointerdown to pointerup (document listeners)
  const trackPointer = useCallback(
    (start: React.PointerEvent, onMove: (dx: number, dy: number) => void) => {
      stopPointerRef.current?.()
      const startX = start.clientX
      const startY = start.clientY
      const move = (e: PointerEvent) => onMove(e.clientX - startX, e.clientY - startY)
      const stop = () => {
        document.removeEventListener('pointermove', move)
        document.removeEventListener('pointerup', stop)
        document.removeEventListener('pointercancel', stop)
        if (stopPointerRef.current === stop) stopPointerRef.current = null
      }
      document.addEventListener('pointermove', move)
      document.addEventListener('pointerup', stop)
      document.addEventListener('pointercancel', stop)
      stopPointerRef.current = stop
    },
    []
  )

  // Top-left corner of the panel in viewport coordinates
  const currentOffset = (): { left: number; top: number } => {
    if (offset) return offset
    const rect = boxRef.current?.getBoundingClientRect()
    if (rect && (rect.width > 0 || rect.left !== 0 || rect.top !== 0)) {
      return { left: rect.left, top: rect.top }
    }
    // No layout (e.g. jsdom): derive the corner from the viewport
    const width = isOpen ? size.width : 0
    const height = isOpen ? size.height : 0
    return {
      left: position.endsWith('left') ? 10 : window.innerWidth - width - 10,
      top: position.startsWith('top') ? 10 : window.innerHeight - height - 10,
    }
  }

  const handleDragStart = (e: React.PointerEvent) => {
    if (!draggable || e.button !== 0 || (e.target as HTMLElement).closest?.('button')) return
    draggedRef.current = false
    const origin = currentOffset()
    trackPointer(e, (dx, dy) => {
      if (Math.abs(dx) + Math.abs(dy) > 3) draggedRef.current = true
      setOffset({ left: origin.left + dx, top: origin.top + dy })
    })
  }

  const handleResizeStart = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    // Anchor the top-left corner so the panel grows towards the pointer
    setOffset(currentOffset())
    const start = size
    trackPointer(e, (dx, dy) => {
      setResized(true)
      setSize({ width: Math.max(200, start.width + dx), height: Math.max(120, start.height + dy) })
    })
  }

  if (!kernel) {
    return null
  }

  // If panelUI plugin is handling the UI, render nothing here
  if (panelPlugin?.api) {
    return null
  }

  // Position styles
  const positionStyles: Record<string, React.CSSProperties> = {
    'top-left': { top: 10, left: 10 },
    'top-right': { top: 10, right: 10 },
    'bottom-left': { bottom: 10, left: 10 },
    'bottom-right': { bottom: 10, right: 10 },
  }

  // Basic fallback UI (full UI provided by panelUI plugin)
  return (
    <div
      ref={boxRef}
      style={{
        position: 'fixed',
        ...(offset ? { left: offset.left, top: offset.top } : positionStyles[position]),
        width: isOpen ? size.width : 'auto',
        maxHeight: isOpen ? size.height : 'auto',
        ...(isOpen && resized && { height: size.height }),
        backgroundColor: '#1a1a1a',
        border: '1px solid #333',
        borderRadius: 8,
        fontFamily: 'monospace',
        fontSize: 12,
        color: '#fff',
        zIndex: 99999,
        overflow: 'hidden',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      }}
    >
      <div
        style={{
          padding: '8px 12px',
          backgroundColor: '#222',
          borderBottom: isOpen ? '1px solid #333' : 'none',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: draggable ? 'move' : 'default',
          ...(draggable && { touchAction: 'none' as const }),
        }}
        onPointerDown={handleDragStart}
        onClick={handleToggle}
      >
        <span style={{ color: '#61dafb', fontWeight: 'bold' }}>ReactLog</span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ color: '#888', fontSize: 10 }}>{logs.length} logs</span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleClear()
            }}
            style={{
              background: 'none',
              border: '1px solid #444',
              color: '#888',
              padding: '2px 6px',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 10,
            }}
          >
            Clear
          </button>
          <span style={{ color: '#888' }}>{isOpen ? '\u25BC' : '\u25B6'}</span>
        </div>
      </div>

      {isOpen && (
        <div
          style={{
            maxHeight: size.height - 50,
            overflowY: 'auto',
            padding: 8,
          }}
        >
          {logs.length === 0 ? (
            <div style={{ color: '#666', textAlign: 'center', padding: 20 }}>
              No logs yet
            </div>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                style={{
                  padding: '4px 0',
                  borderBottom: '1px solid #2a2a2a',
                  fontSize: 11,
                }}
              >
                <span style={{ color: '#888' }}>
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>{' '}
                <span style={{ color: '#61dafb' }}>{log.componentName}</span>{' '}
                <span style={{ color: getEventColor(log.event.type) }}>
                  {log.event.type}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {isOpen && resizable && (
        <div
          data-reactlog-resize=""
          title="Resize"
          onPointerDown={handleResizeStart}
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 12,
            height: 12,
            cursor: 'nwse-resize',
            touchAction: 'none',
            background: 'linear-gradient(135deg, transparent 50%, #444 50%)',
          }}
        />
      )}
    </div>
  )
}

function getEventColor(eventType: string): string {
  const colors: Record<string, string> = {
    mount: '#4caf50',
    unmount: '#f44336',
    update: '#2196f3',
    'props-change': '#ff9800',
    'state-change': '#9c27b0',
    'effect-run': '#00bcd4',
    'effect-cleanup': '#00bcd4',
    'context-change': '#8bc34a',
    error: '#f44336',
  }
  return colors[eventType] ?? '#fff'
}
