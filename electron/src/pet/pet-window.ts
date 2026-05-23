// 这个文件用于创建和管理独立置顶的桌面宠物窗口。
import { BrowserWindow, Menu, powerMonitor, screen, type Rectangle } from 'electron'

import { readPetWindowState, writePetWindowState } from './pet-window-state'

export type PetWindowSnapshot = {
  animation: string
  bubbleText: string
}

export type PetWindowInteractiveRegion = {
  x: number
  y: number
  width: number
  height: number
  padding?: number
}

type PetWindowOpenInput = {
  rendererUrl: string
  preloadPath: string
  iconPath: string
  userDataDir: string
}

let petWindow: BrowserWindow | null = null
let petUserDataDir = ''
let petInteractiveRegions: PetWindowInteractiveRegion[] = []
let petInputModeEnabled = false
let petDragActive = false
let petContextMenuOpen = false
let petMouseEventsIgnored: boolean | null = null
let petPointerPollTimer: NodeJS.Timeout | null = null
let petPowerListenersRegistered = false
let lastPetWindowOpenInput: PetWindowOpenInput | null = null
let petPowerRecoveryTimer: NodeJS.Timeout | null = null
let petWindowReopeningAfterPowerStateChange = false
let lastPetPowerRecoveryAt = 0

const petPointerPollIntervalMs = 33
const petPowerRecoveryDelayMs = 800
const petPowerRecoveryCooldownMs = 5000

export async function openPetWindow(input: PetWindowOpenInput) {
  lastPetWindowOpenInput = input
  petUserDataDir = input.userDataDir

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive()
    petWindow.setAlwaysOnTop(true, 'screen-saver')
    startPetInteractionMonitors()
    reconcilePetWindowMouseEvents()
    return petWindow
  }

  const savedBounds = readPetWindowState(input.userDataDir)
  resetPetInteractionState()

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
  const activeWindow = petWindow

  activeWindow.setAlwaysOnTop(true, 'screen-saver')
  activeWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  applyPetWindowMouseEventsIgnored(true)
  startPetInteractionMonitors()

  activeWindow.once('ready-to-show', () => {
    activeWindow.showInactive()
    reconcilePetWindowMouseEvents()
  })

  activeWindow.on('closed', () => {
    if (petWindow !== activeWindow) {
      return
    }

    petWindow = null
    stopPetInteractionMonitors()
    resetPetInteractionState()
  })

  activeWindow.on('moved', () => {
    persistPetWindowBounds()
    reconcilePetWindowMouseEvents()
  })
  activeWindow.on('resized', () => {
    persistPetWindowBounds()
    reconcilePetWindowMouseEvents()
  })

  await activeWindow.loadURL(new URL('/pet-window', input.rendererUrl).toString())
  return activeWindow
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
    stopPetInteractionMonitors()
    resetPetInteractionState()
    return
  }

  const activeWindow = petWindow

  petWindow = null
  stopPetInteractionMonitors()
  resetPetInteractionState()
  activeWindow.close()
}

export function showPetWindowContextMenu(options: { uagentEnabled: boolean }) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  const activeWindow = petWindow
  petContextMenuOpen = true
  reconcilePetWindowMouseEvents()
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

  menu.popup({
    window: activeWindow,
    callback: () => {
      petContextMenuOpen = false
      reconcilePetWindowMouseEvents()
    },
  })
}

export function setPetWindowInputMode(enabled: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petInputModeEnabled = enabled
  petWindow.setFocusable(enabled)
  petWindow.setSkipTaskbar(true)

  if (enabled) {
    applyPetWindowMouseEventsIgnored(false)
    petWindow.focus()
    petWindow.setSkipTaskbar(true)
    return
  }

  reconcilePetWindowMouseEvents()
}

export function setPetWindowInteractiveRegions(regions: PetWindowInteractiveRegion[]) {
  petInteractiveRegions = regions
  reconcilePetWindowMouseEvents()
}

export function setPetWindowDragActive(active: boolean) {
  petDragActive = active
  reconcilePetWindowMouseEvents()
}

export function getPetWindowBounds(): Rectangle | null {
  if (!petWindow || petWindow.isDestroyed()) {
    return null
  }

  return petWindow.getBounds()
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
  reconcilePetWindowMouseEvents()
  return nextBounds
}

function persistPetWindowBounds() {
  if (!petWindow || petWindow.isDestroyed() || !petUserDataDir) {
    return
  }

  writePetWindowState(petUserDataDir, petWindow.getBounds())
}

function startPetInteractionMonitors() {
  if (!petPointerPollTimer) {
    petPointerPollTimer = setInterval(() => {
      reconcilePetWindowMouseEvents()
    }, petPointerPollIntervalMs)
    petPointerPollTimer.unref?.()
  }

  if (petPowerListenersRegistered) {
    return
  }

  powerMonitor.on('suspend', handlePetPowerSuspend)
  powerMonitor.on('resume', handlePetPowerStateChange)
  powerMonitor.on('unlock-screen', handlePetPowerStateChange)
  petPowerListenersRegistered = true
}

function stopPetInteractionMonitors() {
  if (petPointerPollTimer) {
    clearInterval(petPointerPollTimer)
    petPointerPollTimer = null
  }

  if (petPowerRecoveryTimer) {
    clearTimeout(petPowerRecoveryTimer)
    petPowerRecoveryTimer = null
  }

  if (!petPowerListenersRegistered) {
    return
  }

  powerMonitor.removeListener('suspend', handlePetPowerSuspend)
  powerMonitor.removeListener('resume', handlePetPowerStateChange)
  powerMonitor.removeListener('unlock-screen', handlePetPowerStateChange)
  petPowerListenersRegistered = false
}

function handlePetPowerSuspend() {
  petInputModeEnabled = false
  petDragActive = false
  petContextMenuOpen = false
  petMouseEventsIgnored = null
}

function handlePetPowerStateChange() {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petInputModeEnabled = false
  petDragActive = false
  petContextMenuOpen = false
  petMouseEventsIgnored = null
  petWindow.setAlwaysOnTop(true, 'screen-saver')
  petWindow.showInactive()
  applyPetWindowMouseEventsIgnored(false)
  reconcilePetWindowMouseEvents()
  schedulePetWindowPowerRecovery()
}

function schedulePetWindowPowerRecovery() {
  if (Date.now() - lastPetPowerRecoveryAt < petPowerRecoveryCooldownMs) {
    return
  }

  if (petPowerRecoveryTimer) {
    clearTimeout(petPowerRecoveryTimer)
  }

  petPowerRecoveryTimer = setTimeout(() => {
    petPowerRecoveryTimer = null
    void recreatePetWindowAfterPowerStateChange()
  }, petPowerRecoveryDelayMs)
  petPowerRecoveryTimer.unref?.()
}

async function recreatePetWindowAfterPowerStateChange() {
  if (petWindowReopeningAfterPowerStateChange || !lastPetWindowOpenInput) {
    return
  }

  const activeWindow = petWindow

  if (!activeWindow || activeWindow.isDestroyed()) {
    return
  }

  petWindowReopeningAfterPowerStateChange = true

  try {
    persistPetWindowBounds()

    await new Promise<void>((resolve) => {
      const fallbackTimer = setTimeout(resolve, 1000)
      fallbackTimer.unref?.()
      activeWindow.once('closed', () => {
        clearTimeout(fallbackTimer)
        resolve()
      })
      activeWindow.destroy()
    })

    await openPetWindow(lastPetWindowOpenInput)
  } catch (error) {
    console.error('Failed to recreate pet window after power state change:', error)
  } finally {
    lastPetPowerRecoveryAt = Date.now()
    petWindowReopeningAfterPowerStateChange = false
  }
}

function resetPetInteractionState() {
  petInteractiveRegions = []
  petInputModeEnabled = false
  petDragActive = false
  petContextMenuOpen = false
  petMouseEventsIgnored = null
}

function reconcilePetWindowMouseEvents() {
  if (!petWindow || petWindow.isDestroyed()) {
    petMouseEventsIgnored = null
    return
  }

  applyPetWindowMouseEventsIgnored(shouldIgnorePetWindowMouseEvents())
}

function shouldIgnorePetWindowMouseEvents() {
  if (petInputModeEnabled || petDragActive || petContextMenuOpen) {
    return false
  }

  if (!petWindow || petWindow.isDestroyed() || petInteractiveRegions.length === 0) {
    return true
  }

  const bounds = petWindow.getBounds()
  const cursor = screen.getCursorScreenPoint()
  const point = {
    x: cursor.x - bounds.x,
    y: cursor.y - bounds.y,
  }

  return !petInteractiveRegions.some((region) => isPointInPetInteractiveRegion(point, region))
}

function isPointInPetInteractiveRegion(
  point: { x: number; y: number },
  region: PetWindowInteractiveRegion,
) {
  const padding = Math.max(0, region.padding ?? 0)

  return point.x >= region.x - padding
    && point.x <= region.x + region.width + padding
    && point.y >= region.y - padding
    && point.y <= region.y + region.height + padding
}

function applyPetWindowMouseEventsIgnored(ignored: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    petMouseEventsIgnored = null
    return
  }

  if (petMouseEventsIgnored === ignored) {
    return
  }

  petMouseEventsIgnored = ignored
  petWindow.setIgnoreMouseEvents(ignored)
}
