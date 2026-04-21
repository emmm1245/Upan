// 这个文件用于管理英语生词默写工作流和本地草稿恢复。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import type { EnglishDictationSessionItem } from '../api/english'
import { readBooleanPreference, readStorageValue, removeStorageValue, writeBooleanPreference, writeStorageValue } from '../utils/storage'

type DictationStatus = 'form' | 'ready' | 'completed'
type DictationLastResult = 'idle' | 'correct' | 'incorrect'
type DictationOrderMode = 'sequential' | 'shuffle'

type DictationQueueItem = EnglishDictationSessionItem & {
  sourceId: string
}

type EnglishDictationDraft = {
  status: DictationStatus
  selectedDates: string[]
  hintEnabled: boolean
  orderMode: DictationOrderMode
  autoAdvanceEnabled: boolean
  queue: DictationQueueItem[]
  completedWords: string[]
  incorrectWords: string[]
  skippedWords: string[]
  inputValue: string
  showAnswer: boolean
  awaitingRetryCorrect: boolean
  lastResult: DictationLastResult
  currentIndex: number
}

const DRAFT_STORAGE_KEY = 'upan.english.dictation.session-draft'
const HINT_STORAGE_KEY = 'upan.english.dictation.hint-enabled'
const ORDER_MODE_STORAGE_KEY = 'upan.english.dictation.order-mode'
const AUTO_ADVANCE_STORAGE_KEY = 'upan.english.dictation.auto-advance-enabled'

export const useEnglishDictationStore = defineStore('english-dictation', () => {
  const status = ref<DictationStatus>('form')
  const selectedDates = ref<string[]>([])
  const hintEnabled = ref(readHintPreference())
  const orderMode = ref<DictationOrderMode>(readOrderModePreference())
  const autoAdvanceEnabled = ref(readAutoAdvancePreference())
  const queue = ref<DictationQueueItem[]>([])
  const completedWords = ref<string[]>([])
  const incorrectWords = ref<string[]>([])
  const skippedWords = ref<string[]>([])
  const inputValue = ref('')
  const showAnswer = ref(false)
  const awaitingRetryCorrect = ref(false)
  const lastResult = ref<DictationLastResult>('idle')
  const currentIndex = ref(0)

  const currentItem = computed(() => queue.value[0] ?? null)
  const totalCount = computed(() => completedWords.value.length + queue.value.length)

  function hydrateForm() {
    return {
      selectedDates: [...selectedDates.value],
      hintEnabled: hintEnabled.value,
      orderMode: orderMode.value,
      autoAdvanceEnabled: autoAdvanceEnabled.value,
    }
  }

  function updateForm(input: {
    selectedDates?: string[]
    hintEnabled?: boolean
    orderMode?: DictationOrderMode
    autoAdvanceEnabled?: boolean
  }) {
    if (input.selectedDates) {
      selectedDates.value = [...input.selectedDates]
    }

    if (typeof input.hintEnabled === 'boolean') {
      hintEnabled.value = input.hintEnabled
      persistHintPreference()
    }

    if (input.orderMode) {
      orderMode.value = input.orderMode
      persistOrderModePreference()
    }

    if (typeof input.autoAdvanceEnabled === 'boolean') {
      autoAdvanceEnabled.value = input.autoAdvanceEnabled
      persistAutoAdvancePreference()
    }

    persistDraft()
  }

  function startSession(input: {
    selectedDates: string[]
    hintEnabled: boolean
    orderMode: DictationOrderMode
    items: EnglishDictationSessionItem[]
    skippedWords: string[]
  }) {
    selectedDates.value = [...input.selectedDates]
    hintEnabled.value = input.hintEnabled
    orderMode.value = input.orderMode
    queue.value = input.items.map((item, index) => ({
      ...item,
      sourceId: `${item.word}-${index}`,
    }))
    completedWords.value = []
    incorrectWords.value = []
    skippedWords.value = [...input.skippedWords]
    inputValue.value = ''
    showAnswer.value = false
    awaitingRetryCorrect.value = false
    lastResult.value = 'idle'
    currentIndex.value = 0
    status.value = queue.value.length > 0 ? 'ready' : 'completed'
    persistHintPreference()
    persistOrderModePreference()
    persistAutoAdvancePreference()
    persistDraft()
  }

  function submitAnswer() {
    const item = currentItem.value

    if (!item) {
      return
    }

    const normalizedInput = normalizeWord(inputValue.value)
    const normalizedAnswer = normalizeWord(item.word)

    if (normalizedInput === normalizedAnswer) {
      finishCurrentItem()
      return
    }

    if (!incorrectWords.value.includes(item.word)) {
      incorrectWords.value = [...incorrectWords.value, item.word]
    }

    showAnswer.value = true
    awaitingRetryCorrect.value = true
    lastResult.value = 'incorrect'
    inputValue.value = ''
    persistDraft()
  }

  function finishCurrentItem() {
    const item = currentItem.value

    if (!item) {
      return
    }

    const shouldAppendTail = awaitingRetryCorrect.value
    const remainingQueue = queue.value.slice(1)

    if (shouldAppendTail) {
      remainingQueue.push({
        ...item,
        sourceId: `${item.sourceId}-retry-${completedWords.value.length}`,
      })
    }

    queue.value = remainingQueue
    completedWords.value = [...completedWords.value, item.word]
    currentIndex.value += 1
    inputValue.value = ''
    showAnswer.value = false
    awaitingRetryCorrect.value = false
    lastResult.value = 'correct'
    status.value = queue.value.length === 0 ? 'completed' : 'ready'
    persistDraft()
  }

  function clearWorkflow() {
    status.value = 'form'
    selectedDates.value = []
    queue.value = []
    completedWords.value = []
    incorrectWords.value = []
    skippedWords.value = []
    inputValue.value = ''
    showAnswer.value = false
    awaitingRetryCorrect.value = false
    lastResult.value = 'idle'
    currentIndex.value = 0
    clearDraft()
  }

  function settleSession() {
    if (status.value !== 'ready') {
      clearWorkflow()
      return
    }

    const skippedInQueue = queue.value
      .map((item) => item.word)
      .filter((word) => !incorrectWords.value.includes(word) && !skippedWords.value.includes(word))

    skippedWords.value = [...skippedWords.value, ...skippedInQueue]
    queue.value = []
    inputValue.value = ''
    showAnswer.value = false
    awaitingRetryCorrect.value = false
    lastResult.value = 'idle'
    status.value = 'completed'
    persistDraft()
  }

  function setInputValue(value: string) {
    inputValue.value = value
    persistDraft()
  }

  function persistDraft() {
    if (typeof window === 'undefined') {
      return
    }

    const draft: EnglishDictationDraft = {
      status: status.value,
      selectedDates: [...selectedDates.value],
      hintEnabled: hintEnabled.value,
      orderMode: orderMode.value,
      autoAdvanceEnabled: autoAdvanceEnabled.value,
      queue: queue.value.map((item) => ({ ...item })),
      completedWords: [...completedWords.value],
      incorrectWords: [...incorrectWords.value],
      skippedWords: [...skippedWords.value],
      inputValue: inputValue.value,
      showAnswer: showAnswer.value,
      awaitingRetryCorrect: awaitingRetryCorrect.value,
      lastResult: lastResult.value,
      currentIndex: currentIndex.value,
    }

    writeStorageValue(DRAFT_STORAGE_KEY, JSON.stringify(draft))
  }

  function restoreDraft() {
    if (typeof window === 'undefined') {
      return
    }

    const rawValue = readStorageValue(DRAFT_STORAGE_KEY)

    if (!rawValue) {
      return
    }

    try {
      const draft = JSON.parse(rawValue) as unknown

      if (!isValidDraft(draft)) {
        clearDraft()
        return
      }

      status.value = draft.status
      selectedDates.value = [...draft.selectedDates]
      hintEnabled.value = draft.hintEnabled
      orderMode.value = draft.orderMode
      autoAdvanceEnabled.value = typeof draft.autoAdvanceEnabled === 'boolean' ? draft.autoAdvanceEnabled : true
      queue.value = draft.queue.map((item) => ({ ...item }))
      completedWords.value = [...draft.completedWords]
      incorrectWords.value = [...draft.incorrectWords]
      skippedWords.value = [...draft.skippedWords]
      inputValue.value = draft.inputValue
      showAnswer.value = draft.showAnswer
      awaitingRetryCorrect.value = draft.awaitingRetryCorrect
      lastResult.value = draft.lastResult
      currentIndex.value = draft.currentIndex
    } catch {
      clearDraft()
    }
  }

  function clearDraft() {
    if (typeof window === 'undefined') {
      return
    }

    removeStorageValue(DRAFT_STORAGE_KEY)
  }

  function persistHintPreference() {
    if (typeof window === 'undefined') {
      return
    }

    writeBooleanPreference(HINT_STORAGE_KEY, hintEnabled.value)
  }

  function persistOrderModePreference() {
    if (typeof window === 'undefined') {
      return
    }

    writeStorageValue(ORDER_MODE_STORAGE_KEY, orderMode.value)
  }

  function persistAutoAdvancePreference() {
    if (typeof window === 'undefined') {
      return
    }

    writeBooleanPreference(AUTO_ADVANCE_STORAGE_KEY, autoAdvanceEnabled.value)
  }

  restoreDraft()

  return {
    status,
    selectedDates,
    hintEnabled,
    orderMode,
    autoAdvanceEnabled,
    queue,
    completedWords,
    incorrectWords,
    skippedWords,
    inputValue,
    showAnswer,
    awaitingRetryCorrect,
    lastResult,
    currentIndex,
    currentItem,
    totalCount,
    hydrateForm,
    updateForm,
    startSession,
    submitAnswer,
    clearWorkflow,
    settleSession,
    setInputValue,
  }
})

function normalizeWord(value: string) {
  return value.trim().toLowerCase()
}

function readHintPreference() {
  if (typeof window === 'undefined') {
    return false
  }

  return readBooleanPreference(HINT_STORAGE_KEY, false)
}

function readOrderModePreference(): DictationOrderMode {
  if (typeof window === 'undefined') {
    return 'sequential'
  }

  const value = readStorageValue(ORDER_MODE_STORAGE_KEY)

  return value === 'shuffle' ? 'shuffle' : 'sequential'
}

function readAutoAdvancePreference() {
  if (typeof window === 'undefined') {
    return true
  }

  return readBooleanPreference(AUTO_ADVANCE_STORAGE_KEY, true)
}

function isValidDraft(value: unknown): value is EnglishDictationDraft {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const draft = value as Partial<EnglishDictationDraft>

  return (
    isValidStatus(draft.status) &&
    isStringArray(draft.selectedDates) &&
    typeof draft.hintEnabled === 'boolean' &&
    isValidOrderMode(draft.orderMode) &&
    (typeof draft.autoAdvanceEnabled === 'boolean' || typeof draft.autoAdvanceEnabled === 'undefined') &&
    Array.isArray(draft.queue) &&
    draft.queue.every(isValidQueueItem) &&
    isStringArray(draft.completedWords) &&
    isStringArray(draft.incorrectWords) &&
    isStringArray(draft.skippedWords) &&
    typeof draft.inputValue === 'string' &&
    typeof draft.showAnswer === 'boolean' &&
    typeof draft.awaitingRetryCorrect === 'boolean' &&
    typeof draft.currentIndex === 'number' &&
    isValidLastResult(draft.lastResult) &&
    Number.isInteger(draft.currentIndex) &&
    draft.currentIndex >= 0
  )
}

function isValidStatus(value: unknown): value is DictationStatus {
  return value === 'form' || value === 'ready' || value === 'completed'
}

function isValidLastResult(value: unknown): value is DictationLastResult {
  return value === 'idle' || value === 'correct' || value === 'incorrect'
}

function isValidOrderMode(value: unknown): value is DictationOrderMode {
  return value === 'sequential' || value === 'shuffle'
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isValidQueueItem(value: unknown): value is DictationQueueItem {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const item = value as Partial<DictationQueueItem>

  return (
    typeof item.word === 'string' &&
    typeof item.translate === 'string' &&
    typeof item.sourceId === 'string'
  )
}
