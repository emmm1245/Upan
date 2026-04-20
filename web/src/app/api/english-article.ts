// 这个文件用于封装英语文章生成和收藏相关接口请求。
import { apiClient } from './client'
import { getSseErrorMessage, readSseEvents } from './sse'

export type EnglishArticleLength = 'short' | 'medium' | 'long'

export type EnglishWordDateGroup = {
  date: string
  words: string[]
  count: number
}

export type GeneratedEnglishArticle = {
  topic: string
  englishContent: string
  chineseContent: string
  selectedWords: string[]
  selectedDates: string[]
  wordCount: number
  length: EnglishArticleLength
  preferShiftedMeaning: boolean
  preferPolysemy: boolean
}

export type StreamedEnglishArticleDraft = {
  englishContent: string
  chineseContent: string
  stage: 'idle' | 'english' | 'chinese' | 'done'
}

export type SavedEnglishArticle = {
  id: string
  topic: string
  englishContent: string
  chineseContent: string
  wordCount: number
  selectedWords: string[]
  selectedDates: string[]
  createdAt: string
}

export type EnglishArticleGroup = {
  date: string
  items: SavedEnglishArticle[]
}

export async function fetchEnglishWordDateGroups() {
  const response = await apiClient.get<{ items: EnglishWordDateGroup[] }>('/english/words/date-groups')

  return response.data.items
}

export async function generateEnglishArticleStream(
  input: {
    topic: string
    selectedDates: string[]
    length: EnglishArticleLength
    preferShiftedMeaning: boolean
    preferPolysemy: boolean
  },
  options: {
    onStage?: (stage: StreamedEnglishArticleDraft['stage']) => void
    onEnglishDelta?: (text: string) => void
    onChineseDelta?: (text: string) => void
    signal?: AbortSignal
  } = {},
) {
  const response = await fetch(`${apiClient.defaults.baseURL}/english/articles/generate/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
    signal: options.signal,
  })

  if (!response.ok) {
    throw new Error(await getSseErrorMessage(response, '生成文章失败。'))
  }

  let finalArticle: GeneratedEnglishArticle | null = null

  await readSseEvents(response, (event) => {
    if (event.name === 'stage') {
      const payload = event.data as { step?: string }

      if (payload.step === 'english') {
        options.onStage?.('english')
      }

      if (payload.step === 'chinese') {
        options.onStage?.('chinese')
      }

      return
    }

    if (event.name === 'english-delta') {
      const payload = event.data as { text?: string }
      options.onEnglishDelta?.(sanitizeArticleText(typeof payload.text === 'string' ? payload.text : ''))
      return
    }

    if (event.name === 'chinese-delta') {
      const payload = event.data as { text?: string }
      options.onChineseDelta?.(sanitizeArticleText(typeof payload.text === 'string' ? payload.text : ''))
      return
    }

    if (event.name === 'final') {
      finalArticle = sanitizeGeneratedEnglishArticle(event.data as GeneratedEnglishArticle)
      options.onStage?.('done')
      return
    }

    if (event.name === 'error') {
      const payload = event.data as { message?: string }
      throw new Error(payload.message || '生成文章失败。')
    }
  })

  if (!finalArticle) {
    throw new Error('流式生成未返回最终结果。')
  }

  return finalArticle
}

export async function saveEnglishArticle(input: {
  topic: string
  englishContent: string
  chineseContent: string
  selectedWords: string[]
  selectedDates: string[]
}) {
  const response = await apiClient.post<{ item: SavedEnglishArticle }>('/english/articles', {
    ...input,
    englishContent: sanitizeArticleText(input.englishContent),
    chineseContent: sanitizeArticleText(input.chineseContent),
  })

  return sanitizeSavedEnglishArticle(response.data.item)
}

export async function fetchEnglishArticles(params: {
  keyword?: string
  date?: string
  page?: number
  pageSize?: number
} = {}) {
  const response = await apiClient.get<{
    items: SavedEnglishArticle[]
    groups: EnglishArticleGroup[]
    total: number
    page: number
    pageSize: number
  }>('/english/articles', {
    params,
  })

  return {
    ...response.data,
    items: response.data.items.map(sanitizeSavedEnglishArticle),
    groups: response.data.groups.map((group) => ({
      ...group,
      items: group.items.map(sanitizeSavedEnglishArticle),
    })),
  }
}

export async function fetchEnglishArticleDetail(id: string) {
  const response = await apiClient.get<{ item: SavedEnglishArticle }>(`/english/articles/${id}`)

  return sanitizeSavedEnglishArticle(response.data.item)
}

export async function deleteEnglishArticle(id: string) {
  await apiClient.delete(`/english/articles/${id}`)
}

function sanitizeArticleText(text: string) {
  return text.replace(/\*/g, '')
}

function sanitizeGeneratedEnglishArticle(article: GeneratedEnglishArticle): GeneratedEnglishArticle {
  return {
    ...article,
    englishContent: sanitizeArticleText(article.englishContent),
    chineseContent: sanitizeArticleText(article.chineseContent),
  }
}

function sanitizeSavedEnglishArticle(article: SavedEnglishArticle): SavedEnglishArticle {
  return {
    ...article,
    englishContent: sanitizeArticleText(article.englishContent),
    chineseContent: sanitizeArticleText(article.chineseContent),
  }
}
