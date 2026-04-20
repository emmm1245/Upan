// 这个文件用于管理数学 AI 题目生成工作区、流式请求和本地草稿恢复。
import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  generateMathProblemByAiStream,
  type MathAiPracticeRecord,
  type StreamedMathAiPracticeDraft,
} from '../api/math'
import { getErrorMessage } from '../utils/error'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

type MathPracticeViewMode = 'form' | 'workspace'
type MathPracticeWorkspaceStatus = 'idle' | 'generating' | 'ready' | 'error'
type MathPracticeAiSource = 'point' | 'mistake'

type GenerationSessionInput = {
  aiSource: MathPracticeAiSource
  selectedTagIds: string[]
  useDateRange: boolean
  selectedDateRange: [number, number] | null
  dateRangeStart: string
  dateRangeEnd: string
}

type MathPracticeDraft = {
  viewMode: MathPracticeViewMode
  status: MathPracticeWorkspaceStatus
  aiSource: MathPracticeAiSource
  selectedTagIds: string[]
  useDateRange: boolean
  selectedDateRange: [number, number] | null
  dateRangeStart: string
  dateRangeEnd: string
  item: MathAiPracticeRecord | null
  generatingStage: StreamedMathAiPracticeDraft['stage']
  errorMessage: string
  saved: boolean
  showAnswer: boolean
  showReferences: boolean
}

const DRAFT_STORAGE_KEY = 'upan.math.practice.workspace-draft'

export const useMathPracticeStore = defineStore('math-practice', () => {
  const viewMode = ref<MathPracticeViewMode>('form')
  const status = ref<MathPracticeWorkspaceStatus>('idle')
  const aiSource = ref<MathPracticeAiSource>('point')
  const selectedTagIds = ref<string[]>([])
  const useDateRange = ref(false)
  const selectedDateRange = ref<[number, number] | null>(null)
  const dateRangeStart = ref('')
  const dateRangeEnd = ref('')
  const item = ref<MathAiPracticeRecord | null>(null)
  const generatingStage = ref<StreamedMathAiPracticeDraft['stage']>('idle')
  const errorMessage = ref('')
  const saved = ref(false)
  const showAnswer = ref(false)
  const showReferences = ref(false)

  let currentController: AbortController | null = null
  let currentRunPromise: Promise<void> | null = null
  let shouldRestartGeneration = false

  function hydrateForm() {
    return {
      aiSource: aiSource.value,
      selectedTagIds: [...selectedTagIds.value],
      useDateRange: useDateRange.value,
      selectedDateRange: selectedDateRange.value ? [...selectedDateRange.value] as [number, number] : null,
    }
  }

  function buildCurrentSessionInput(): GenerationSessionInput {
    return {
      aiSource: aiSource.value,
      selectedTagIds: [...selectedTagIds.value],
      useDateRange: useDateRange.value,
      selectedDateRange: selectedDateRange.value ? [...selectedDateRange.value] as [number, number] : null,
      dateRangeStart: dateRangeStart.value,
      dateRangeEnd: dateRangeEnd.value,
    }
  }

  function startGenerationSession(input: GenerationSessionInput) {
    aiSource.value = input.aiSource
    selectedTagIds.value = [...input.selectedTagIds]
    useDateRange.value = input.useDateRange
    selectedDateRange.value = input.selectedDateRange ? [...input.selectedDateRange] as [number, number] : null
    dateRangeStart.value = input.dateRangeStart
    dateRangeEnd.value = input.dateRangeEnd
    item.value = createEmptyItem(input)
    viewMode.value = 'workspace'
    status.value = 'generating'
    generatingStage.value = 'question'
    errorMessage.value = ''
    saved.value = false
    showAnswer.value = false
    showReferences.value = false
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

    const resetContent = options.resetContent ?? false

    if (resetContent) {
      resetDraftContent()
      persistDraft()
    }

    currentController?.abort()
    const controller = new AbortController()
    currentController = controller
    shouldRestartGeneration = false

    currentRunPromise = (async () => {
      try {
        const result = await generateMathProblemByAiStream({
          mode: aiSource.value,
          tagIds: selectedTagIds.value,
          dateRangeStart: dateRangeStart.value,
          dateRangeEnd: dateRangeEnd.value,
        }, {
          signal: controller.signal,
          onStage: (stage) => {
          generatingStage.value = stage
          persistDraft()
        },
          onQuestionDelta: (text) => {
            appendQuestionDelta(text)
            persistDraft()
          },
          onAnswerDelta: (text) => {
            appendAnswerDelta(text)
            persistDraft()
          },
        })

        finishGeneration(result)
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        failGeneration(getErrorMessage(error, 'AI 出题失败。'))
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
    if (!item.value) {
      item.value = createEmptyItem(buildCurrentSessionInput())
    }

    viewMode.value = 'workspace'
    status.value = 'generating'
    generatingStage.value = 'question'
    errorMessage.value = ''
    saved.value = false
    showAnswer.value = false
    showReferences.value = false
    shouldRestartGeneration = true
    persistDraft()

    return ensureGenerationRunning()
  }

  function appendQuestionDelta(text: string) {
    if (!item.value) {
      return
    }

    item.value = {
      ...item.value,
      questionMd: `${item.value.questionMd}${text}`,
    }
  }

  function appendAnswerDelta(text: string) {
    if (!item.value) {
      return
    }

    item.value = {
      ...item.value,
      answerMd: `${item.value.answerMd}${text}`,
    }
  }

  function finishGeneration(result: MathAiPracticeRecord) {
    item.value = result
    viewMode.value = 'workspace'
    status.value = 'ready'
    generatingStage.value = 'done'
    errorMessage.value = ''
    persistDraft()
  }

  function failGeneration(message: string) {
    if (!item.value) {
      item.value = createEmptyItem(buildCurrentSessionInput())
    }

    viewMode.value = 'workspace'
    status.value = 'error'
    generatingStage.value = 'idle'
    errorMessage.value = message
    saved.value = false
    persistDraft()
  }

  function markSaved() {
    saved.value = true
    persistDraft()
  }

  function setShowAnswer(value: boolean) {
    showAnswer.value = value
    persistDraft()
  }

  function setShowReferences(value: boolean) {
    showReferences.value = value
    persistDraft()
  }

  function clearWorkflow() {
    currentController?.abort()
    currentController = null
    currentRunPromise = null
    shouldRestartGeneration = false

    item.value = null
    viewMode.value = 'form'
    status.value = 'idle'
    generatingStage.value = 'idle'
    errorMessage.value = ''
    saved.value = false
    showAnswer.value = false
    showReferences.value = false

    clearDraft()
  }

  function persistDraft() {
    if (typeof window === 'undefined') {
      return
    }

    const draft: MathPracticeDraft = {
      viewMode: viewMode.value,
      status: status.value,
      aiSource: aiSource.value,
      selectedTagIds: [...selectedTagIds.value],
      useDateRange: useDateRange.value,
      selectedDateRange: selectedDateRange.value ? [...selectedDateRange.value] as [number, number] : null,
      dateRangeStart: dateRangeStart.value,
      dateRangeEnd: dateRangeEnd.value,
      item: item.value ? { ...item.value, references: [...item.value.references] } : null,
      generatingStage: generatingStage.value,
      errorMessage: errorMessage.value,
      saved: saved.value,
      showAnswer: showAnswer.value,
      showReferences: showReferences.value,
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
      aiSource.value = draft.aiSource
      selectedTagIds.value = [...draft.selectedTagIds]
      useDateRange.value = draft.useDateRange
      selectedDateRange.value = draft.selectedDateRange ? [...draft.selectedDateRange] as [number, number] : null
      dateRangeStart.value = draft.dateRangeStart
      dateRangeEnd.value = draft.dateRangeEnd
      item.value = draft.item ? { ...draft.item, references: [...draft.item.references] } : null
      generatingStage.value = draft.generatingStage
      errorMessage.value = draft.errorMessage
      saved.value = draft.saved
      showAnswer.value = draft.showAnswer
      showReferences.value = draft.showReferences
      shouldRestartGeneration = draft.status === 'generating'
    } catch {
      clearDraft()
    }
  }

  function restorePersistedState() {
    restoreDraft()
  }

  function clearDraft() {
    if (typeof window === 'undefined') {
      return
    }

    removeStorageValue(DRAFT_STORAGE_KEY)
  }

  function resetDraftContent() {
    item.value = createEmptyItem(buildCurrentSessionInput())
    generatingStage.value = 'question'
    errorMessage.value = ''
    saved.value = false
    showAnswer.value = false
    showReferences.value = false
  }

  restoreDraft()

  return {
    viewMode,
    status,
    aiSource,
    selectedTagIds,
    useDateRange,
    selectedDateRange,
    item,
    generatingStage,
    errorMessage,
    saved,
    showAnswer,
    showReferences,
    hydrateForm,
    startGenerationSession,
    ensureGenerationRunning,
    retryGeneration,
    markSaved,
    setShowAnswer,
    setShowReferences,
    restorePersistedState,
    clearWorkflow,
  }
})

function createEmptyItem(input: GenerationSessionInput): MathAiPracticeRecord {
  return {
    questionMd: '',
    answerMd: '',
    usedTagNames: [],
    sourceType: input.aiSource,
    sourceIds: [],
    references: [],
  }
}

function isValidDraft(value: unknown): value is MathPracticeDraft {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const draft = value as Partial<MathPracticeDraft>

  return (
    isValidViewMode(draft.viewMode) &&
    isValidStatus(draft.status) &&
    isValidAiSource(draft.aiSource) &&
    isStringArray(draft.selectedTagIds) &&
    typeof draft.useDateRange === 'boolean' &&
    (draft.selectedDateRange === null || draft.selectedDateRange === undefined || isDateRange(draft.selectedDateRange)) &&
    typeof draft.dateRangeStart === 'string' &&
    typeof draft.dateRangeEnd === 'string' &&
    (draft.item === null || draft.item === undefined || isValidAiItem(draft.item)) &&
    isValidStage(draft.generatingStage) &&
    typeof draft.errorMessage === 'string' &&
    typeof draft.saved === 'boolean' &&
    typeof draft.showAnswer === 'boolean' &&
    typeof draft.showReferences === 'boolean'
  )
}

function isValidViewMode(value: unknown): value is MathPracticeViewMode {
  return value === 'form' || value === 'workspace'
}

function isValidStatus(value: unknown): value is MathPracticeWorkspaceStatus {
  return value === 'idle' || value === 'generating' || value === 'ready' || value === 'error'
}

function isValidAiSource(value: unknown): value is MathPracticeAiSource {
  return value === 'point' || value === 'mistake'
}

function isValidStage(value: unknown): value is StreamedMathAiPracticeDraft['stage'] {
  return value === 'idle' || value === 'question' || value === 'answer' || value === 'done'
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isDateRange(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'number')
}

function isValidAiItem(value: unknown): value is MathAiPracticeRecord {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const item = value as Partial<MathAiPracticeRecord>

  return (
    typeof item.questionMd === 'string' &&
    typeof item.answerMd === 'string' &&
    isStringArray(item.usedTagNames) &&
    isValidAiSource(item.sourceType) &&
    isStringArray(item.sourceIds) &&
    Array.isArray(item.references)
  )
}
