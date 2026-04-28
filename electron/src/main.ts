// 这个文件用于启动 Electron 主进程并托管本地 server 与主窗口。
import path from 'node:path'
import fs from 'node:fs'
import { app, BrowserWindow, ipcMain, shell, Menu, Notification } from 'electron'
import { createRendererStateStore } from './renderer-state'

app.setName('Upan')
if (process.platform === 'win32') {
  app.setAppUserModelId('com.upan.app')
}
app.setAppLogsPath()
process.env.NODE_ENV = app.isPackaged ? 'production' : 'development'
const isDevelopment = process.env.NODE_ENV === 'development'

let mainWindow: BrowserWindow | null = null
let localServer: LocalServerHandle | null = null
let rendererStateStore: ReturnType<typeof createRendererStateStore> | null = null
let startupLogPath: string | null = null

type LocalServerHandle = {
  app: {
    log: {
      info: (message: string) => void
    }
  }
  host: string
  port: number
  close: () => Promise<void>
}

async function createMainWindow() {
  writeStartupLog('createMainWindow:start')
  const preloadPath = path.join(__dirname, 'preload.js')
  const iconPath = resolveAppIconPath()
  writeStartupLog(`createMainWindow:preload=${preloadPath}`)
  writeStartupLog(`createMainWindow:icon=${iconPath}`)

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 760,
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  Menu.setApplicationMenu(null)

  mainWindow.once('ready-to-show', () => {
    writeStartupLog('createMainWindow:ready-to-show')
    mainWindow?.show()
    mainWindow?.maximize()
  })

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    writeStartupLog(`createMainWindow:did-fail-load code=${errorCode} description=${errorDescription} url=${validatedURL}`)
    mainWindow?.show()
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    writeStartupLog(`createMainWindow:render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })

  mainWindow.webContents.on('did-finish-load', () => {
    writeStartupLog('createMainWindow:did-finish-load')
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    writeStartupLog('createMainWindow:closed')
    mainWindow = null
  })

  if (isDevelopment) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.key !== 'F12') {
        return
      }

      event.preventDefault()
      mainWindow?.webContents.toggleDevTools()
    })
  }

  const rendererUrl = await resolveRendererEntryUrl()
  writeStartupLog(`createMainWindow:loadURL=${rendererUrl}`)
  registerExternalLinkHandling(mainWindow, rendererUrl)
  await mainWindow.loadURL(rendererUrl)
}

async function bootstrap() {
  await app.whenReady()
  initializeStartupLog()
  writeStartupLog(`bootstrap:ready packaged=${app.isPackaged}`)
  writeStartupLog(`bootstrap:appPath=${app.getAppPath()}`)
  writeStartupLog(`bootstrap:resourcesPath=${process.resourcesPath}`)
  writeStartupLog(`bootstrap:userData=${app.getPath('userData')}`)
  rendererStateStore = createRendererStateStore(app.getPath('userData'))
  writeStartupLog('bootstrap:renderer-state-ready')
  localServer = await startEmbeddedServer()
  writeStartupLog(`bootstrap:server-started host=${localServer.host} port=${localServer.port}`)
  registerDesktopIpc()
  writeStartupLog('bootstrap:ipc-registered')
  await createMainWindow()
  writeStartupLog('bootstrap:window-created')

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow()
    }
  })
}

app.on('window-all-closed', () => {
  writeStartupLog('app:window-all-closed')
  if (process.platform !== 'darwin') {
    void app.quit()
  }
})

app.on('before-quit', async () => {
  writeStartupLog('app:before-quit')
  await stopEmbeddedServer()
})

void bootstrap().catch((error) => {
  writeStartupLog(`bootstrap:error ${formatError(error)}`)
  console.error('Electron bootstrap failed:', error)
  void app.quit()
})

async function startEmbeddedServer() {
  writeStartupLog('startEmbeddedServer:start')
  const workspaceRoot = path.resolve(__dirname, '..', '..')
  const packagedBundleRoot = path.join(app.getAppPath(), 'app-bundle')
  const developmentBundleRoot = path.join(workspaceRoot, 'electron', 'app-bundle')
  const bundleRoot = app.isPackaged ? packagedBundleRoot : developmentBundleRoot
  const serverRoot = path.join(bundleRoot, 'server')
  const rendererDir = app.isPackaged
    ? path.join(bundleRoot, 'web')
    : path.join(workspaceRoot, 'web', 'dist')
  const dataDir = path.join(app.getPath('userData'), 'data')
  writeStartupLog(`startEmbeddedServer:workspaceRoot=${workspaceRoot}`)
  writeStartupLog(`startEmbeddedServer:bundleRoot=${bundleRoot}`)
  writeStartupLog(`startEmbeddedServer:serverRoot=${serverRoot}`)
  writeStartupLog(`startEmbeddedServer:rendererDir=${rendererDir}`)
  writeStartupLog(`startEmbeddedServer:dataDir=${dataDir}`)
  const { startServer } = loadServerModule(workspaceRoot)

  return startServer({
    host: '127.0.0.1',
    port: app.isPackaged ? 0 : 3030,
    dataDir,
    resourceDir: serverRoot,
    rendererDir,
    runtimeMode: 'embedded',
    enableDocs: false,
    logger: true,
  })
}

async function stopEmbeddedServer() {
  if (!localServer) {
    return
  }

  const activeServer = localServer
  localServer = null
  await activeServer.close()
}

async function resolveRendererEntryUrl() {
  const serverOrigin = localServer ? `http://${localServer.host}:${localServer.port}` : 'http://127.0.0.1:3030'
  return serverOrigin
}

function loadServerModule(workspaceRoot: string) {
  const packagedBundleRoot = path.join(app.getAppPath(), 'app-bundle')
  const developmentBundleRoot = path.join(workspaceRoot, 'electron', 'app-bundle')
  const bundleRoot = app.isPackaged ? packagedBundleRoot : developmentBundleRoot
  const serverEntryPath = app.isPackaged
    ? path.join(bundleRoot, 'server', 'server.js')
    : path.join(bundleRoot, 'server', 'server.js')

  writeStartupLog(`loadServerModule:path=${serverEntryPath}`)
  return require(serverEntryPath) as {
    startServer: (options: {
      host: string
      port: number
      dataDir: string
      resourceDir: string
      rendererDir?: string
      runtimeMode?: 'embedded' | 'legacy-web'
      enableDocs?: boolean
      logger?: boolean
    }) => Promise<LocalServerHandle>
  }
}

function initializeStartupLog() {
  startupLogPath = path.join(app.getPath('userData'), 'logs', 'startup.log')
  fs.mkdirSync(path.dirname(startupLogPath), { recursive: true })
  fs.appendFileSync(startupLogPath, `\n=== ${new Date().toISOString()} ===\n`, 'utf8')
}

function writeStartupLog(message: string) {
  if (!startupLogPath) {
    return
  }

  try {
    fs.appendFileSync(startupLogPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8')
  } catch (error) {
    console.error('Failed to write startup log:', error)
  }
}

function formatError(error: unknown) {
  if (error instanceof Error) {
    return `${error.message}\n${error.stack ?? ''}`
  }

  return String(error)
}

function resolveAppIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'icon.png')
  }

  return path.resolve(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')
}

function registerExternalLinkHandling(window: BrowserWindow, rendererUrl: string) {
  const rendererOrigin = new URL(rendererUrl).origin

  window.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalUrl(url, rendererOrigin)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (isInternalUrl(url, rendererOrigin)) {
      return
    }

    event.preventDefault()
    void openExternalUrl(url, rendererOrigin)
  })
}

function isInternalUrl(url: string, rendererOrigin: string) {
  try {
    return new URL(url).origin === rendererOrigin
  } catch {
    return false
  }
}

async function openExternalUrl(url: string, rendererOrigin: string) {
  if (isInternalUrl(url, rendererOrigin)) {
    return
  }

  if (!isExternalLinkProtocol(url)) {
    return
  }

  await shell.openExternal(url)
}

function isExternalLinkProtocol(url: string) {
  try {
    const protocol = new URL(url).protocol
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:'
  } catch {
    return false
  }
}

function registerDesktopIpc() {
  ipcMain.on('upan:storage-get-sync', (event, key: unknown) => {
    const normalizedKey = typeof key === 'string' ? key.trim() : ''

    event.returnValue = normalizedKey && rendererStateStore
      ? rendererStateStore.get(normalizedKey)
      : null
  })

  ipcMain.on('upan:storage-set-sync', (event, payload: unknown) => {
    const key = typeof payload === 'object' && payload !== null && typeof (payload as { key?: unknown }).key === 'string'
      ? (payload as { key: string }).key.trim()
      : ''
    const value = typeof payload === 'object' && payload !== null && typeof (payload as { value?: unknown }).value === 'string'
      ? (payload as { value: string }).value
      : ''

    if (key && rendererStateStore) {
      rendererStateStore.set(key, value)
    }

    event.returnValue = null
  })

  ipcMain.on('upan:storage-remove-sync', (event, key: unknown) => {
    const normalizedKey = typeof key === 'string' ? key.trim() : ''

    if (normalizedKey && rendererStateStore) {
      rendererStateStore.remove(normalizedKey)
    }

    event.returnValue = null
  })

  ipcMain.handle('upan:open-logs-directory', async () => {
    const targetPath = app.getPath('logs')
    const result = await shell.openPath(targetPath)

    return result
      ? {
          ok: false,
          message: result,
        }
      : {
          ok: true,
        }
  })

  ipcMain.handle('upan:show-notification', async (_event, payload: unknown) => {
    const title = typeof payload === 'object' && payload !== null && typeof (payload as { title?: unknown }).title === 'string'
      ? (payload as { title: string }).title.trim()
      : ''
    const body = typeof payload === 'object' && payload !== null && typeof (payload as { body?: unknown }).body === 'string'
      ? (payload as { body: string }).body.trim()
      : ''
    const silent = typeof payload === 'object' && payload !== null && typeof (payload as { silent?: unknown }).silent === 'boolean'
      ? (payload as { silent: boolean }).silent
      : false

    if (!title) {
      return {
        ok: false,
        message: '通知标题不能为空。',
      }
    }

    if (!Notification.isSupported()) {
      return {
        ok: false,
        message: '当前系统环境不支持 Electron 通知。',
      }
    }

    new Notification({ title, body, silent }).show()
    return { ok: true }
  })
}
