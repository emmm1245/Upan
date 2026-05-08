// 这个文件用于管理英语高频生词边栏展示状态。
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import {
  fetchEnglishHighFrequencyWords,
  type EnglishHighFrequencyWord,
} from '../api/english'
import {
  readEnglishHighFrequencyWordSiderEnabled,
  writeEnglishHighFrequencyWordSiderEnabled,
} from '../utils/english-high-frequency-word'

const ROTATION_INTERVAL_MS = 10_000
const COUNT_THRESHOLDS = [4, 3, 2, 1] as const

export const useEnglishHighFrequencyWordStore = defineStore('english-high-frequency-word', () => {
  const enabled = ref(readEnglishHighFrequencyWordSiderEnabled())
  const items = ref<EnglishHighFrequencyWord[]>([])
  const currentIndex = ref(0)
  const loading = ref(false)
  const errorMessage = ref('')

  let intervalId: ReturnType<typeof setInterval> | null = null
  let requestId = 0

  const candidateWords = computed(() => {
    for (const threshold of COUNT_THRESHOLDS) {
      const matchedItems = items.value.filter((item) => item.count >= threshold)

      if (matchedItems.length > 0) {
        return matchedItems
      }
    }

    return []
  })

  const currentWord = computed(() => {
    if (!enabled.value || candidateWords.value.length === 0) {
      return null
    }

    return candidateWords.value[currentIndex.value % candidateWords.value.length] ?? null
  })

  watch(enabled, (value) => {
    writeEnglishHighFrequencyWordSiderEnabled(value)

    if (value) {
      void refreshHighFrequencyWords()
      syncRotation()
      return
    }

    clearRotation()
    currentIndex.value = 0
  })

  watch(candidateWords, () => {
    currentIndex.value = 0
    syncRotation()
  })

  function activate() {
    if (enabled.value) {
      void refreshHighFrequencyWords()
    }

    syncRotation()
  }

  function deactivate() {
    clearRotation()
  }

  function setEnabled(value: boolean) {
    enabled.value = value
  }

  async function refreshHighFrequencyWords() {
    const currentRequestId = requestId + 1
    requestId = currentRequestId
    loading.value = true
    errorMessage.value = ''

    try {
      const data = await fetchEnglishHighFrequencyWords()

      if (requestId !== currentRequestId) {
        return
      }

      items.value = data.items
    } catch (error) {
      if (requestId !== currentRequestId) {
        return
      }

      errorMessage.value = error instanceof Error ? error.message : '读取高频生词失败。'
      items.value = []
    } finally {
      if (requestId === currentRequestId) {
        loading.value = false
      }
    }
  }

  function syncRotation() {
    clearRotation()

    if (!enabled.value || candidateWords.value.length <= 1) {
      return
    }

    intervalId = setInterval(() => {
      currentIndex.value = (currentIndex.value + 1) % candidateWords.value.length
    }, ROTATION_INTERVAL_MS)
  }

  function clearRotation() {
    if (!intervalId) {
      return
    }

    clearInterval(intervalId)
    intervalId = null
  }

  return {
    enabled,
    items,
    loading,
    errorMessage,
    candidateWords,
    currentWord,
    activate,
    deactivate,
    setEnabled,
    refreshHighFrequencyWords,
  }
})
