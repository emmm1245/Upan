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
  onDataMigrationProgress: (listener: (payload: {
    operation: 'export' | 'import'
    phase: string
    percent: number
    message: string
  }) => void) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, payload: {
      operation: 'export' | 'import'
      phase: string
      percent: number
      message: string
    }) => {
      listener(payload)
    }

    ipcRenderer.on('upan:data-migration-progress', wrappedListener)

    return () => {
      ipcRenderer.removeListener('upan:data-migration-progress', wrappedListener)
    }
  },
  showNotification: (payload: { title: string, body?: string, silent?: boolean }) =>
    ipcRenderer.invoke('upan:show-notification', payload) as Promise<{
      ok: boolean
      message?: string
    }>,
  openPetWindow: () => ipcRenderer.invoke('upan:open-pet-window') as Promise<{
    ok: boolean
    message?: string
  }>,
  closePetWindow: () => ipcRenderer.invoke('upan:close-pet-window') as Promise<{
    ok: boolean
  }>,
  showPetContextMenu: (payload: { uagentEnabled: boolean }) => ipcRenderer.invoke('upan:show-pet-context-menu', payload) as Promise<{
    ok: boolean
  }>,
  getPetWindowBounds: () => ipcRenderer.invoke('upan:get-pet-window-bounds') as Promise<{
    ok: boolean
    bounds: { x: number, y: number, width: number, height: number } | null
  }>,
  movePetWindow: (payload: { x: number, y: number }) =>
    ipcRenderer.invoke('upan:move-pet-window', payload) as Promise<{
      ok: boolean
      message?: string
      bounds?: { x: number, y: number, width: number, height: number } | null
    }>,
  movePetWindowFast: (payload: { x: number, y: number }) => {
    ipcRenderer.send('upan:move-pet-window-fast', payload)
  },
  finishPetWindowDrag: () => {
    ipcRenderer.send('upan:finish-pet-window-drag')
  },
  resizePetWindow: (payload: { width: number, height: number }) =>
    ipcRenderer.invoke('upan:resize-pet-window', payload) as Promise<{
      ok: boolean
      message?: string
      bounds?: { x: number, y: number, width: number, height: number } | null
    }>,
  setPetMouseEventsIgnored: (payload: { ignored: boolean }) =>
    ipcRenderer.invoke('upan:set-pet-mouse-events-ignored', payload) as Promise<{
      ok: boolean
    }>,
  setPetInputMode: (payload: { enabled: boolean }) =>
    ipcRenderer.invoke('upan:set-pet-input-mode', payload) as Promise<{
      ok: boolean
    }>,
  getPetCursorSnapshot: () => ipcRenderer.invoke('upan:get-pet-cursor-snapshot') as Promise<{
    ok: boolean
    snapshot: {
      cursor: { x: number, y: number }
      bounds: { x: number, y: number, width: number, height: number }
    } | null
  }>,
  openPetAssetsDirectory: () => ipcRenderer.invoke('upan:open-pet-assets-directory') as Promise<{
    ok: boolean
    message?: string
  }>,
  sendPetSnapshot: (payload: { animation: string, bubbleText: string }) =>
    ipcRenderer.invoke('upan:send-pet-snapshot', payload) as Promise<{
      ok: boolean
    }>,
  onPetSnapshot: (listener: (payload: { animation: string, bubbleText: string }) => void) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, payload: { animation: string, bubbleText: string }) => {
      listener(payload)
    }

    ipcRenderer.on('upan:pet-snapshot', wrappedListener)

    return () => {
      ipcRenderer.removeListener('upan:pet-snapshot', wrappedListener)
    }
  },
  onPetUAgentCommand: (listener: (payload: { mode: 'latest' | 'new' }) => void) => {
    const wrappedListener = (_event: Electron.IpcRendererEvent, payload: { mode: 'latest' | 'new' }) => {
      listener(payload)
    }

    ipcRenderer.on('upan:pet-uagent-command', wrappedListener)

    return () => {
      ipcRenderer.removeListener('upan:pet-uagent-command', wrappedListener)
    }
  },
  setTitleBarTheme: (payload: { isDarkMode: boolean }) =>
    ipcRenderer.invoke('upan:set-title-bar-theme', payload) as Promise<{
      ok: boolean
    }>,
  storageGet: (key: string) => ipcRenderer.sendSync('upan:storage-get-sync', key) as string | null,
  storageSet: (key: string, value: string) => {
    ipcRenderer.sendSync('upan:storage-set-sync', { key, value })
  },
  storageRemove: (key: string) => {
    ipcRenderer.sendSync('upan:storage-remove-sync', key)
  },
})
