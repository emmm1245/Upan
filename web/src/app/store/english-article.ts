// 这个文件用于管理英语文章生成工作流、流式请求和本地草稿恢复。
import { ref } from 'vue'
import { defineStore } from 'pinia'

import {
  generateEnglishArticleStream,
  type EnglishArticleLength,
  type GeneratedEnglishArticle,
  type StreamedEnglishArticleDraft,
} from '../api/english-article'
import { getErrorMessage } from '../utils/error'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

type GenerationSessionInput = {
  topic: string
  selectedDates: string[]
  selectedWords: string[]
  length: EnglishArticleLength
  preferShiftedMeaning: boolean
  preferPolysemy: boolean
}

type ArticleWorkspaceViewMode = 'form' | 'workspace'
type ArticleWorkspaceStatus = 'idle' | 'generating' | 'ready' | 'error'

type EnglishArticleDraft = {
  viewMode: ArticleWorkspaceViewMode
  status: ArticleWorkspaceStatus
  topic: string
  selectedDates: string[]
  selectedWords: string[]
  length: EnglishArticleLength
  preferShiftedMeaning: boolean
  preferPolysemy: boolean
  article: GeneratedEnglishArticle | null
  generatingStage: StreamedEnglishArticleDraft['stage']
  errorMessage: string
  saved: boolean
}

const DRAFT_STORAGE_KEY = 'upan.english.article.workspace-draft'

export const useEnglishArticleStore = defineStore('english-article', () => {
  const viewMode = ref<ArticleWorkspaceViewMode>('form')
  const status = ref<ArticleWorkspaceStatus>('idle')
  const topic = ref('')
  const selectedDates = ref<string[]>([])
  const selectedWords = ref<string[]>([])
  const length = ref<EnglishArticleLength>('medium')
  const preferShiftedMeaning = ref(false)
  const preferPolysemy = ref(false)
  const article = ref<GeneratedEnglishArticle | null>(null)
  const generatingStage = ref<StreamedEnglishArticleDraft['stage']>('idle')
  const errorMessage = ref('')
  const saved = ref(false)

  let currentController: AbortController | null = null
  let currentRunPromise: Promise<void> | null = null
  let shouldRestartGeneration = false

  function hydrateForm() {
    return {
      topic: topic.value,
      selectedDates: [...selectedDates.value],
      length: length.value,
      preferShiftedMeaning: preferShiftedMeaning.value,
      preferPolysemy: preferPolysemy.value,
    }
  }

  function buildCurrentSessionInput(): GenerationSessionInput {
    return {
      topic: topic.value,
      selectedDates: [...selectedDates.value],
      selectedWords: [...selectedWords.value],
      length: length.value,
      preferShiftedMeaning: preferShiftedMeaning.value,
      preferPolysemy: preferPolysemy.value,
    }
  }

  function startGenerationSession(input: GenerationSessionInput) {
    topic.value = input.topic
    selectedDates.value = [...input.selectedDates]
    selectedWords.value = [...input.selectedWords]
    length.value = input.length
    preferShiftedMeaning.value = input.preferShiftedMeaning
    preferPolysemy.value = input.preferPolysemy
    article.value = createEmptyArticle(input)
    viewMode.value = 'workspace'
    status.value = 'generating'
    generatingStage.value = 'english'
    errorMessage.value = ''
    saved.value = false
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
        const result = await generateEnglishArticleStream({
          topic: topic.value,
          selectedDates: selectedDates.value,
          length: length.value,
          preferShiftedMeaning: preferShiftedMeaning.value,
          preferPolysemy: preferPolysemy.value,
        }, {
          signal: controller.signal,
          onStage: (stage) => {
            generatingStage.value = stage
            persistDraft()
          },
          onEnglishDelta: (text) => {
            appendEnglishDelta(text)
            persistDraft()
          },
          onChineseDelta: (text) => {
            appendChineseDelta(text)
            persistDraft()
          },
        })

        finishGeneration(result)
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        failGeneration(getErrorMessage(error, '生成文章失败。'))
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
    if (!article.value) {
      article.value = createEmptyArticle(buildCurrentSessionInput())
    }

    viewMode.value = 'workspace'
    status.value = 'generating'
    generatingStage.value = 'english'
    errorMessage.value = ''
    saved.value = false
    shouldRestartGeneration = true
    persistDraft()

    return ensureGenerationRunning()
  }

  function appendEnglishDelta(text: string) {
    if (!article.value) {
      return
    }

    article.value = {
      ...article.value,
      englishContent: `${article.value.englishContent}${text}`,
    }
  }

  function appendChineseDelta(text: string) {
    if (!article.value) {
      return
    }

    article.value = {
      ...article.value,
      chineseContent: `${article.value.chineseContent}${text}`,
    }
  }

  function finishGeneration(result: GeneratedEnglishArticle) {
    article.value = sanitizeGeneratedArticle(result)
    viewMode.value = 'workspace'
    status.value = 'ready'
    generatingStage.value = 'done'
    errorMessage.value = ''
    persistDraft()
  }

  function failGeneration(message: string) {
    if (!article.value) {
      article.value = createEmptyArticle(buildCurrentSessionInput())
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

  function clearWorkflow() {
    currentController?.abort()
    currentController = null
    currentRunPromise = null
    shouldRestartGeneration = false

    topic.value = ''
    selectedDates.value = []
    selectedWords.value = []
    length.value = 'medium'
    preferShiftedMeaning.value = false
    preferPolysemy.value = false
    article.value = null
    viewMode.value = 'form'
    status.value = 'idle'
    generatingStage.value = 'idle'
    errorMessage.value = ''
    saved.value = false

    clearDraft()
  }

  function persistDraft() {
    if (typeof window === 'undefined') {
      return
    }

    const draft: EnglishArticleDraft = {
      viewMode: viewMode.value,
      status: status.value,
      topic: topic.value,
      selectedDates: [...selectedDates.value],
      selectedWords: [...selectedWords.value],
      length: length.value,
      preferShiftedMeaning: preferShiftedMeaning.value,
      preferPolysemy: preferPolysemy.value,
      article: article.value ? { ...article.value } : null,
      generatingStage: generatingStage.value,
      errorMessage: errorMessage.value,
      saved: saved.value,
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
      topic.value = draft.topic
      selectedDates.value = [...draft.selectedDates]
      selectedWords.value = [...draft.selectedWords]
      length.value = draft.length
      preferShiftedMeaning.value = draft.preferShiftedMeaning
      preferPolysemy.value = draft.preferPolysemy
      article.value = draft.article ? sanitizeGeneratedArticle(draft.article) : null
      generatingStage.value = draft.generatingStage
      errorMessage.value = draft.errorMessage
      saved.value = draft.saved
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
    article.value = createEmptyArticle(buildCurrentSessionInput())
    generatingStage.value = 'english'
    errorMessage.value = ''
    saved.value = false
  }

  restoreDraft()

  return {
    viewMode,
    status,
    topic,
    selectedDates,
    selectedWords,
    length,
    preferShiftedMeaning,
    preferPolysemy,
    article,
    generatingStage,
    errorMessage,
    saved,
    hydrateForm,
    startGenerationSession,
    ensureGenerationRunning,
    retryGeneration,
    markSaved,
    clearWorkflow,
  }
})

function createEmptyArticle(input: GenerationSessionInput): GeneratedEnglishArticle {
  return {
    topic: input.topic,
    englishContent: '',
    chineseContent: '',
    selectedWords: [...input.selectedWords],
    selectedDates: [...input.selectedDates],
    wordCount: 0,
    length: input.length,
    preferShiftedMeaning: input.preferShiftedMeaning,
    preferPolysemy: input.preferPolysemy,
  }
}

function sanitizeGeneratedArticle(article: GeneratedEnglishArticle): GeneratedEnglishArticle {
  return {
    ...article,
    englishContent: article.englishContent.replace(/\*/g, ''),
    chineseContent: article.chineseContent.replace(/\*/g, ''),
  }
}

function isValidDraft(value: unknown): value is EnglishArticleDraft {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const draft = value as Partial<EnglishArticleDraft>

  return (
    isValidViewMode(draft.viewMode) &&
    isValidStatus(draft.status) &&
    typeof draft.topic === 'string' &&
    isStringArray(draft.selectedDates) &&
    isStringArray(draft.selectedWords) &&
    isValidArticleLength(draft.length) &&
    typeof draft.preferShiftedMeaning === 'boolean' &&
    typeof draft.preferPolysemy === 'boolean' &&
    (draft.article === null || draft.article === undefined || isValidArticle(draft.article)) &&
    isValidStage(draft.generatingStage) &&
    typeof draft.errorMessage === 'string' &&
    typeof draft.saved === 'boolean'
  )
}

function isValidViewMode(value: unknown): value is ArticleWorkspaceViewMode {
  return value === 'form' || value === 'workspace'
}

function isValidStatus(value: unknown): value is ArticleWorkspaceStatus {
  return value === 'idle' || value === 'generating' || value === 'ready' || value === 'error'
}

function isValidStage(value: unknown): value is StreamedEnglishArticleDraft['stage'] {
  return value === 'idle' || value === 'english' || value === 'chinese' || value === 'done'
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isValidArticleLength(value: unknown): value is EnglishArticleLength {
  return value === 'short' || value === 'medium' || value === 'long'
}

function isValidArticle(value: unknown): value is GeneratedEnglishArticle {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const article = value as Partial<GeneratedEnglishArticle>

  return (
    typeof article.topic === 'string' &&
    typeof article.englishContent === 'string' &&
    typeof article.chineseContent === 'string' &&
    isStringArray(article.selectedWords) &&
    isStringArray(article.selectedDates) &&
    Number.isFinite(article.wordCount) &&
    isValidArticleLength(article.length) &&
    typeof article.preferShiftedMeaning === 'boolean' &&
    typeof article.preferPolysemy === 'boolean'
  )
}
