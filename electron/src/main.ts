// 这个文件用于启动 Electron 主进程并托管本地 server 与主窗口。
import path from 'node:path'
import fs from 'node:fs'
import { app, BrowserWindow, ipcMain, shell, Menu, Notification, dialog, session, Tray, clipboard, nativeImage } from 'electron'
import type { OpenDialogOptions, SaveDialogOptions } from 'electron'
import { createRendererStateStore } from './renderer-state'
import { exportDataMigrationZip, importDataMigrationZip } from './data-migration'
import {
  closePetWindow,
  forwardPetHitPointerEvent,
  getPetWindowBounds,
  movePetWindowFast,
  openPetWindow,
  persistCurrentPetWindowBounds,
  resizePetWindow,
  setPetWindowInputMode,
  setPetWindowInteractiveRegions,
  sendPetWindowSnapshot,
  showPetWindowContextMenu,
  type PetHitPointerEventPayload,
  type PetWindowInteractiveRegion,
} from './pet/pet-window'

app.setName('Upan')
if (process.platform === 'win32') {
  app.setAppUserModelId('com.upan.app')
}
app.setAppLogsPath()
process.env.NODE_ENV = app.isPackaged ? 'production' : 'development'
const isDevelopment = process.env.NODE_ENV === 'development'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let localServer: LocalServerHandle | null = null
let rendererStateStore: ReturnType<typeof createRendererStateStore> | null = null
let startupLogPath: string | null = null
let isDataMigrationImporting = false
let isAppQuitting = false
const titleBarOverlayHeight = 40
const globalSettingsStorageKey = 'upan:global-settings'
const aiDevToolsKey = 'upan:ai-devtools'
const aiRecordsPath = path.join(process.cwd(), '.devtools', 'generations.json')
const clearRecordsMarker = aiRecordsPath + '.clear'

type LocalServerHandle = {
  prepareProjectFolder: (path: string) => { ticket: string; path: string; name: string }
  getProjectFolder: (id: string) => string
  projectFile: (id: string, name: string) => string
  aiDevTools: { enabled: boolean; used: boolean }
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
    titleBarStyle: 'hidden',
    titleBarOverlay: getTitleBarOverlayOptions(false),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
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

  mainWindow.on('close', (event) => {
    if (isAppQuitting || !shouldMinimizeMainWindowOnClose()) {
      return
    }

    event.preventDefault()
    writeStartupLog('createMainWindow:close-to-tray')
    mainWindow?.hide()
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
  if (isDevelopment && fs.existsSync(clearRecordsMarker)) {
    try {
      fs.rmSync(aiRecordsPath, { force: true })
      fs.unlinkSync(clearRecordsMarker)
    } catch (error) {
      writeStartupLog(`清理 AI 调试记录失败：${formatError(error)}`)
    }
  }
  writeStartupLog('bootstrap:renderer-state-ready')
  initializeTray()
  writeStartupLog('bootstrap:tray-ready')
  localServer = await startEmbeddedServer()
  writeStartupLog(`bootstrap:server-started host=${localServer.host} port=${localServer.port}`)
  registerDesktopIpc()
  writeStartupLog('bootstrap:ipc-registered')
  await createMainWindow()
  writeStartupLog('bootstrap:window-created')

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow()
      return
    }

    showMainWindow()
  })
}

app.on('window-all-closed', () => {
  writeStartupLog('app:window-all-closed')
  if (isDataMigrationImporting) {
    writeDataMigrationLog('window-all-closed:skip-quit import-in-progress')
    return
  }

  if (process.platform !== 'darwin') {
    void app.quit()
  }
})

app.on('before-quit', async () => {
  isAppQuitting = true
  writeStartupLog('app:before-quit')
  closePetWindow()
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

  const server = await startServer({
    host: '127.0.0.1',
    port: app.isPackaged ? 0 : 42713,
    dataDir,
    resourceDir: serverRoot,
    rendererDir,
    runtimeMode: 'embedded',
    enableDocs: false,
    logger: true,
  })
  server.aiDevTools.enabled = isDevelopment && !fs.existsSync(clearRecordsMarker)
    && rendererStateStore?.get(aiDevToolsKey) === 'true'
  return server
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
  const serverOrigin = localServer ? `http://${localServer.host}:${localServer.port}` : 'http://127.0.0.1:42713'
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

function initializeTray() {
  if (tray) {
    return
  }

  tray = new Tray(resolveAppIconPath())
  tray.setToolTip('Upan')
  tray.setContextMenu(createTrayMenu())
  tray.on('click', () => {
    showMainWindow()
  })
  tray.on('double-click', () => {
    showMainWindow()
  })
}

function createTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: '打开 Upan',
      click: () => {
        showMainWindow()
      },
    },
    {
      type: 'separator',
    },
    {
      label: '退出',
      click: () => {
        isAppQuitting = true
        app.quit()
      },
    },
  ])
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    void createMainWindow()
    return
  }

  mainWindow.show()

  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }

  mainWindow.focus()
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
  ipcMain.on('upan:is-development', (event) => {
    event.returnValue = isDevelopment
  })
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

  ipcMain.handle('upan:set-title-bar-theme', (_event, payload: unknown) => {
    const isDarkMode = typeof payload === 'object'
      && payload !== null
      && (payload as { isDarkMode?: unknown }).isDarkMode === true

    mainWindow?.setTitleBarOverlay(getTitleBarOverlayOptions(isDarkMode))

    return { ok: true }
  })

  ipcMain.handle('upan:write-image-to-clipboard', (_event, payload: unknown) => {
    const png = typeof payload === 'object'
      && payload !== null
      && (payload as { png?: unknown }).png instanceof Uint8Array
      ? (payload as { png: Uint8Array }).png
      : null

    if (!png || png.byteLength === 0) {
      return {
        ok: false,
        message: '图片数据为空。',
      }
    }

    const image = nativeImage.createFromBuffer(Buffer.from(png))
    if (image.isEmpty()) {
      return {
        ok: false,
        message: '图片数据无效。',
      }
    }

    clipboard.writeImage(image)

    return { ok: true }
  })

  if (isDevelopment) {
    ipcMain.handle('upan:ai-devtools', (_, action: 'read' | 'clear' | boolean) => {
      if (!localServer || !rendererStateStore) throw new Error('本地服务尚未就绪。')
      const tools = localServer.aiDevTools
      if (typeof action === 'boolean' || action === 'clear') {
        if (action === true && fs.existsSync(clearRecordsMarker)) throw new Error('请重启后再开启调试。')
        const enabled = action === true
        rendererStateStore.set(aiDevToolsKey, String(enabled))
        tools.enabled = enabled
      }
      if (action === 'clear') {
        if (tools.used) {
          // 本次进程仍可能将缓存写回，重启后在加载服务前清理。
          fs.mkdirSync(path.dirname(aiRecordsPath), { recursive: true })
          fs.writeFileSync(clearRecordsMarker, '')
        } else {
          fs.rmSync(aiRecordsPath, { force: true })
        }
      }
      return {
        enabled: tools.enabled,
        bytes: fs.statSync(aiRecordsPath, { throwIfNoEntry: false })?.size ?? 0,
        used: tools.used,
        pending: fs.existsSync(clearRecordsMarker),
      }
    })
  }

  ipcMain.handle('upan:choose-project-folder', async event => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !localServer) return
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择项目文件夹', buttonLabel: '选择文件夹', properties: ['openDirectory', 'createDirectory'],
    })
    if (!result.canceled && result.filePaths[0]) return localServer.prepareProjectFolder(result.filePaths[0])
  })

  ipcMain.handle('upan:locate-project-file', (event, id: string, name: string) => {
    if (mainWindow && event.sender === mainWindow.webContents && localServer) shell.showItemInFolder(localServer.projectFile(id, name))
  })

  ipcMain.handle('upan:open-project-folder', async (event, id: string) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !localServer) return
    const root = localServer.getProjectFolder(id)
    if (root && await shell.openPath(root)) throw new Error('无法打开项目文件夹。')
  })

  ipcMain.handle('upan:open-logs-directory', async () => {
    if (!isDevelopment) return { ok: false, message: '仅开发环境可用。' }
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

  ipcMain.handle('upan:export-data-migration', async () => {
    writeDataMigrationLog('export:dialog:start')
    const saveOptions: SaveDialogOptions = {
      title: '导出 Upan 迁移包',
      defaultPath: `Upan-Migration-${formatMigrationStamp()}.zip`,
      filters: [
        { name: 'Upan 迁移包', extensions: ['zip'] },
      ],
    }
    const result = mainWindow
      ? await dialog.showSaveDialog(mainWindow, saveOptions)
      : await dialog.showSaveDialog(saveOptions)

    if (result.canceled || !result.filePath) {
      writeDataMigrationLog('export:dialog:canceled')
      return { ok: false, message: '已取消导出。' }
    }

    try {
      writeDataMigrationLog(`export:start target=${result.filePath}`)
      sendDataMigrationProgress('export', 'prepare', 10, '正在准备导出数据...')
      await session.defaultSession.flushStorageData()
      writeDataMigrationLog('export:session-flushed')
      sendDataMigrationProgress('export', 'stop-server', 25, '正在暂停本地服务...')
      await stopEmbeddedServer()
      writeDataMigrationLog('export:server-stopped')
      sendDataMigrationProgress('export', 'write-zip', 45, '正在写入迁移包...')
      const migrationResult = await exportDataMigrationZip(app.getPath('userData'), result.filePath)
      writeDataMigrationLog(`export:zip-done target=${migrationResult.filePath ?? ''}`)
      sendDataMigrationProgress('export', 'restore', 85, '正在恢复应用...')
      localServer = await startEmbeddedServer()
      writeDataMigrationLog(`export:server-restarted host=${localServer.host} port=${localServer.port}`)

      if (mainWindow) {
        await mainWindow.loadURL(await resolveRendererEntryUrl())
        writeDataMigrationLog('export:window-reloaded')
      }

      writeDataMigrationLog('export:done')
      sendDataMigrationProgress('export', 'done', 100, '迁移包导出完成。')
      return migrationResult
    } catch (error) {
      writeDataMigrationLog(`export:error ${formatError(error)}`)
      sendDataMigrationProgress('export', 'error', 100, '导出迁移包失败。')
      if (!localServer) {
        localServer = await startEmbeddedServer()
        writeDataMigrationLog(`export:server-restored host=${localServer.host} port=${localServer.port}`)
        if (mainWindow) {
          await mainWindow.loadURL(await resolveRendererEntryUrl())
          writeDataMigrationLog('export:window-restored')
        }
      }

      return {
        ok: false,
        message: error instanceof Error ? error.message : '导出迁移包失败。',
      }
    }
  })

  ipcMain.handle('upan:import-data-migration', async () => {
    writeDataMigrationLog('import:dialog:start')
    const openOptions: OpenDialogOptions = {
      title: '导入 Upan 迁移包',
      properties: ['openFile'],
      filters: [
        { name: 'Upan 迁移包', extensions: ['zip'] },
      ],
    }
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, openOptions)
      : await dialog.showOpenDialog(openOptions)

    if (result.canceled || result.filePaths.length === 0) {
      writeDataMigrationLog('import:dialog:canceled')
      return { ok: false, message: '已取消导入。' }
    }

    try {
      writeDataMigrationLog(`import:start source=${result.filePaths[0]}`)
      sendDataMigrationProgress('import', 'extract', 15, '正在解压迁移包...')
      await session.defaultSession.flushStorageData()
      writeDataMigrationLog('import:session-flushed')
      const migrationResult = await importDataMigrationZip(app.getPath('userData'), result.filePaths[0], {
        log(message) {
          writeDataMigrationLog(message)
          sendImportProgressByLog(message)
        },
        async beforeReplace() {
          isDataMigrationImporting = true
          sendDataMigrationProgress('import', 'stop-server', 55, '正在暂停本地服务...')
          writeDataMigrationLog('import:before-replace:start')
          mainWindow?.destroy()
          writeDataMigrationLog('import:window-destroyed')
          await stopEmbeddedServer()
          writeDataMigrationLog('import:server-stopped')
        },
      })

      writeDataMigrationLog('import:done relaunching')
      sendDataMigrationProgress('import', 'done', 100, '导入完成，正在重启应用...')
      app.relaunch()
      app.exit(0)

      return migrationResult
    } catch (error) {
      writeDataMigrationLog(`import:error ${formatError(error)}`)
      sendDataMigrationProgress('import', 'error', 100, '导入迁移包失败。')
      isDataMigrationImporting = false

      if (!localServer) {
        localServer = await startEmbeddedServer()
        writeDataMigrationLog(`import:server-restored host=${localServer.host} port=${localServer.port}`)
      }

      if (!mainWindow) {
        await createMainWindow()
        writeDataMigrationLog('import:window-restored')
      }

      return {
        ok: false,
        message: error instanceof Error ? error.message : '导入迁移包失败。',
      }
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

  ipcMain.handle('upan:open-pet-window', async () => {
    try {
      await openPetWindow({
        rendererUrl: await resolveRendererEntryUrl(),
        preloadPath: path.join(__dirname, 'preload.js'),
        hitPreloadPath: path.join(__dirname, 'pet', 'pet-hit-preload.js'),
        iconPath: resolveAppIconPath(),
        userDataDir: app.getPath('userData'),
      })

      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : '打开智能伙伴失败。',
      }
    }
  })

  ipcMain.handle('upan:close-pet-window', async () => {
    closePetWindow()
    return { ok: true }
  })

  ipcMain.handle('upan:show-pet-context-menu', async (_event, payload: unknown) => {
    const uagentEnabled = typeof payload === 'object'
      && payload !== null
      && (payload as { uagentEnabled?: unknown }).uagentEnabled === true

    showPetWindowContextMenu({ uagentEnabled })
    return { ok: true }
  })

  ipcMain.handle('upan:get-pet-window-bounds', async () => ({
    ok: true,
    bounds: getPetWindowBounds(),
  }))

  ipcMain.on('upan:move-pet-window-fast', (_event, payload: unknown) => {
    const x = typeof payload === 'object' && payload !== null && typeof (payload as { x?: unknown }).x === 'number'
      ? (payload as { x: number }).x
      : NaN
    const y = typeof payload === 'object' && payload !== null && typeof (payload as { y?: unknown }).y === 'number'
      ? (payload as { y: number }).y
      : NaN

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return
    }

    movePetWindowFast(x, y)
  })

  ipcMain.on('upan:finish-pet-window-drag', () => {
    persistCurrentPetWindowBounds()
  })

  ipcMain.on('upan:pet-hit-pointer-event', (_event, payload: unknown) => {
    const normalized = normalizePetHitPointerEvent(payload)

    if (!normalized) {
      return
    }

    forwardPetHitPointerEvent(normalized)
  })

  ipcMain.handle('upan:resize-pet-window', async (_event, payload: unknown) => {
    const width = typeof payload === 'object' && payload !== null && typeof (payload as { width?: unknown }).width === 'number'
      ? (payload as { width: number }).width
      : NaN
    const height = typeof payload === 'object' && payload !== null && typeof (payload as { height?: unknown }).height === 'number'
      ? (payload as { height: number }).height
      : NaN

    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      return {
        ok: false,
        message: '智能伙伴窗口尺寸无效。',
      }
    }

    return {
      ok: true,
      bounds: resizePetWindow(width, height),
    }
  })

  ipcMain.handle('upan:set-pet-interactive-regions', async (_event, payload: unknown) => {
    const regions = typeof payload === 'object'
      && payload !== null
      && Array.isArray((payload as { regions?: unknown }).regions)
      ? (payload as { regions: unknown[] }).regions
          .map(normalizePetInteractiveRegion)
          .filter((region): region is PetWindowInteractiveRegion => Boolean(region))
      : []

    setPetWindowInteractiveRegions(regions)

    return { ok: true }
  })

  ipcMain.handle('upan:set-pet-input-mode', async (_event, payload: unknown) => {
    const enabled = typeof payload === 'object'
      && payload !== null
      && (payload as { enabled?: unknown }).enabled === true

    setPetWindowInputMode(enabled)

    return { ok: true }
  })

  ipcMain.handle('upan:open-pet-assets-directory', async () => {
    const targetPath = path.join(app.getPath('userData'), 'data', 'pets', 'assets')
    fs.mkdirSync(targetPath, { recursive: true })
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

  ipcMain.handle('upan:send-pet-snapshot', (_event, payload: unknown) => {
    const animation = typeof payload === 'object' && payload !== null && typeof (payload as { animation?: unknown }).animation === 'string'
      ? (payload as { animation: string }).animation
      : 'idle'
    const bubbleText = typeof payload === 'object' && payload !== null && typeof (payload as { bubbleText?: unknown }).bubbleText === 'string'
      ? (payload as { bubbleText: string }).bubbleText
      : ''
    const bubbleTtlMs = typeof payload === 'object'
      && payload !== null
      && typeof (payload as { bubbleTtlMs?: unknown }).bubbleTtlMs === 'number'
      ? (payload as { bubbleTtlMs: number }).bubbleTtlMs
      : undefined

    sendPetWindowSnapshot({ animation, bubbleText, bubbleTtlMs })

    return { ok: true }
  })
}

function getTitleBarOverlayOptions(isDarkMode: boolean) {
  return {
    height: titleBarOverlayHeight,
    color: isDarkMode ? '#141414' : '#f7f7f5',
    symbolColor: isDarkMode ? '#f3efe6' : '#111111',
  }
}

function shouldMinimizeMainWindowOnClose() {
  try {
    const rawValue = rendererStateStore?.get(globalSettingsStorageKey)
    const parsed = rawValue ? JSON.parse(rawValue) as { closeToMinimize?: unknown } : {}

    return typeof parsed.closeToMinimize === 'boolean'
      ? parsed.closeToMinimize
      : true
  } catch {
    return true
  }
}

function formatMigrationStamp() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
}

function writeDataMigrationLog(message: string) {
  try {
    const logFile = path.join(app.getPath('userData'), 'logs', 'data-migration.log')
    fs.mkdirSync(path.dirname(logFile), { recursive: true })
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${message}\n`, 'utf8')
  } catch (error) {
    console.error('Failed to write data migration log:', error)
  }
}

function sendDataMigrationProgress(
  operation: 'export' | 'import',
  phase: string,
  percent: number,
  message: string,
) {
  mainWindow?.webContents.send('upan:data-migration-progress', {
    operation,
    phase,
    percent,
    message,
  })
}

function sendImportProgressByLog(message: string) {
  if (message === 'extract:done') {
    sendDataMigrationProgress('import', 'validate', 40, '正在校验迁移包...')
    return
  }

  if (message === 'validate:done') {
    sendDataMigrationProgress('import', 'ready', 50, '迁移包校验完成，准备覆盖数据...')
    return
  }

  if (message === 'replace:start') {
    sendDataMigrationProgress('import', 'replace', 65, '正在覆盖核心数据...')
    return
  }

  if (message.startsWith('replace:activate:done entry=data')) {
    sendDataMigrationProgress('import', 'replace', 82, '核心数据已覆盖，正在处理本地状态...')
    return
  }

  if (message === 'replace:done') {
    sendDataMigrationProgress('import', 'restart', 95, '正在完成导入并准备重启...')
  }
}

function normalizePetInteractiveRegion(input: unknown): PetWindowInteractiveRegion | null {
  if (typeof input !== 'object' || input === null) {
    return null
  }

  const record = input as {
    x?: unknown
    y?: unknown
    width?: unknown
    height?: unknown
    padding?: unknown
    role?: unknown
  }
  const x = typeof record.x === 'number' ? record.x : NaN
  const y = typeof record.y === 'number' ? record.y : NaN
  const width = typeof record.width === 'number' ? record.width : NaN
  const height = typeof record.height === 'number' ? record.height : NaN
  const padding = typeof record.padding === 'number' ? record.padding : 0

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return null
  }

  if (width <= 0 || height <= 0) {
    return null
  }

  return {
    x,
    y,
    width,
    height,
    padding: Number.isFinite(padding) ? padding : 0,
    role: record.role === 'pet' || record.role === 'bubble' || record.role === 'dialog' ? record.role : undefined,
  }
}

function normalizePetHitPointerEvent(input: unknown): PetHitPointerEventPayload | null {
  if (typeof input !== 'object' || input === null) {
    return null
  }

  const record = input as {
    type?: unknown
    button?: unknown
    pointerId?: unknown
    clientX?: unknown
    clientY?: unknown
    screenX?: unknown
    screenY?: unknown
  }
  const type = record.type

  if (
    type !== 'pointerdown'
    && type !== 'pointermove'
    && type !== 'pointerup'
    && type !== 'pointercancel'
    && type !== 'contextmenu'
  ) {
    return null
  }

  const button = typeof record.button === 'number' ? record.button : 0
  const pointerId = typeof record.pointerId === 'number' ? record.pointerId : 1
  const clientX = typeof record.clientX === 'number' ? record.clientX : NaN
  const clientY = typeof record.clientY === 'number' ? record.clientY : NaN
  const screenX = typeof record.screenX === 'number' ? record.screenX : NaN
  const screenY = typeof record.screenY === 'number' ? record.screenY : NaN

  if (
    !Number.isFinite(button)
    || !Number.isFinite(pointerId)
    || !Number.isFinite(clientX)
    || !Number.isFinite(clientY)
    || !Number.isFinite(screenX)
    || !Number.isFinite(screenY)
  ) {
    return null
  }

  return {
    type,
    button,
    pointerId,
    clientX,
    clientY,
    screenX,
    screenY,
  }
}
