// 这个文件用于创建和管理独立置顶的桌面宠物窗口。
import { BrowserWindow, Menu, powerMonitor, type Rectangle } from 'electron'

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
let petWindowShapeSignature = ''
let petIdleMonitorTimer: NodeJS.Timeout | null = null
let petPowerListenersRegistered = false
let lastPetWindowOpenInput: PetWindowOpenInput | null = null
let petRecoveryTimer: NodeJS.Timeout | null = null
let petWindowReopeningForRecovery = false
let lastPetRecoveryAt = 0
let petWasLongIdle = false
let lastLongIdleSeconds = 0

const petIdleMonitorIntervalMs = 1000
const petLongIdleThresholdSeconds = 10 * 60
const petActiveIdleThresholdSeconds = 2
const petRecoveryDelayMs = 800
const petRecoveryCooldownMs = 60_000
const emptyPetWindowShape: Rectangle[] = [{ x: 0, y: 0, width: 1, height: 1 }]

export async function openPetWindow(input: PetWindowOpenInput) {
  lastPetWindowOpenInput = input
  petUserDataDir = input.userDataDir

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive()
    petWindow.setAlwaysOnTop(true, 'screen-saver')
    startPetInteractionMonitors()
    applyPetWindowShape()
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
  applyPetWindowShape()
  startPetInteractionMonitors()

  activeWindow.once('ready-to-show', () => {
    activeWindow.showInactive()
    applyPetWindowShape()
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
  })
  activeWindow.on('resized', () => {
    persistPetWindowBounds()
    applyPetWindowShape()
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
  })
}

export function setPetWindowInputMode(enabled: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.setFocusable(enabled)
  petWindow.setSkipTaskbar(true)

  if (enabled) {
    petWindow.focus()
  }
}

export function setPetWindowInteractiveRegions(regions: PetWindowInteractiveRegion[]) {
  petInteractiveRegions = regions
  applyPetWindowShape()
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
  applyPetWindowShape()
  return nextBounds
}

function persistPetWindowBounds() {
  if (!petWindow || petWindow.isDestroyed() || !petUserDataDir) {
    return
  }

  writePetWindowState(petUserDataDir, petWindow.getBounds())
}

function startPetInteractionMonitors() {
  if (!petIdleMonitorTimer) {
    petIdleMonitorTimer = setInterval(() => {
      monitorPetWindowIdleRecovery()
    }, petIdleMonitorIntervalMs)
    petIdleMonitorTimer.unref?.()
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
  if (petIdleMonitorTimer) {
    clearInterval(petIdleMonitorTimer)
    petIdleMonitorTimer = null
  }

  if (petRecoveryTimer) {
    clearTimeout(petRecoveryTimer)
    petRecoveryTimer = null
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
  petWasLongIdle = true
}

function handlePetPowerStateChange() {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.setAlwaysOnTop(true, 'screen-saver')
  petWindow.showInactive()
  applyPetWindowShape()
  schedulePetWindowRecovery('power-state-change')
}

function monitorPetWindowIdleRecovery() {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  const idleSeconds = powerMonitor.getSystemIdleTime()

  if (idleSeconds >= petLongIdleThresholdSeconds) {
    petWasLongIdle = true
    lastLongIdleSeconds = idleSeconds
    return
  }

  if (!petWasLongIdle || idleSeconds > petActiveIdleThresholdSeconds) {
    return
  }

  petWasLongIdle = false
  schedulePetWindowRecovery('long-idle-active')
}

function schedulePetWindowRecovery(reason: string) {
  if (Date.now() - lastPetRecoveryAt < petRecoveryCooldownMs) {
    return
  }

  if (petRecoveryTimer) {
    clearTimeout(petRecoveryTimer)
  }

  petRecoveryTimer = setTimeout(() => {
    petRecoveryTimer = null
    void recreatePetWindowForRecovery(reason)
  }, petRecoveryDelayMs)
  petRecoveryTimer.unref?.()
}

async function recreatePetWindowForRecovery(reason: string) {
  if (petWindowReopeningForRecovery || !lastPetWindowOpenInput) {
    return
  }

  const activeWindow = petWindow

  if (!activeWindow || activeWindow.isDestroyed()) {
    return
  }

  petWindowReopeningForRecovery = true

  try {
    console.info('Recreating pet window for input recovery:', {
      reason,
      lastLongIdleSeconds,
      bounds: activeWindow.getBounds(),
      visible: activeWindow.isVisible(),
      focused: activeWindow.isFocused(),
      alwaysOnTop: activeWindow.isAlwaysOnTop(),
      shape: petWindowShapeSignature,
    })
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
    console.error('Failed to recreate pet window for input recovery:', error)
  } finally {
    lastPetRecoveryAt = Date.now()
    petWindowReopeningForRecovery = false
  }
}

function resetPetInteractionState() {
  petInteractiveRegions = []
  petWindowShapeSignature = ''
  petWasLongIdle = false
  lastLongIdleSeconds = 0
}

function applyPetWindowShape() {
  if (!petWindow || petWindow.isDestroyed()) {
    petWindowShapeSignature = ''
    return
  }

  const shape = getPetWindowShape()
  const signature = JSON.stringify(shape)

  if (petWindowShapeSignature === signature) {
    return
  }

  petWindowShapeSignature = signature
  petWindow.setShape(shape)
}

function getPetWindowShape(): Rectangle[] {
  const shape = petInteractiveRegions
    .map(toPetWindowShapeRect)
    .filter((rect): rect is Rectangle => Boolean(rect))

  return shape.length > 0 ? shape : emptyPetWindowShape
}

function toPetWindowShapeRect(region: PetWindowInteractiveRegion): Rectangle | null {
  const padding = Math.max(0, region.padding ?? 0)
  const x = Math.floor(region.x - padding)
  const y = Math.floor(region.y - padding)
  const width = Math.ceil(region.width + padding * 2)
  const height = Math.ceil(region.height + padding * 2)

  if (width <= 0 || height <= 0) {
    return null
  }

  return { x, y, width, height }
}
