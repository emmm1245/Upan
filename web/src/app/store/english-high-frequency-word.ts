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

const ROTATION_INTERVAL_MS = 5_000

type WordPoolSection = 'available' | 'graveyard'

type WordPool = {
  available: string[]
  graveyard: string[]
}

type WordPoolLocation = {
  count: number
  section: WordPoolSection
}

export const useEnglishHighFrequencyWordStore = defineStore('english-high-frequency-word', () => {
  const enabled = ref(readEnglishHighFrequencyWordSiderEnabled())
  const items = ref<EnglishHighFrequencyWord[]>([])
  const currentWordKey = ref('')
  const loading = ref(false)
  const errorMessage = ref('')

  const pools = new Map<number, WordPool>()
  const wordLocations = new Map<string, WordPoolLocation>()
  let intervalId: ReturnType<typeof setInterval> | null = null
  let requestId = 0

  const itemByWord = computed(() => new Map(items.value.map((item) => [item.word, item])))
  const candidateWords = computed(() => items.value.filter((item) => item.count > 0))

  const selectedWord = computed(() => {
    if (!currentWordKey.value) {
      return null
    }

    return itemByWord.value.get(currentWordKey.value) ?? null
  })
  const currentWord = computed(() => {
    if (!enabled.value) {
      return null
    }

    return selectedWord.value
  })

  watch(enabled, (value) => {
    writeEnglishHighFrequencyWordSiderEnabled(value)

    if (value) {
      syncPools()
      rotateCurrentWord()
      void refreshHighFrequencyWords()
      syncRotation()
      return
    }

    clearRotation()
    currentWordKey.value = ''
  })

  watch(items, () => {
    syncPools()

    if (!selectedWord.value) {
      rotateCurrentWord()
    }

    syncRotation()
  }, { deep: true })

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

  function getCurrentOrNextWord() {
    syncPools()

    if (selectedWord.value && selectedWord.value.count > 0) {
      return selectedWord.value
    }

    return rotateCurrentWord()
  }

  function pickNextWord() {
    syncPools()

    return rotateCurrentWord()
  }

  function syncRotation() {
    clearRotation()

    if (!enabled.value || candidateWords.value.length <= 1) {
      return
    }

    intervalId = setInterval(() => {
      rotateCurrentWord()
    }, ROTATION_INTERVAL_MS)
  }

  function clearRotation() {
    if (!intervalId) {
      return
    }

    clearInterval(intervalId)
    intervalId = null
  }

  function syncPools() {
    const nextItems = itemByWord.value

    for (const [word, location] of [...wordLocations]) {
      const nextItem = nextItems.get(word)

      if (!nextItem || nextItem.count <= 0 || nextItem.count !== location.count) {
        removeWordFromPool(word, location)
        wordLocations.delete(word)
      }
    }

    for (const item of nextItems.values()) {
      if (item.count <= 0 || wordLocations.has(item.word)) {
        continue
      }

      addWordToPool(item.word, item.count)
    }
  }

  function addWordToPool(word: string, count: number) {
    const pool = getPool(count)

    pool.available.push(word)
    wordLocations.set(word, {
      count,
      section: 'available',
    })
  }

  function removeWordFromPool(word: string, location: WordPoolLocation) {
    const pool = pools.get(location.count)

    if (!pool) {
      return
    }

    const sectionWords = pool[location.section]
    const wordIndex = sectionWords.indexOf(word)

    if (wordIndex >= 0) {
      sectionWords.splice(wordIndex, 1)
    }

    if (pool.available.length === 0 && pool.graveyard.length === 0) {
      pools.delete(location.count)
    }
  }

  function rotateCurrentWord() {
    const pool = pickWeightedPool()

    if (!pool) {
      currentWordKey.value = ''
      return null
    }

    const wordIndex = Math.floor(Math.random() * pool.available.length)
    const word = pool.available.splice(wordIndex, 1)[0]

    if (!word) {
      currentWordKey.value = ''
      return null
    }

    pool.graveyard.push(word)
    currentWordKey.value = word

    const location = wordLocations.get(word)

    if (location) {
      location.section = 'graveyard'
    }

    if (pool.available.length === 0) {
      pool.available = pool.graveyard
      pool.graveyard = []

      for (const poolWord of pool.available) {
        const poolLocation = wordLocations.get(poolWord)

        if (poolLocation) {
          poolLocation.section = 'available'
        }
      }
    }

    return itemByWord.value.get(word) ?? null
  }

  function pickWeightedPool() {
    const selectablePools = [...pools.entries()].filter(([count, pool]) => (
      count > 0 && pool.available.length > 0
    ))
    const totalWeight = selectablePools.reduce((total, [count]) => total + getPoolWeight(count), 0)

    if (totalWeight <= 0) {
      return null
    }

    let cursor = Math.random() * totalWeight

    for (const [count, pool] of selectablePools) {
      cursor -= getPoolWeight(count)

      if (cursor <= 0) {
        return pool
      }
    }

    return selectablePools.at(-1)?.[1] ?? null
  }

  function getPoolWeight(count: number) {
    return 1 + Math.log2(count)
  }

  function getPool(count: number) {
    const existingPool = pools.get(count)

    if (existingPool) {
      return existingPool
    }

    const pool: WordPool = {
      available: [],
      graveyard: [],
    }

    pools.set(count, pool)

    return pool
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
    getCurrentOrNextWord,
    pickNextWord,
  }
})
