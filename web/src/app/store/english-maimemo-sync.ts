// 这个文件用于管理墨墨生词同步开关、每日执行状态和录入流程。
import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  checkEnglishWordAiDictionary,
  createEnglishWord,
  fetchEnglishMaimemoStatus,
  fetchEnglishMaimemoTodayWords,
  fetchEnglishWords,
} from '../api/english'
import { readEnglishAutoCheckAiDictionaryEnabled } from '../utils/english-ai-dictionary'
import { getErrorMessage } from '../utils/error'
import { readStorageValue, writeStorageValue } from '../utils/storage'
import { useEnglishHighFrequencyWordStore } from './english-high-frequency-word'

const AUTO_SYNC_STORAGE_KEY = 'upan.english.maimemo-auto-sync-enabled'
const LAST_SYNC_DAY_STORAGE_KEY = 'upan.english.maimemo-last-sync-day'

export type EnglishMaimemoSyncResult = {
  fetchedCount: number
  addedCount: number
  skippedCount: number
  failedCount: number
  aiFailedCount: number
}

export const useEnglishMaimemoSyncStore = defineStore('english-maimemo-sync', () => {
  const enabled = ref(readStorageValue(AUTO_SYNC_STORAGE_KEY) === 'true')
  const tokenConfigured = ref(false)
  const syncing = ref(false)
  const syncRevision = ref(0)
  let activeSync: Promise<EnglishMaimemoSyncResult> | null = null

  async function refreshStatus() {
    const status = await fetchEnglishMaimemoStatus()

    tokenConfigured.value = status.tokenConfigured

    if (!status.tokenConfigured && enabled.value) {
      setEnabled(false)
    }

    return status.tokenConfigured
  }

  function setEnabled(value: boolean) {
    if (value && !tokenConfigured.value) {
      return false
    }

    enabled.value = value
    writeStorageValue(AUTO_SYNC_STORAGE_KEY, value ? 'true' : 'false')
    return true
  }

  async function syncNow() {
    if (activeSync) {
      return activeSync
    }

    activeSync = performSync()

    try {
      return await activeSync
    } finally {
      activeSync = null
    }
  }

  async function checkAndRunAutoSync() {
    if (!enabled.value || !isAutoSyncDue()) {
      return null
    }

    const configured = await refreshStatus()

    if (!configured) {
      return null
    }

    return syncNow()
  }

  async function performSync(): Promise<EnglishMaimemoSyncResult> {
    syncing.value = true

    try {
      const { words } = await fetchEnglishMaimemoTodayWords()
      const today = new Date().toISOString().slice(0, 10)
      const currentWords = await fetchEnglishWords({ date: today, page: 1, pageSize: 100 })
      const recordedWords = new Set(currentWords.items.map((item) => item.word.toLowerCase()))
      const addedWords: string[] = []
      let skippedCount = 0
      let failedCount = 0

      for (const word of words) {
        if (recordedWords.has(word)) {
          skippedCount += 1
          continue
        }

        try {
          await createEnglishWord({ word })
          recordedWords.add(word)
          addedWords.push(word)
        } catch (error) {
          const errorMessage = getErrorMessage(error, '添加生词失败。')

          if (errorMessage.includes('今天已经录入过')) {
            skippedCount += 1
          } else {
            failedCount += 1
          }
        }
      }

      if (addedWords.length > 0) {
        syncRevision.value += 1
        const highFrequencyWordStore = useEnglishHighFrequencyWordStore()

        if (highFrequencyWordStore.enabled) {
          void highFrequencyWordStore.refreshHighFrequencyWords()
        }
      }

      const aiFailedCount = readEnglishAutoCheckAiDictionaryEnabled()
        ? await checkAiDictionary(addedWords)
        : 0

      if (failedCount === 0 && new Date().getHours() >= 10) {
        writeStorageValue(LAST_SYNC_DAY_STORAGE_KEY, getLocalDayKey(new Date()))
      }

      return {
        fetchedCount: words.length,
        addedCount: addedWords.length,
        skippedCount,
        failedCount,
        aiFailedCount,
      }
    } finally {
      syncing.value = false
    }
  }

  async function checkAiDictionary(words: string[]) {
    let failedCount = 0

    for (const word of words) {
      try {
        const result = await checkEnglishWordAiDictionary({ word })

        if (result.status === 'invalid' || result.status === 'error') {
          failedCount += 1
        }
      } catch {
        failedCount += 1
      }
    }

    return failedCount
  }

  function isAutoSyncDue() {
    const now = new Date()

    return now.getHours() >= 10
      && readStorageValue(LAST_SYNC_DAY_STORAGE_KEY) !== getLocalDayKey(now)
  }

  return {
    enabled,
    tokenConfigured,
    syncing,
    syncRevision,
    refreshStatus,
    setEnabled,
    syncNow,
    checkAndRunAutoSync,
  }
})

function getLocalDayKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}
