// 这个文件用于创建和管理独立置顶的智能伙伴窗口。
import { BrowserWindow, Menu, powerMonitor, type Rectangle } from 'electron'

import { readPetWindowState, writePetWindowState } from './pet-window-state'

export type PetWindowSnapshot = {
  animation: string
  bubbleText: string
  bubbleTtlMs?: number
}

export type PetWindowInteractiveRegion = {
  x: number
  y: number
  width: number
  height: number
  padding?: number
  role?: 'pet' | 'bubble' | 'dialog'
}

type PetWindowOpenInput = {
  rendererUrl: string
  preloadPath: string
  hitPreloadPath: string
  iconPath: string
  userDataDir: string
}

export type PetHitPointerEventPayload = {
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'contextmenu'
  button: number
  pointerId: number
  clientX: number
  clientY: number
  screenX: number
  screenY: number
}

let petWindow: BrowserWindow | null = null
let petHitWindow: BrowserWindow | null = null
let petUserDataDir = ''
let petInteractiveRegions: PetWindowInteractiveRegion[] = []
let petInputModeEnabled = false
let petHitWindowShapeSignature = ''
let petVisualWindowShapeSignature = ''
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
const petAlwaysOnTopLevel = process.platform === 'win32' ? 'pop-up-menu' : 'screen-saver'
const petHitWindowHtml = encodeURIComponent(`<!doctype html>
<html>
<head>
<meta charset="UTF-8">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body, #hit-area { width: 100%; height: 100%; overflow: hidden; background: transparent; }
#hit-area { cursor: grab; }
#hit-area.dragging { cursor: grabbing; }
</style>
</head>
<body>
<div id="hit-area"></div>
<script>
const area = document.getElementById('hit-area')
let dragging = false
function send(type, event) {
  window.upanPetHit?.sendPointerEvent({
    type,
    button: event.button ?? 0,
    pointerId: event.pointerId ?? 1,
    clientX: event.clientX,
    clientY: event.clientY,
    screenX: event.screenX,
    screenY: event.screenY,
  })
}
area.addEventListener('pointerdown', (event) => {
  if (event.button === 0) {
    dragging = true
    area.classList.add('dragging')
    area.setPointerCapture?.(event.pointerId)
  }
  send('pointerdown', event)
})
document.addEventListener('pointermove', (event) => {
  if (!dragging) return
  send('pointermove', event)
})
document.addEventListener('pointerup', (event) => {
  send('pointerup', event)
  if (event.button === 0) {
    dragging = false
    area.classList.remove('dragging')
  }
})
document.addEventListener('pointercancel', (event) => {
  send('pointercancel', event)
  dragging = false
  area.classList.remove('dragging')
})
window.addEventListener('blur', () => {
  if (!dragging) return
  dragging = false
  area.classList.remove('dragging')
  window.upanPetHit?.sendPointerEvent({
    type: 'pointercancel',
    button: 0,
    pointerId: 1,
    clientX: 0,
    clientY: 0,
    screenX: 0,
    screenY: 0,
  })
})
document.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  send('contextmenu', event)
})
</script>
</body>
</html>`)

export async function openPetWindow(input: PetWindowOpenInput) {
  lastPetWindowOpenInput = input
  petUserDataDir = input.userDataDir

  if (petWindow && !petWindow.isDestroyed()) {
    reassertPetWindowTopmost({ showInactive: true })
    startPetInteractionMonitors()
    applyPetInputRouting()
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

  applyPetTopmost(activeWindow)
  activeWindow.setIgnoreMouseEvents(true)
  startPetInteractionMonitors()
  createPetHitWindow(input)
  applyPetInputRouting()

  activeWindow.once('ready-to-show', () => {
    reassertPetWindowTopmost({ showInactive: true })
    applyPetInputRouting()
  })

  activeWindow.on('closed', () => {
    if (petWindow !== activeWindow) {
      return
    }

    petWindow = null
    closePetHitWindow()
    stopPetInteractionMonitors()
    resetPetInteractionState()
  })

  activeWindow.on('moved', () => {
    persistPetWindowBounds()
  })
  activeWindow.on('resized', () => {
    persistPetWindowBounds()
    applyPetInputRouting()
  })
  activeWindow.on('always-on-top-changed', (_event, isAlwaysOnTop) => {
    if (!isAlwaysOnTop) {
      reassertPetWindowTopmost({ showInactive: true })
    }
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

function createPetHitWindow(input: PetWindowOpenInput) {
  if (petHitWindow && !petHitWindow.isDestroyed()) {
    return petHitWindow
  }

  const bounds = getPetWindowBounds()

  if (!bounds) {
    return null
  }

  petHitWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 1,
    minHeight: 1,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: process.platform !== 'linux',
    hasShadow: false,
    show: false,
    icon: input.iconPath,
    webPreferences: {
      preload: input.hitPreloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  const activeHitWindow = petHitWindow

  applyPetTopmost(activeHitWindow)
  activeHitWindow.loadURL(`data:text/html;charset=utf-8,${petHitWindowHtml}`)
  activeHitWindow.once('ready-to-show', () => {
    activeHitWindow.showInactive()
    applyPetInputRouting()
  })
  activeHitWindow.on('closed', () => {
    if (petHitWindow !== activeHitWindow) {
      return
    }

    petHitWindow = null
    petHitWindowShapeSignature = ''
  })
  activeHitWindow.on('always-on-top-changed', (_event, isAlwaysOnTop) => {
    if (!isAlwaysOnTop) {
      reassertPetWindowTopmost({ showInactive: true })
    }
  })

  return activeHitWindow
}

function closePetHitWindow() {
  const activeHitWindow = petHitWindow
  petHitWindow = null
  petHitWindowShapeSignature = ''

  if (!activeHitWindow || activeHitWindow.isDestroyed()) {
    return
  }

  activeHitWindow.close()
}

export function closePetWindow() {
  if (!petWindow || petWindow.isDestroyed()) {
    petWindow = null
    closePetHitWindow()
    stopPetInteractionMonitors()
    resetPetInteractionState()
    return
  }

  const activeWindow = petWindow

  petWindow = null
  closePetHitWindow()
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
      label: '关闭智能伙伴',
      click: () => {
        closePetWindow()
      },
    },
  ])

  menu.popup({
    window: petHitWindow && !petHitWindow.isDestroyed() ? petHitWindow : activeWindow,
  })
}

export function setPetWindowInputMode(enabled: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petInputModeEnabled = enabled
  petWindow.setFocusable(enabled)
  petWindow.setSkipTaskbar(true)
  applyPetInputRouting()

  if (enabled) {
    petWindow.focus()
  }
}

export function setPetWindowInteractiveRegions(regions: PetWindowInteractiveRegion[]) {
  petInteractiveRegions = regions
  applyPetInputRouting()
}

export function forwardPetHitPointerEvent(payload: PetHitPointerEventPayload) {
  if (!petWindow || petWindow.isDestroyed()) {
    return
  }

  petWindow.webContents.send('upan:pet-hit-pointer-event', payload)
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
  applyPetInputRouting()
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
  applyPetInputRouting()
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
      reassertPetWindowTopmost({ showInactive: true })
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

  reassertPetWindowTopmost({ showInactive: true })
  applyPetInputRouting()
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
      hitShape: petHitWindowShapeSignature,
      visualShape: petVisualWindowShapeSignature,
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
  petInputModeEnabled = false
  petHitWindowShapeSignature = ''
  petVisualWindowShapeSignature = ''
  petWasLongIdle = false
  lastLongIdleSeconds = 0
}

function applyPetInputRouting() {
  reassertPetWindowTopmost()
  applyPetHitWindowShape()
  applyPetVisualWindowInputMode()
}

function reassertPetWindowTopmost(options: { showInactive?: boolean } = {}) {
  if (petWindow && !petWindow.isDestroyed()) {
    applyPetTopmost(petWindow)
    showPetWindowInactiveIfNeeded(petWindow, options)
  }

  if (petHitWindow && !petHitWindow.isDestroyed()) {
    applyPetTopmost(petHitWindow)
    showPetWindowInactiveIfNeeded(petHitWindow, options)
  }
}

function showPetWindowInactiveIfNeeded(window: BrowserWindow, options: { showInactive?: boolean }) {
  if (!options.showInactive || window.isVisible()) {
    return
  }

  if (window.isMinimized()) {
    window.restore()
  }

  window.showInactive()
}

function applyPetTopmost(window: BrowserWindow) {
  window.setAlwaysOnTop(true, petAlwaysOnTopLevel)
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  window.setSkipTaskbar(true)
}

function getPetInteractiveShape(options: { role?: PetWindowInteractiveRegion['role'] } = {}): Rectangle[] {
  const shape = petInteractiveRegions
    .filter((region) => !options.role || region.role === options.role)
    .map(toPetWindowShapeRect)
    .filter((rect): rect is Rectangle => Boolean(rect))

  return shape.length > 0 ? shape : emptyPetWindowShape
}

function applyPetHitWindowShape() {
  const activeHitWindow = petHitWindow

  if (!activeHitWindow || activeHitWindow.isDestroyed()) {
    petHitWindowShapeSignature = ''
    return
  }

  const bounds = getPetWindowBounds()

  if (!bounds) {
    return
  }

  activeHitWindow.setBounds(bounds, false)
  activeHitWindow.setIgnoreMouseEvents(petInputModeEnabled)

  if (petInputModeEnabled) {
    petHitWindowShapeSignature = ''
    return
  }

  const shape = getPetInteractiveShape()
  const signature = JSON.stringify(shape)

  if (petHitWindowShapeSignature !== signature) {
    petHitWindowShapeSignature = signature
    activeHitWindow.setShape(shape)
  }

  showPetWindowInactiveIfNeeded(activeHitWindow, { showInactive: true })
}

function applyPetVisualWindowInputMode() {
  if (!petWindow || petWindow.isDestroyed()) {
    petVisualWindowShapeSignature = ''
    return
  }

  petWindow.setIgnoreMouseEvents(!petInputModeEnabled)

  if (!petInputModeEnabled) {
    if (petVisualWindowShapeSignature !== 'default') {
      petVisualWindowShapeSignature = 'default'
      petWindow.setShape([])
    }
    return
  }

  const shape = getPetInteractiveShape()
  const signature = JSON.stringify(shape)

  if (petVisualWindowShapeSignature === signature) {
    return
  }

  petVisualWindowShapeSignature = signature
  petWindow.setShape(shape)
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
