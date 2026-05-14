// 这个文件用于封装数学模块的前端接口请求。
import type { UIMessage } from 'ai'

import { getServerOrigin } from '../config/runtime'
import { apiClient } from './client'
import { openJsonSseStream, readSseEvents } from './sse'

export type MathTagRecord = {
  id: string
  name: string
  sort: number
  createdAt: string
}

export type MathItemRecord = {
  id: string
  type: 'mistake' | 'point' | 'generated_favorite'
  contentMd: string
  answerMd: string
  source: 'manual' | 'ai'
  recordedAt: string
  tags: MathTagRecord[]
  createdAt: string
  updatedAt: string
}

export type MathItemListResult = {
  items: MathItemRecord[]
  total: number
  page: number
  pageSize: number
}

export type MathReviewStatsRecord = {
  itemId: string
  repetitions: number
  intervalDays: number
  easeFactor: number
  nextReviewAt: string
  lastReviewedAt: string
  lastQuality: number
}

export type MathPracticeItemRecord = MathItemRecord & {
  reviewStats: MathReviewStatsRecord
}

export type MathAiPracticeReferenceRecord = {
  id: string
  type: 'point' | 'mistake'
  contentMd: string
  answerMd: string
  tagNames: string[]
}

export type MathAiPracticeRecord = {
  questionMd: string
  answerMd: string
  usedTagNames: string[]
  sourceType: 'point' | 'mistake'
  sourceIds: string[]
  references: MathAiPracticeReferenceRecord[]
}

export type StreamedMathAiPracticeDraft = {
  questionMd: string
  answerMd: string
  stage: 'idle' | 'question' | 'answer' | 'done'
}

export type MathPointSensitivityPreset =
  | 'yesterday'
  | 'latest-10'
  | 'random-3'
  | 'recent-3d-random-10'
  | 'recent-7d-random-15'
  | 'today'

export type MathPointSensitivityCardRecord = {
  id: string
  pointId: string
  question: string
  answer: string
  pointContentMd: string
  tagNames: string[]
}

export type MathPointSensitivitySummary = {
  totalPlanned: number
  generatedCount: number
  skippedCount: number
}

export type MathOverviewStats = {
  mistakeCount: number
  mistakeUpdatedAt: string
  pointCount: number
  pointUpdatedAt: string
  favoriteCount: number
  tagCount: number
  tagUpdatedAt: string
}

export type MathSolverRuntimeRecord = {
  featureKey: string
  templateId: string
  templateName: string
  model: string
  contextWindowTokens: number
  providerType: string
  reasoningControl: {
    mode: 'none' | 'toggle' | 'effort'
    defaultEnabled?: boolean
    defaultEffort?: 'minimal' | 'low' | 'medium' | 'high'
    efforts?: Array<'minimal' | 'low' | 'medium' | 'high'>
  }
  tools: Array<{
    name: string
    displayName: string
    description: string
  }>
}

export type MathSolverSessionRecord = {
  id: string
  title: string
  status: 'active' | 'archived'
  featureKey: string
  templateId: string
  model: string
  lastMessageAt: string
  createdAt: string
  updatedAt: string
  messageCount: number
}

export type MathSolverSessionDetailRecord = {
  session: MathSolverSessionRecord
  messages: UIMessage[]
}

export type MathSolverUploadedImageRecord = {
  fileName: string
  mediaType: string
  url: string
}

type MathSolverFilePart = {
  type: 'file'
  url: string
  mediaType?: string
  filename?: string
}

export async function fetchMathOverviewStats() {
  const response = await apiClient.get<MathOverviewStats>('/math/overview')

  return response.data
}

export async function fetchMathTags(keyword = '') {
  const response = await apiClient.get<{ items: MathTagRecord[] }>('/math/tags', {
    params: { keyword },
  })

  return response.data.items
}

export async function createMathTag(input: { name: string }) {
  const response = await apiClient.post<{ item: MathTagRecord }>('/math/tags', input)

  return response.data.item
}

export async function deleteMathTag(id: string) {
  await apiClient.delete(`/math/tags/${id}`)
}

export async function createMathMistake(input: {
  contentMd: string
  answerMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}) {
  const response = await apiClient.post<{ item: MathItemRecord }>('/math/mistakes', input)

  return response.data.item
}

export async function createMathPoint(input: {
  contentMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}) {
  const response = await apiClient.post<{ item: MathItemRecord }>('/math/points', input)

  return response.data.item
}

export async function previewMathTagSuggestion(input: {
  type: 'point' | 'mistake'
  contentMd: string
  answerMd?: string
}) {
  const response = await apiClient.post<{
    tagIds: string[]
    tagNames: string[]
    usedFallback: boolean
  }>('/math/tag-suggestions', input)

  return response.data
}

export async function fetchMathMistakes(params: {
  keyword?: string
  tagIds?: string[]
  dateRangeStart?: string
  dateRangeEnd?: string
  page?: number
  pageSize?: number
  includeFavorites?: boolean
} = {}) {
  const response = await apiClient.get<MathItemListResult>('/math/mistakes', {
    params: {
      keyword: params.keyword ?? '',
      tagIds: params.tagIds ?? [],
      dateRangeStart: params.dateRangeStart ?? '',
      dateRangeEnd: params.dateRangeEnd ?? '',
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
      includeFavorites: params.includeFavorites ?? false,
    },
    paramsSerializer: {
      indexes: null,
    },
  })

  return response.data
}

export async function fetchMathPoints(params: {
  keyword?: string
  tagIds?: string[]
  dateRangeStart?: string
  dateRangeEnd?: string
  page?: number
  pageSize?: number
} = {}) {
  const response = await apiClient.get<MathItemListResult>('/math/points', {
    params: {
      keyword: params.keyword ?? '',
      tagIds: params.tagIds ?? [],
      dateRangeStart: params.dateRangeStart ?? '',
      dateRangeEnd: params.dateRangeEnd ?? '',
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
    },
    paramsSerializer: {
      indexes: null,
    },
  })

  return response.data
}

export async function deleteMathMistake(id: string) {
  await apiClient.delete(`/math/mistakes/${id}`)
}

export async function deleteMathPoint(id: string) {
  await apiClient.delete(`/math/points/${id}`)
}

export async function deleteMathGeneratedFavorite(id: string) {
  await apiClient.delete(`/math/generated-favorites/${id}`)
}

export async function updateMathMistake(id: string, input: {
  contentMd: string
  answerMd: string
  recordedAt: string
}) {
  const response = await apiClient.patch<{ item: MathItemRecord }>(`/math/mistakes/${id}`, input)

  return response.data.item
}

export async function updateMathPoint(id: string, input: {
  contentMd: string
  recordedAt: string
}) {
  const response = await apiClient.patch<{ item: MathItemRecord }>(`/math/points/${id}`, input)

  return response.data.item
}

export async function updateMathGeneratedFavorite(id: string, input: {
  contentMd: string
  answerMd: string
}) {
  const response = await apiClient.patch<{ item: MathItemRecord }>(`/math/generated-favorites/${id}`, input)

  return response.data.item
}

export async function pickMathPracticeLocal(tagIds: string[]) {
  const response = await apiClient.post<{ item: MathPracticeItemRecord | null }>('/math/practice/local-pick', {
    tagIds,
  })

  return response.data.item
}

export async function submitMathPracticeReview(input: {
  itemId: string
  rating: 'again' | 'hard' | 'good'
}) {
  const response = await apiClient.post<{
    item: MathItemRecord
    reviewStats: MathReviewStatsRecord
  }>('/math/practice/review', input)

  return response.data
}

export async function generateMathProblemByAiStream(
  input: {
    mode: 'point' | 'mistake'
    tagIds: string[]
    dateRangeStart: string
    dateRangeEnd: string
  },
  options: {
    onStage?: (stage: StreamedMathAiPracticeDraft['stage']) => void
    onQuestionDelta?: (text: string) => void
    onAnswerDelta?: (text: string) => void
    signal?: AbortSignal
  } = {},
) {
  const response = await openJsonSseStream('/math/practice/ai-generate/stream', input, 'AI 出题失败。', options.signal)

  let finalItem: MathAiPracticeRecord | null = null

  await readSseEvents(response, (event) => {
    if (event.name === 'stage') {
      const payload = event.data as { step?: string }

      if (payload.step === 'question') {
        options.onStage?.('question')
      }

      if (payload.step === 'answer') {
        options.onStage?.('answer')
      }

      return
    }

    if (event.name === 'question-delta') {
      const payload = event.data as { text?: string }
      options.onQuestionDelta?.(typeof payload.text === 'string' ? payload.text : '')
      return
    }

    if (event.name === 'answer-delta') {
      const payload = event.data as { text?: string }
      options.onAnswerDelta?.(typeof payload.text === 'string' ? payload.text : '')
      return
    }

    if (event.name === 'final') {
      const payload = event.data as { item?: MathAiPracticeRecord }
      finalItem = payload.item ?? null
      options.onStage?.('done')
      return
    }

    if (event.name === 'error') {
      const payload = event.data as { message?: string }
      throw new Error(payload.message || 'AI 出题失败。')
    }
  })

  if (!finalItem) {
    throw new Error('流式生成未返回最终结果。')
  }

  return finalItem
}

export async function generateMathPointSensitivityStream(
  input: {
    preset: MathPointSensitivityPreset
  },
  options: {
    onStarted?: (payload: { totalPlanned: number }) => void
    onCard?: (card: MathPointSensitivityCardRecord) => void
    onItemError?: (payload: { pointId: string; message: string }) => void
    signal?: AbortSignal
  } = {},
) {
  const response = await openJsonSseStream('/math/sensitivity/generate/stream', input, '知识点敏感度测试生成失败。', options.signal)

  let finalSummary: MathPointSensitivitySummary | null = null

  await readSseEvents(response, (event) => {
    if (event.name === 'stage') {
      const payload = event.data as { totalPlanned?: number }
      options.onStarted?.({
        totalPlanned: typeof payload.totalPlanned === 'number' ? payload.totalPlanned : 0,
      })
      return
    }

    if (event.name === 'card') {
      const payload = event.data as { card?: MathPointSensitivityCardRecord }

      if (payload.card) {
        options.onCard?.(payload.card)
      }
      return
    }

    if (event.name === 'item-error') {
      const payload = event.data as { pointId?: string; message?: string }
      options.onItemError?.({
        pointId: typeof payload.pointId === 'string' ? payload.pointId : '',
        message: typeof payload.message === 'string' ? payload.message : '该知识点生成失败，已跳过。',
      })
      return
    }

    if (event.name === 'final') {
      const payload = event.data as Partial<MathPointSensitivitySummary>
      finalSummary = {
        totalPlanned: typeof payload.totalPlanned === 'number' ? payload.totalPlanned : 0,
        generatedCount: typeof payload.generatedCount === 'number' ? payload.generatedCount : 0,
        skippedCount: typeof payload.skippedCount === 'number' ? payload.skippedCount : 0,
      }
      return
    }

    if (event.name === 'error') {
      const payload = event.data as { message?: string }
      throw new Error(payload.message || '知识点敏感度测试生成失败。')
    }
  })

  if (!finalSummary) {
    throw new Error('流式生成未返回最终结果。')
  }

  return finalSummary
}

export async function fetchMathSolverRuntime() {
  const response = await apiClient.get<{ item: MathSolverRuntimeRecord }>('/math/solver/runtime')

  return response.data.item
}

export async function fetchMathSolverSessions() {
  const response = await apiClient.get<{ items: MathSolverSessionRecord[] }>('/math/solver/sessions')

  return response.data.items
}

export async function createMathSolverSession(input: { title?: string } = {}) {
  const response = await apiClient.post<{ item: MathSolverSessionRecord }>('/math/solver/sessions', input)

  return response.data.item
}

export async function fetchMathSolverSession(sessionId: string) {
  const response = await apiClient.get<MathSolverSessionDetailRecord>(`/math/solver/sessions/${sessionId}`)

  return normalizeMathSolverSessionDetail(response.data)
}

export async function deleteMathSolverSession(sessionId: string) {
  await apiClient.delete(`/math/solver/sessions/${sessionId}`)
}

export async function uploadMathSolverImage(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiClient.post<{ item: MathSolverUploadedImageRecord }>('/math/solver/uploads', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return {
    ...response.data.item,
    url: toServerAssetUrl(response.data.item.url),
  }
}

export async function createMathAiFavorite(input: {
  contentMd: string
  answerMd: string
  tagIds: string[]
}) {
  const response = await apiClient.post<{ item: MathItemRecord }>('/math/generated-favorites', input)

  return response.data.item
}

function normalizeMathSolverSessionDetail(detail: MathSolverSessionDetailRecord): MathSolverSessionDetailRecord {
  return {
    session: detail.session,
    messages: detail.messages.map((message) => ({
      ...message,
      parts: Array.isArray(message.parts)
        ? message.parts.map((part): typeof part => {
          if (
            part
            && typeof part === 'object'
            && 'type' in part
            && part.type === 'file'
            && 'url' in part
            && typeof part.url === 'string'
          ) {
            return {
              ...(part as MathSolverFilePart),
              url: toServerAssetUrl(part.url),
            } as typeof part
          }

          return part
        })
        : [],
    })),
  }
}

function toServerAssetUrl(url: string) {
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) {
    return url
  }

  return new URL(url.replace(/^\//, ''), getServerOrigin()).toString()
}
