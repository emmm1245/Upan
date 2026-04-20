// 这个文件用于管理数学知识点敏感度测试工作区、流式请求和本地草稿恢复。
import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  generateMathPointSensitivityStream,
  type MathPointSensitivityCardRecord,
  type MathPointSensitivityPreset,
  type MathPointSensitivitySummary,
} from '../api/math'
import { getErrorMessage } from '../utils/error'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

type MathPointSensitivityViewMode = 'form' | 'workspace'
type MathPointSensitivityStatus = 'idle' | 'generating' | 'ready' | 'error'

type GenerationSessionInput = {
  preset: MathPointSensitivityPreset
}

type MathPointSensitivityDraft = {
  viewMode: MathPointSensitivityViewMode
  status: MathPointSensitivityStatus
  preset: MathPointSensitivityPreset
  cards: MathPointSensitivityCardRecord[]
  currentIndex: number
  totalPlanned: number
  generatedCount: number
  skippedCount: number
  errorMessage: string
  showAnswer: boolean
}

const DRAFT_STORAGE_KEY = 'upan.math.point-sensitivity.workspace-draft'

export const useMathPointSensitivityStore = defineStore('math-point-sensitivity', () => {
  const viewMode = ref<MathPointSensitivityViewMode>('form')
  const status = ref<MathPointSensitivityStatus>('idle')
  const preset = ref<MathPointSensitivityPreset>('yesterday')
  const cards = ref<MathPointSensitivityCardRecord[]>([])
  const currentIndex = ref(0)
  const totalPlanned = ref(0)
  const generatedCount = ref(0)
  const skippedCount = ref(0)
  const errorMessage = ref('')
  const showAnswer = ref(false)

  let currentController: AbortController | null = null
  let currentRunPromise: Promise<void> | null = null
  let shouldRestartGeneration = false

  function hydrateForm() {
    return {
      preset: preset.value,
    }
  }

  function startGenerationSession(input: GenerationSessionInput) {
    preset.value = input.preset
    cards.value = []
    currentIndex.value = 0
    totalPlanned.value = 0
    generatedCount.value = 0
    skippedCount.value = 0
    viewMode.value = 'workspace'
    status.value = 'generating'
    errorMessage.value = ''
    showAnswer.value = false
    shouldRestartGeneration = false
    persistDraft()
  }

  async function ensureGenerationRunning() {
    if (status.value !== 'generating') {
      return
    }

    if (currentRunPromise) {
      return currentRunPromise
    }

    return runGeneration({ resetContent: shouldRestartGeneration })
  }

  async function runGeneration(options: { resetContent?: boolean } = {}) {
    if (currentRunPromise) {
      return currentRunPromise
    }

    if (status.value !== 'generating') {
      return
    }

    if (options.resetContent ?? false) {
      resetDraftContent()
      persistDraft()
    }

    currentController?.abort()
    const controller = new AbortController()
    currentController = controller
    shouldRestartGeneration = false

    currentRunPromise = (async () => {
      try {
        const result = await generateMathPointSensitivityStream({
          preset: preset.value,
        }, {
          signal: controller.signal,
          onStarted: ({ totalPlanned: nextTotalPlanned }) => {
            totalPlanned.value = nextTotalPlanned
            persistDraft()
          },
          onCard: (card) => {
            cards.value = [...cards.value, card]
            generatedCount.value = cards.value.length

            if (cards.value.length === 1) {
              currentIndex.value = 0
            }

            persistDraft()
          },
          onItemError: () => {
            skippedCount.value += 1
            persistDraft()
          },
        })

        finishGeneration(result)
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        failGeneration(getErrorMessage(error, '知识点敏感度测试生成失败。'))
      } finally {
        if (currentController === controller) {
          currentController = null
        }

        currentRunPromise = null
      }
    })()

    return currentRunPromise
  }

  function retryGeneration() {
    viewMode.value = 'workspace'
    status.value = 'generating'
    errorMessage.value = ''
    showAnswer.value = false
    shouldRestartGeneration = true
    persistDraft()

    return ensureGenerationRunning()
  }

  function finishGeneration(summary: MathPointSensitivitySummary) {
    totalPlanned.value = summary.totalPlanned
    generatedCount.value = summary.generatedCount
    skippedCount.value = summary.skippedCount
    viewMode.value = 'workspace'
    status.value = 'ready'
    errorMessage.value = ''
    persistDraft()
  }

  function failGeneration(message: string) {
    viewMode.value = 'workspace'
    status.value = 'error'
    errorMessage.value = message
    persistDraft()
  }

  function setShowAnswer(value: boolean) {
    showAnswer.value = value
    persistDraft()
  }

  function goToNextCard() {
    if (currentIndex.value >= cards.value.length - 1) {
      return false
    }

    currentIndex.value += 1
    showAnswer.value = false
    persistDraft()
    return true
  }

  function goToPreviousCard() {
    if (currentIndex.value <= 0) {
      return false
    }

    currentIndex.value -= 1
    showAnswer.value = false
    persistDraft()
    return true
  }

  function clearWorkflow() {
    currentController?.abort()
    currentController = null
    currentRunPromise = null
    shouldRestartGeneration = false

    cards.value = []
    currentIndex.value = 0
    totalPlanned.value = 0
    generatedCount.value = 0
    skippedCount.value = 0
    viewMode.value = 'form'
    status.value = 'idle'
    errorMessage.value = ''
    showAnswer.value = false

    clearDraft()
  }

  function restorePersistedState() {
    restoreDraft()
  }

  function persistDraft() {
    if (typeof window === 'undefined') {
      return
    }

    const draft: MathPointSensitivityDraft = {
      viewMode: viewMode.value,
      status: status.value,
      preset: preset.value,
      cards: cards.value.map((card) => ({ ...card, tagNames: [...card.tagNames] })),
      currentIndex: currentIndex.value,
      totalPlanned: totalPlanned.value,
      generatedCount: generatedCount.value,
      skippedCount: skippedCount.value,
      errorMessage: errorMessage.value,
      showAnswer: showAnswer.value,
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

      viewMode.value = draft.viewMode
      status.value = draft.status
      preset.value = draft.preset
      cards.value = draft.cards.map((card) => ({ ...card, tagNames: [...card.tagNames] }))
      currentIndex.value = draft.currentIndex
      totalPlanned.value = draft.totalPlanned
      generatedCount.value = draft.generatedCount
      skippedCount.value = draft.skippedCount
      errorMessage.value = draft.errorMessage
      showAnswer.value = draft.showAnswer
      shouldRestartGeneration = draft.status === 'generating'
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

  function resetDraftContent() {
    cards.value = []
    currentIndex.value = 0
    totalPlanned.value = 0
    generatedCount.value = 0
    skippedCount.value = 0
    errorMessage.value = ''
    showAnswer.value = false
  }

  restoreDraft()

  return {
    viewMode,
    status,
    preset,
    cards,
    currentIndex,
    totalPlanned,
    generatedCount,
    skippedCount,
    errorMessage,
    showAnswer,
    hydrateForm,
    startGenerationSession,
    ensureGenerationRunning,
    retryGeneration,
    setShowAnswer,
    goToNextCard,
    goToPreviousCard,
    restorePersistedState,
    clearWorkflow,
  }
})

function isValidDraft(value: unknown): value is MathPointSensitivityDraft {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const draft = value as Partial<MathPointSensitivityDraft>

  return (
    isValidViewMode(draft.viewMode) &&
    isValidStatus(draft.status) &&
    isValidPreset(draft.preset) &&
    Array.isArray(draft.cards) &&
    draft.cards.every((card) => isValidCard(card)) &&
    Number.isInteger(draft.currentIndex) &&
    typeof draft.totalPlanned === 'number' &&
    typeof draft.generatedCount === 'number' &&
    typeof draft.skippedCount === 'number' &&
    typeof draft.errorMessage === 'string' &&
    typeof draft.showAnswer === 'boolean'
  )
}

function isValidViewMode(value: unknown): value is MathPointSensitivityViewMode {
  return value === 'form' || value === 'workspace'
}

function isValidStatus(value: unknown): value is MathPointSensitivityStatus {
  return value === 'idle' || value === 'generating' || value === 'ready' || value === 'error'
}

function isValidPreset(value: unknown): value is MathPointSensitivityPreset {
  return (
    value === 'yesterday'
    || value === 'latest-10'
    || value === 'random-3'
    || value === 'recent-3d-random-10'
    || value === 'recent-7d-random-15'
    || value === 'today'
  )
}

function isValidCard(value: unknown): value is MathPointSensitivityCardRecord {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const card = value as Partial<MathPointSensitivityCardRecord>

  return (
    typeof card.id === 'string' &&
    typeof card.pointId === 'string' &&
    typeof card.question === 'string' &&
    typeof card.answer === 'string' &&
    typeof card.pointContentMd === 'string' &&
    Array.isArray(card.tagNames) &&
    card.tagNames.every((item) => typeof item === 'string')
  )
}
