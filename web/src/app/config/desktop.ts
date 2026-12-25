// 这个文件用于获取 Electron 桌面环境桥接对象。
import type { PetAnimationId } from '../../modules/pet/core/animation'
type DesktopBridge = {
  isDesktop: boolean
  isDevelopment: boolean
  aiDevTools: (action: 'read' | 'clear' | boolean) => Promise<{
    enabled: boolean
    bytes: number
    used: boolean
    pending: boolean
  }>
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
  openPetWindow?: () => Promise<{
    ok: boolean
    message?: string
  }>
  closePetWindow?: () => Promise<{
    ok: boolean
  }>
  showPetContextMenu?: (payload: { uagentEnabled: boolean }) => Promise<{
    ok: boolean
  }>
  getPetWindowBounds?: () => Promise<{
    ok: boolean
    bounds: { x: number, y: number, width: number, height: number } | null
  }>
  movePetWindowFast?: (payload: { x: number, y: number }) => void
  finishPetWindowDrag?: () => void
  resizePetWindow?: (payload: { width: number, height: number }) => Promise<{
    ok: boolean
    message?: string
    bounds?: { x: number, y: number, width: number, height: number } | null
  }>
  setPetInteractiveRegions?: (payload: {
    regions: Array<{ x: number, y: number, width: number, height: number, padding?: number, role?: 'pet' | 'bubble' | 'dialog' }>
  }) => Promise<{
    ok: boolean
  }>
  setPetInputMode?: (payload: { enabled: boolean }) => Promise<{
    ok: boolean
  }>
  openPetAssetsDirectory?: () => Promise<{
    ok: boolean
    message?: string
  }>
  sendPetSnapshot?: (payload: { animation: PetAnimationId, bubbleText: string }) => Promise<{
    ok: boolean
  }>
  onPetSnapshot?: (listener: (payload: { animation: PetAnimationId, bubbleText: string }) => void) => () => void
  onPetUAgentCommand?: (listener: (payload: { mode: 'latest' | 'new' }) => void) => () => void
  onPetHitPointerEvent?: (listener: (payload: {
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'contextmenu'
    button: number
    pointerId: number
    clientX: number
    clientY: number
    screenX: number
    screenY: number
  }) => void) => () => void
  setTitleBarTheme: (payload: { isDarkMode: boolean }) => Promise<{
    ok: boolean
  }>
  writeImageToClipboard?: (payload: { png: Uint8Array }) => Promise<{
    ok: boolean
    message?: string
  }>
}

export function getDesktopBridge(): DesktopBridge {
  if (typeof window === 'undefined' || !window.upanDesktop?.isDesktop) {
    throw new Error('Desktop bridge is only available in Electron environment')
  }

  return window.upanDesktop
}
