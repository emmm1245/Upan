// 这个文件用于声明前端运行时注入到 window 上的全局配置类型。
/// <reference types="vite/client" />

import type { PetAnimationId } from './modules/pet/core/animation'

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
      movePetWindow?: (payload: { x: number, y: number }) => Promise<{
        ok: boolean
        message?: string
        bounds?: { x: number, y: number, width: number, height: number } | null
      }>
      movePetWindowFast?: (payload: { x: number, y: number }) => void
      finishPetWindowDrag?: () => void
      resizePetWindow?: (payload: { width: number, height: number }) => Promise<{
        ok: boolean
        message?: string
        bounds?: { x: number, y: number, width: number, height: number } | null
      }>
      setPetMouseEventsIgnored?: (payload: { ignored: boolean }) => Promise<{
        ok: boolean
      }>
      setPetInputMode?: (payload: { enabled: boolean }) => Promise<{
        ok: boolean
      }>
      getPetCursorSnapshot?: () => Promise<{
        ok: boolean
        snapshot: {
          cursor: { x: number, y: number }
          bounds: { x: number, y: number, width: number, height: number }
        } | null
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
