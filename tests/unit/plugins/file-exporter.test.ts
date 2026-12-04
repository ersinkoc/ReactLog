import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fileExporter } from '../../../src/plugins/optional/file-exporter'
import { createKernel } from '../../../src/kernel'
import type { Kernel, LogEntry } from '../../../src/types'

describe('fileExporter plugin', () => {
  let mockKernel: Kernel
  let mockCreateObjectURL: ReturnType<typeof vi.fn>
  let mockRevokeObjectURL: ReturnType<typeof vi.fn>

  beforeEach(() => {
    const mockEntries: LogEntry[] = [
      {
        id: 'log-1',
        timestamp: 1700000000000,
        componentId: 'comp-1',
        componentName: 'TestComponent',
        event: { type: 'mount' },
        level: 'info',
        formatted: 'MOUNT TestComponent',
      },
      {
        id: 'log-2',
        timestamp: 1700000001000,
        componentId: 'comp-1',
        componentName: 'TestComponent',
        event: { type: 'update' },
        level: 'debug',
        formatted: 'UPDATE TestComponent',
      },
    ]

    mockKernel = {
      register: vi.fn(),
      unregister: vi.fn(),
      emit: vi.fn(),
      getLogs: vi.fn().mockReturnValue({
        entries: mockEntries,
        byComponent: new Map([['TestComponent', mockEntries]]),
        startTime: 1700000000000,
      }),
      getPlugin: vi.fn(),
      getPlugins: vi.fn(),
    } as unknown as Kernel

    // Mock DOM APIs
    mockCreateObjectURL = vi.fn().mockReturnValue('blob:test-url')
    mockRevokeObjectURL = vi.fn()
    global.URL.createObjectURL = mockCreateObjectURL
    global.URL.revokeObjectURL = mockRevokeObjectURL

    // Mock document methods
    const mockLink = {
      href: '',
      download: '',
      click: vi.fn(),
    }
    vi.spyOn(document, 'createElement').mockReturnValue(mockLink as unknown as HTMLElement)
    vi.spyOn(document.body, 'appendChild').mockImplementation(
      () => mockLink as unknown as HTMLElement
    )
    vi.spyOn(document.body, 'removeChild').mockImplementation(
      () => mockLink as unknown as HTMLElement
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should create plugin with correct name and version', () => {
    const plugin = fileExporter()
    expect(plugin.name).toBe('file-exporter')
    expect(plugin.version).toBe('1.0.0')
    expect(plugin.type).toBe('optional')
  })

  it('should install and uninstall correctly', () => {
    const plugin = fileExporter()
    expect(() => plugin.install(mockKernel)).not.toThrow()
    expect(() => plugin.uninstall()).not.toThrow()
  })

  it('should get export data', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    const data = plugin.api.getExportData()

    expect(data.metadata).toBeDefined()
    expect(data.metadata.totalLogs).toBe(2)
    expect(data.logs).toHaveLength(2)
    expect(data.summary.byComponent).toBeDefined()
    expect(data.summary.byEventType).toBeDefined()
  })

  it('should get export data with component count', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    const data = plugin.api.getExportData()
    expect(data.metadata.componentCount).toBe(1)
  })

  it('should return empty data without kernel', () => {
    const plugin = fileExporter()
    // Don't install - no kernel

    const data = plugin.api.getExportData()
    expect(data.metadata.totalLogs).toBe(0)
    expect(data.logs).toEqual([])
  })

  it('should export JSON', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    expect(() => plugin.api.exportJSON()).not.toThrow()
    expect(mockCreateObjectURL).toHaveBeenCalled()
    expect(mockRevokeObjectURL).toHaveBeenCalled()
  })

  it('should export JSON with custom filename', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    expect(() => plugin.api.exportJSON('custom-export.json')).not.toThrow()
  })

  it('should export CSV', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    expect(() => plugin.api.exportCSV()).not.toThrow()
    expect(mockCreateObjectURL).toHaveBeenCalled()
  })

  it('should export CSV with custom filename', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    expect(() => plugin.api.exportCSV('custom-export.csv')).not.toThrow()
  })

  it('should download file with custom params', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    expect(() => plugin.api.downloadFile('test data', 'test.txt', 'text/plain')).not.toThrow()
    expect(mockCreateObjectURL).toHaveBeenCalled()
  })

  it('should respect prettyPrint option for JSON', () => {
    const pluginPretty = fileExporter({ prettyPrint: true })
    pluginPretty.install(mockKernel)

    const pluginCompact = fileExporter({ prettyPrint: false })
    pluginCompact.install(mockKernel)

    // Both should work without error
    expect(() => pluginPretty.api.exportJSON()).not.toThrow()
    expect(() => pluginCompact.api.exportJSON()).not.toThrow()
  })

  it('should calculate summaries correctly', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    const data = plugin.api.getExportData()

    expect(data.summary.byComponent['TestComponent']).toBe(2)
    expect(data.summary.byEventType['mount']).toBe(1)
    expect(data.summary.byEventType['update']).toBe(1)
    expect(data.summary.byLevel['info']).toBe(1)
    expect(data.summary.byLevel['debug']).toBe(1)
  })

  it('should handle quotes in CSV export', () => {
    const mockEntriesWithQuotes: LogEntry[] = [
      {
        id: 'log-1',
        timestamp: 1700000000000,
        componentId: 'comp-1',
        componentName: 'TestComponent',
        event: { type: 'mount' },
        level: 'info',
        formatted: 'Test "quoted" content',
      },
    ]

    const quotedKernel = {
      ...mockKernel,
      getLogs: vi.fn().mockReturnValue({
        entries: mockEntriesWithQuotes,
        byComponent: new Map([['TestComponent', mockEntriesWithQuotes]]),
        startTime: 1700000000000,
      }),
    } as unknown as Kernel

    const plugin = fileExporter()
    plugin.install(quotedKernel)

    expect(() => plugin.api.exportCSV()).not.toThrow()
  })

  it('should clear kernel reference on uninstall', () => {
    const plugin = fileExporter()
    plugin.install(mockKernel)

    plugin.uninstall()

    // After uninstall, getExportData should return empty data
    const data = plugin.api.getExportData()
    expect(data.metadata.totalLogs).toBe(0)
  })

  it('quotes CSV fields that contain commas, quotes or line breaks', () => {
    const names = ['Card, compact', 'Say "hi"', 'Multi\nline', 'Plain']
    const entries = names.map((componentName, i) => ({
      id: `log-${i}`,
      timestamp: 1700000000000,
      componentId: `c${i}`,
      componentName,
      event: { type: 'mount' },
      level: 'info',
      formatted: `MOUNT ${componentName}`,
    }))
    vi.mocked(mockKernel.getLogs).mockReturnValue({
      entries,
      byComponent: new Map(),
      startTime: 1700000000000,
    } as unknown as ReturnType<Kernel['getLogs']>)
    let csv = ''
    const OriginalBlob = global.Blob
    global.Blob = class {
      constructor(parts: string[]) {
        csv = parts.join('')
      }
    } as unknown as typeof Blob
    try {
      const plugin = fileExporter()
      plugin.install(mockKernel)
      plugin.api.exportCSV()
    } finally {
      global.Blob = OriginalBlob
    }
    const lines = csv.split('\n')
    expect(lines[1]).toBe(
      'log-0,2023-11-14T22:13:20.000Z,c0,"Card, compact",mount,info,"MOUNT Card, compact"'
    )
    expect(lines[2]).toBe(
      'log-1,2023-11-14T22:13:20.000Z,c1,"Say ""hi""",mount,info,"MOUNT Say ""hi"""'
    )
    expect(lines[3]).toBe('log-2,2023-11-14T22:13:20.000Z,c2,"Multi')
    expect(lines[4]).toBe('line",mount,info,"MOUNT Multi')
    expect(lines[6]).toBe('log-3,2023-11-14T22:13:20.000Z,c3,Plain,mount,info,"MOUNT Plain"')
  })

  it('neutralises CSV cells that would start a spreadsheet formula', () => {
    const names = ['=1+1', '+x', '-a,b', '@a', '\tt', ' =ok', 'a=b']
    vi.mocked(mockKernel.getLogs).mockReturnValue({
      entries: names.map((componentName, i) => ({
        id: `log-${i}`,
        timestamp: 1700000000000,
        componentId: `c${i}`,
        componentName,
        event: { type: 'mount' },
        level: 'info',
        formatted: i === 0 ? '=HYPERLINK()' : 'x',
      })),
      byComponent: new Map(),
      startTime: 1700000000000,
    } as unknown as ReturnType<Kernel['getLogs']>)
    let csv = ''
    const OriginalBlob = global.Blob
    global.Blob = class {
      constructor(parts: string[]) {
        csv = parts.join('')
      }
    } as unknown as typeof Blob
    try {
      const plugin = fileExporter()
      plugin.install(mockKernel)
      plugin.api.exportCSV()
    } finally {
      global.Blob = OriginalBlob
    }
    const cells = csv
      .split('\n')
      .slice(1)
      .map((line) => line.split(',2023-11-14T22:13:20.000Z,')[1])
    expect(cells).toEqual([
      `c0,'=1+1,mount,info,"'=HYPERLINK()"`,
      `c1,'+x,mount,info,"x"`,
      `c2,"'-a,b",mount,info,"x"`,
      `c3,'@a,mount,info,"x"`,
      `c4,'\tt,mount,info,"x"`,
      `c5, =ok,mount,info,"x"`,
      `c6,a=b,mount,info,"x"`,
    ])
  })
})

// F11: summary.byComponent read inherited members for names like "constructor"
describe('fileExporter summary with component names inherited from Object.prototype', () => {
  it('counts "constructor", "toString" and "__proto__" like any other name', () => {
    const kernel = createKernel()
    const exporter = fileExporter()
    kernel.register(exporter)
    const names = ['constructor', 'toString', 'toString', '__proto__', 'Button']
    names.forEach((componentName, index) => {
      kernel.emit({
        type: 'mount',
        componentId: `c${index}`,
        componentName,
        timestamp: 1,
        props: {},
        initialState: {},
      })
    })

    const { byComponent } = exporter.api.getExportData().summary

    expect(JSON.parse(JSON.stringify(byComponent))).toEqual(
      JSON.parse('{"constructor":1,"toString":2,"__proto__":1,"Button":1}')
    )
    expect(Object.getPrototypeOf(byComponent)).toBe(Object.prototype)
  })
})
