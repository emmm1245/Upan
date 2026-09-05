// 这个文件用于管理 PDF 阅读页的全局偏好、边缘停靠状态与来源页面跳转信息。
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { RouteLocationNormalized } from 'vue-router'

import {
  readBooleanPreference,
  readStorageValue,
  removeStorageValue,
  writeBooleanPreference,
  writeStorageValue,
} from '../utils/storage'

const READER_DOCK_ENABLED_STORAGE_KEY = 'upan.bookshelf.reader-dock-enabled'
const READER_DOCK_SESSION_STORAGE_KEY = 'upan.bookshelf.reader-dock-session'
const READER_FAST_SWITCH_ENABLED_STORAGE_KEY = 'upan.bookshelf.reader-fast-switch-enabled'
const READER_TEXT_ANNOTATIONS_ENABLED_STORAGE_KEY = 'upan.bookshelf.reader-text-annotations-enabled'

type BookshelfReaderDockSession = {
  bookId: string
  bookName: string
  readerFullPath: string
  sourceFullPath: string
  docked: boolean
}

function isReaderRoute(path: string) {
  return path.startsWith('/bookshelf/books/')
}

export const useBookshelfReaderDockStore = defineStore('bookshelfReaderDock', () => {
  const enabled = ref(readBooleanPreference(READER_DOCK_ENABLED_STORAGE_KEY, true))
  const fastSwitchEnabled = ref(readBooleanPreference(READER_FAST_SWITCH_ENABLED_STORAGE_KEY, false))
  const textAnnotationsEnabled = ref(readBooleanPreference(READER_TEXT_ANNOTATIONS_ENABLED_STORAGE_KEY, true))
  const session = ref<BookshelfReaderDockSession | null>(restoreSession())

  const docked = computed(() => session.value?.docked ?? false)
  const bookId = computed(() => session.value?.bookId ?? '')
  const sourceFullPath = computed(() => session.value?.sourceFullPath ?? '')
  const hasActiveSession = computed(() => Boolean(session.value?.bookId))

  function setEnabled(value: boolean) {
    enabled.value = value
    writeBooleanPreference(READER_DOCK_ENABLED_STORAGE_KEY, value)

    if (!value) {
      updateSession({ docked: false })
    }
  }

  function setFastSwitchEnabled(value: boolean) {
    fastSwitchEnabled.value = value
    writeBooleanPreference(READER_FAST_SWITCH_ENABLED_STORAGE_KEY, value)
  }

  function setTextAnnotationsEnabled(value: boolean) {
    textAnnotationsEnabled.value = value
    writeBooleanPreference(READER_TEXT_ANNOTATIONS_ENABLED_STORAGE_KEY, value)
  }

  function syncBookSession(payload: {
    bookId: string
    bookName: string
    readerFullPath: string
  }) {
    session.value = {
      bookId: payload.bookId,
      bookName: payload.bookName,
      readerFullPath: payload.readerFullPath,
      sourceFullPath: session.value?.sourceFullPath ?? '',
      docked: false,
    }
    persistSession()
  }

  function captureRouteTransition(to: RouteLocationNormalized, from: RouteLocationNormalized) {
    const leavingReader = isReaderRoute(from.path) && !isReaderRoute(to.path)
    const enteringReader = isReaderRoute(to.path) && !isReaderRoute(from.path)

    if (leavingReader) {
      dockCurrentSession()
      return
    }

    if (!enteringReader) {
      return
    }

    updateSession({
      sourceFullPath: from.fullPath,
      docked: false,
    })
  }

  function dockCurrentSession() {
    if (!enabled.value || !hasActiveSession.value) {
      updateSession({ docked: false })
      return false
    }

    updateSession({ docked: true })
    return true
  }

  function resumeReader() {
    updateSession({ docked: false })
  }

  function clearSession() {
    session.value = null
    removeStorageValue(READER_DOCK_SESSION_STORAGE_KEY)
  }

  function updateSession(patch: Partial<BookshelfReaderDockSession>) {
    if (!session.value) {
      return
    }

    session.value = {
      ...session.value,
      ...patch,
    }
    persistSession()
  }

  function persistSession() {
    if (!session.value?.bookId) {
      removeStorageValue(READER_DOCK_SESSION_STORAGE_KEY)
      return
    }

    writeStorageValue(READER_DOCK_SESSION_STORAGE_KEY, JSON.stringify(session.value))
  }

  return {
    enabled,
    fastSwitchEnabled,
    textAnnotationsEnabled,
    session,
    docked,
    bookId,
    sourceFullPath,
    hasActiveSession,
    setEnabled,
    setFastSwitchEnabled,
    setTextAnnotationsEnabled,
    syncBookSession,
    captureRouteTransition,
    dockCurrentSession,
    resumeReader,
    clearSession,
  }
})

function restoreSession() {
  const rawValue = readStorageValue(READER_DOCK_SESSION_STORAGE_KEY)

  if (!rawValue) {
    return null
  }

  try {
    const session = JSON.parse(rawValue) as unknown
    if (isValidSession(session)) {
      return session
    }

    removeStorageValue(READER_DOCK_SESSION_STORAGE_KEY)
    return null
  } catch {
    removeStorageValue(READER_DOCK_SESSION_STORAGE_KEY)
    return null
  }
}

function isValidSession(value: unknown): value is BookshelfReaderDockSession {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const session = value as Partial<BookshelfReaderDockSession>

  if (
    typeof session.bookId !== 'string'
    || session.bookId.trim().length === 0
    || typeof session.bookName !== 'string'
    || typeof session.sourceFullPath !== 'string'
    || typeof session.docked !== 'boolean'
  ) {
    return false
  }

  if (typeof session.readerFullPath !== 'string') {
    session.readerFullPath = `/bookshelf/books/${session.bookId}?tab=overview`
  }

  return true
}
