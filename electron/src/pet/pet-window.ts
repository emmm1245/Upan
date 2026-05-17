// 这个文件用于创建和管理独立置顶的桌面宠物窗口。
import { BrowserWindow, Menu, screen, type Rectangle } from 'electron'

import { readPetWindowState, writePetWindowState } from './pet-window-state'

export type PetWindowSnapshot = {
  animation: string
  bubbleText: string
}

let petWindow: BrowserWindow | null = null
let petUserDataDir = ''

export async function openPetWindow(input: {
  rendererUrl: string
  preloadPath: string
  iconPath: string
  userDataDir: string
}) {
  petUserDataDir = input.userDataDir

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive()
    petWindow.setAlwaysOnTop(true, 'screen-saver')
    return petWindow
  }

  const savedBounds = readPetWindowState(input.userDataDir)

  petWindow = new BrowserWindow({
    x: savedBounds.x,
    y: savedBounds.y,
    width: savedBounds.width,
    height: savedBounds.height,
    minWidth: 160,
    minHeight: 160,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    show: false,
    icon: input.iconPath,
    webPreferences: {
      preload: input.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })

  petWindow.setAlwaysOnTop(true, 'screen-saver')
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  petWindow.setIgnoreMouseEvents(true, { forward: true })

  petWindow.once('ready-to-show', () => {
    petWindow?.showInactive()
  })

  petWindow.on('closed', () => {
    petWindow = null
  })

  petWindow.on('moved', () => persistPetWindowBounds())
  petWindow.on('resized', () => persistPetWindowBounds())

  await petWindow.loadURL(new URL('/pet-window', input.rendererUrl).toString())
  return petWindow
}

export function sendPetWindowSnapshot(snapshot: PetWindowSnapshot) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.webContents.send('upan:pet-snapshot', snapshot)
}

export function closePetWindow() {
  if (!petWindow || petWindow.isDestroyed()) {
    petWindow = null
    return
  }

  petWindow.close()
  petWindow = null
}

export function showPetWindowContextMenu(options: { uagentEnabled: boolean }) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  const activeWindow = petWindow
  const menu = Menu.buildFromTemplate([
    ...(options.uagentEnabled ? [
      {
        label: 'UAgent',
        submenu: [
          {
            label: '继续上次',
            click: () => {
              activeWindow.webContents.send('upan:pet-uagent-command', { mode: 'latest' })
            },
          },
          {
            label: '新会话',
            click: () => {
              activeWindow.webContents.send('upan:pet-uagent-command', { mode: 'new' })
            },
          },
        ],
      },
      {
        type: 'separator' as const,
      },
    ] : []),
    {
      label: '关闭宠物',
      click: () => {
        closePetWindow()
      },
    },
  ])

  menu.popup({ window: activeWindow })
}

export function setPetWindowInputMode(enabled: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.setFocusable(enabled)
  petWindow.setSkipTaskbar(true)
  petWindow.setIgnoreMouseEvents(false)

  if (enabled) {
    petWindow.focus()
    petWindow.setSkipTaskbar(true)
  }
}

export function setPetWindowMouseEventsIgnored(ignored: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.setIgnoreMouseEvents(ignored, { forward: true })
}

export function getPetWindowBounds(): Rectangle | null {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  return petWindow.getBounds()
}

export function movePetWindow(x: number, y: number) {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  const nextBounds = setPetWindowPosition(x, y)
  persistPetWindowBounds()
  return nextBounds
}

export function movePetWindowFast(x: number, y: number) {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  return setPetWindowPosition(x, y)
}

export function persistCurrentPetWindowBounds() {
  persistPetWindowBounds()
}

function setPetWindowPosition(x: number, y: number) {
  const activeWindow = petWindow

  if (!activeWindow || activeWindow.isDestroyed()) {
    return null
  }

  const bounds = activeWindow.getBounds()
  const nextBounds = {
    ...bounds,
    x: Math.round(x),
    y: Math.round(y),
  }

  activeWindow.setBounds(nextBounds, false)
  return nextBounds
}

export function resizePetWindow(width: number, height: number) {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  const bounds = petWindow.getBounds()
  const nextBounds = {
    ...bounds,
    width: Math.max(160, Math.round(width)),
    height: Math.max(160, Math.round(height)),
  }

  petWindow.setBounds(nextBounds, false)
  persistPetWindowBounds()
  return nextBounds
}

export function getPetCursorSnapshot() {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  return {
    cursor: screen.getCursorScreenPoint(),
    bounds: petWindow.getBounds(),
  }
}

function persistPetWindowBounds() {
  if (!petWindow || petWindow.isDestroyed() || !petUserDataDir) {
    return
  }

  writePetWindowState(petUserDataDir, petWindow.getBounds())
}
