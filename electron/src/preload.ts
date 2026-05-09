// 这个文件用于在保持上下文隔离的前提下向前端暴露最小桌面环境信息。
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('upanDesktop', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    app: process.env.npm_package_version ?? '0.0.0',
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  openLogsDirectory: () => ipcRenderer.invoke('upan:open-logs-directory') as Promise<{
    ok: boolean
    message?: string
  }>,
  exportDataMigration: () => ipcRenderer.invoke('upan:export-data-migration') as Promise<{
    ok: boolean
    filePath?: string
    message?: string
  }>,
  importDataMigration: () => ipcRenderer.invoke('upan:import-data-migration') as Promise<{
    ok: boolean
    filePath?: string
    message?: string
  }>,
  showNotification: (payload: { title: string, body?: string, silent?: boolean }) =>
    ipcRenderer.invoke('upan:show-notification', payload) as Promise<{
      ok: boolean
      message?: string
    }>,
  storageGet: (key: string) => ipcRenderer.sendSync('upan:storage-get-sync', key) as string | null,
  storageSet: (key: string, value: string) => {
    ipcRenderer.sendSync('upan:storage-set-sync', { key, value })
  },
  storageRemove: (key: string) => {
    ipcRenderer.sendSync('upan:storage-remove-sync', key)
  },
})
