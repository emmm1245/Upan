// 这个文件用于获取 Electron 桌面环境桥接对象。
type DesktopBridge = {
  isDesktop: boolean
  platform: string
  versions: {
    app: string
    electron: string
    chrome: string
    node: string
  }
  openLogsDirectory: () => Promise<{
    ok: boolean
    message?: string
  }>
  exportDataMigration: () => Promise<{
    ok: boolean
    filePath?: string
    message?: string
  }>
  importDataMigration: () => Promise<{
    ok: boolean
    filePath?: string
    message?: string
  }>
  onDataMigrationProgress: (listener: (payload: {
    operation: 'export' | 'import'
    phase: string
    percent: number
    message: string
  }) => void) => () => void
  showNotification: (payload: { title: string, body?: string, silent?: boolean }) => Promise<{
    ok: boolean
    message?: string
  }>
  setTitleBarTheme: (payload: { isDarkMode: boolean }) => Promise<{
    ok: boolean
  }>
}

export function getDesktopBridge(): DesktopBridge {
  if (typeof window === 'undefined' || !window.upanDesktop?.isDesktop) {
    throw new Error('Desktop bridge is only available in Electron environment')
  }

  return window.upanDesktop
}
