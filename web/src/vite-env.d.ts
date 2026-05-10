// 这个文件用于声明前端运行时注入到 window 上的全局配置类型。
/// <reference types="vite/client" />

declare global {
  interface Window {
    __UPAN_RUNTIME__?: {
      apiBaseUrl?: string
    }
    upanDesktop?: {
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
      storageGet: (key: string) => string | null
      storageSet: (key: string, value: string) => void
      storageRemove: (key: string) => void
    }
  }
}

export {}
