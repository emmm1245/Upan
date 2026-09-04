// 这个文件用于封装英语模块的前端接口请求。
import { apiClient } from './client'
import { openJsonSseStream, readSseEvents } from './sse'

export type DictionaryWord = {
  word: string
  translate: string
}

export type DictionaryLookupMeta = {
  source: 'local' | 'ai-dictionary' | 'ai' | 'none'
  aiTried: boolean
  isValidWord: boolean | null
}

export type DictionaryLookupResult = {
  item: DictionaryWord | null
  meta: DictionaryLookupMeta
}

export type DictionaryLookupStreamEvent =
  | { name: 'stage', data: { step: 'searching-ai', status: 'started' } }
  | { name: 'status', data: { isValidWord: boolean } }
  | { name: 'word', data: { text: string } }
  | { name: 'translate-delta', data: { text: string } }
  | { name: 'final', data: DictionaryLookupResult }

export type EnglishWordRecord = {
  id: string
  word: string
  translate: string
  createdAt: string
}

export type EnglishWordGroup = {
  date: string
  items: EnglishWordRecord[]
}

export type EnglishWordCreateResult = {
  item: EnglishWordRecord
}

export type EnglishHighFrequencyWord = {
  word: string
  translate: string
  count: number
}

export type EnglishAiDictionaryCheckResult = {
  status: 'inserted' | 'invalid' | 'error' | 'skipped'
  errorMessage: string
  aiMessage: string
}

export type EnglishMaimemoStatus = {
  tokenConfigured: boolean
}

export type EnglishWordListParams = {
  keyword?: string
  date?: string
  page?: number
  pageSize?: number
}

export type EnglishOverviewStats = {
  wordCount: number
  wordUpdatedAt: string
  articleCount: number
  articleUpdatedAt: string
}

export type EnglishReviewSessionItem = {
  word: string
  translate: string
  isNew: boolean
  level: number | null
  nextReviewAt: string
}

export type EnglishReviewSession = {
  newCount: number
  dueCount: number
  totalCount: number
  items: EnglishReviewSessionItem[]
}

export type EnglishReviewRecord = {
  word: string
  translate: string
  level: number
  intervalDays: number
  nextReviewAt: string
  lastReviewedAt: string
  reviewCount: number
  createdAt: string
}

export type EnglishReviewExampleStreamDraft = {
  text: string
}

export type EnglishDictationSessionItem = {
  word: string
  translate: string
}

export type EnglishDictationSession = {
  items: EnglishDictationSessionItem[]
  skippedWords: string[]
}

export async function fetchEnglishOverviewStats() {
  const response = await apiClient.get<EnglishOverviewStats>('/english/overview')

  return response.data
}

export async function fetchEnglishReviewSession(newCount: number) {
  const response = await apiClient.get<EnglishReviewSession>('/english/review/session', {
    params: { newCount },
  })

  return response.data
}

export async function fetchEnglishDictationSession(input: { selectedDates: string[] }) {
  const response = await apiClient.post<EnglishDictationSession>('/english/dictation/session', input)

  return response.data
}

export async function submitEnglishReviewFeedback(input: {
  word: string
  rating: 'recognized' | 'vague' | 'forgot'
  autoAddToNotebook: boolean
}) {
  const response = await apiClient.post<{
    item: EnglishReviewRecord
    addedToNotebook: boolean
  }>('/english/review/feedback', input)

  return response.data
}

export async function generateEnglishReviewExampleStream(
  input: { word: string },
  options: {
    onDelta?: (text: string) => void
    signal?: AbortSignal
  } = {},
) {
  const response = await openJsonSseStream('/english/review/example/stream', input, '生成例句失败。', options.signal)

  let finalText = ''

  await readSseEvents(response, (event) => {
    if (event.name === 'delta') {
      const payload = event.data as { text?: string }
      const text = typeof payload.text === 'string' ? payload.text : ''

      finalText += text
      options.onDelta?.(text)
      return
    }

    if (event.name === 'final') {
      const payload = event.data as { text?: string }
      finalText = typeof payload.text === 'string' ? payload.text : finalText
      return
    }

    if (event.name === 'error') {
      const payload = event.data as { message?: string }
      throw new Error(payload.message || '生成例句失败。')
    }
  })

  if (!finalText.trim()) {
    throw new Error('流式生成未返回最终结果。')
  }

  return {
    text: finalText.trim(),
  }
}

export async function fetchDictionaryWord(word: string) {
  const response = await apiClient.get<DictionaryLookupResult>('/english/dictionary', {
    params: { word },
  })

  return response.data
}

export async function streamDictionaryWordByAi(
  input: { word: string },
  options: {
    onEvent?: (event: DictionaryLookupStreamEvent) => void
    signal?: AbortSignal
  } = {},
) {
  const response = await openJsonSseStream('/english/dictionary/stream', input, 'AI 查词失败。', options.signal)

  let finalResult: DictionaryLookupResult | null = null

  await readSseEvents(response, (event) => {
    if (event.name === 'error') {
      const payload = event.data as { message?: string }
      throw new Error(payload.message || 'AI 查词失败。')
    }

    if (
      event.name === 'stage'
      || event.name === 'status'
      || event.name === 'word'
      || event.name === 'translate-delta'
      || event.name === 'final'
    ) {
      const typedEvent = event as DictionaryLookupStreamEvent
      options.onEvent?.(typedEvent)

      if (typedEvent.name === 'final') {
        finalResult = typedEvent.data
      }
    }
  })

  if (!finalResult) {
    throw new Error('流式查词未返回最终结果。')
  }

  return finalResult
}

export async function createEnglishWord(input: {
  word: string
  translate?: string
} | string) {
  const payload = typeof input === 'string'
    ? { word: input }
    : input
  const response = await apiClient.post<EnglishWordCreateResult>('/english/words', payload)

  return response.data
}

export async function fetchEnglishWords(params: EnglishWordListParams = {}) {
  const response = await apiClient.get<{
    items: EnglishWordRecord[]
    groups: EnglishWordGroup[]
    total: number
    page: number
    pageSize: number
  }>('/english/words', {
    params,
  })

  return response.data
}

export async function fetchEnglishHighFrequencyWords() {
  const response = await apiClient.get<{ items: EnglishHighFrequencyWord[] }>('/english/words/high-frequency')

  return response.data
}

export async function fetchEnglishMaimemoStatus() {
  const response = await apiClient.get<EnglishMaimemoStatus>('/english/maimemo/status')

  return response.data
}

export async function fetchEnglishMaimemoTodayWords() {
  const response = await apiClient.post<{ words: string[] }>('/english/maimemo/today-words')

  return response.data
}

export async function deleteEnglishWord(id: string) {
  await apiClient.delete(`/english/words/${id}`)
}

export async function deleteEnglishAiDictionaryWord(word: string) {
  await apiClient.delete(`/english/ai-dictionary/${encodeURIComponent(word)}`)
}

export async function checkEnglishWordAiDictionary(input: { word: string, translate?: string }) {
  const response = await apiClient.post<EnglishAiDictionaryCheckResult>('/english/words/ai-dictionary-check', input)

  return response.data
}
