// 这个文件用于处理英语模块的输入清洗和校验。
export type EnglishWordInput = {
  word: string
  translate?: string
  autoCheckAiDictionary?: boolean
}

export type EnglishDictionaryLookupQuery = {
  word: string
}

export type EnglishWordQuery = {
  keyword: string
  date: string
  page: number
  pageSize: number
}

export type EnglishArticleGenerateInput = {
  topic: string
  selectedDates: string[]
  length: 'short' | 'medium' | 'long'
  preferShiftedMeaning: boolean
  preferPolysemy: boolean
}

export type EnglishArticleSaveInput = {
  topic: string
  englishContent: string
  chineseContent: string
  selectedWords: string[]
  selectedDates: string[]
}

export type EnglishArticleQuery = {
  keyword: string
  date: string
  page: number
  pageSize: number
}

export type EnglishReviewSessionQuery = {
  newCount: number
}

export type EnglishReviewFeedbackInput = {
  word: string
  rating: 'recognized' | 'vague' | 'forgot'
  autoAddToNotebook: boolean
}

export type EnglishDictationSessionInput = {
  selectedDates: string[]
}

export function normalizeEnglishWordInput(input: unknown): EnglishWordInput {
  if (!isRecord(input)) {
    throw new Error('生词数据格式不正确。')
  }

  return {
    word: normalizeWord(input.word),
    ...(typeof input.translate === 'string' && input.translate.trim()
      ? { translate: input.translate.trim() }
      : {}),
    ...(typeof input.autoCheckAiDictionary === 'boolean'
      ? { autoCheckAiDictionary: input.autoCheckAiDictionary }
      : {}),
  }
}

export function normalizeEnglishDictionaryLookupQuery(input: unknown): EnglishDictionaryLookupQuery {
  if (!isRecord(input)) {
    throw new Error('查询参数格式不正确。')
  }

  return {
    word: normalizeWord(input.word),
  }
}

export function normalizeEnglishWordQuery(input: unknown): EnglishWordQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
    date: normalizeDate(record.date),
    page: normalizePositiveInteger(record.page, 1),
    pageSize: normalizePageSize(record.pageSize, 20),
  }
}

export function normalizeEnglishArticleGenerateInput(input: unknown): EnglishArticleGenerateInput {
  if (!isRecord(input)) {
    throw new Error('文章生成数据格式不正确。')
  }

  return {
    topic: normalizeTopic(input.topic),
    selectedDates: normalizeDateList(input.selectedDates),
    length: normalizeArticleLength(input.length),
    preferShiftedMeaning: normalizeBoolean(input.preferShiftedMeaning),
    preferPolysemy: normalizeBoolean(input.preferPolysemy),
  }
}

export function normalizeEnglishArticleSaveInput(input: unknown): EnglishArticleSaveInput {
  if (!isRecord(input)) {
    throw new Error('文章收藏数据格式不正确。')
  }

  return {
    topic: normalizeTopic(input.topic),
    englishContent: readRequiredString(input.englishContent, '英文正文不能为空。'),
    chineseContent: readRequiredString(input.chineseContent, '中文正文不能为空。'),
    selectedWords: normalizeWordList(input.selectedWords, '至少保留一个生词。'),
    selectedDates: normalizeDateList(input.selectedDates),
  }
}

export function normalizeEnglishArticleQuery(input: unknown): EnglishArticleQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
    date: normalizeDate(record.date),
    page: normalizePositiveInteger(record.page, 1),
    pageSize: normalizePageSize(record.pageSize, 8),
  }
}

export function normalizeEnglishReviewSessionQuery(input: unknown): EnglishReviewSessionQuery {
  const record = isRecord(input) ? input : {}

  return {
    newCount: normalizeReviewNewCount(record.newCount, 20),
  }
}

export function normalizeEnglishReviewFeedbackInput(input: unknown): EnglishReviewFeedbackInput {
  if (!isRecord(input)) {
    throw new Error('背诵反馈数据格式不正确。')
  }

  return {
    word: normalizeWord(input.word),
    rating: normalizeReviewRating(input.rating),
    autoAddToNotebook: Boolean(input.autoAddToNotebook),
  }
}

export function normalizeEnglishDictationSessionInput(input: unknown): EnglishDictationSessionInput {
  if (!isRecord(input)) {
    throw new Error('默写数据格式不正确。')
  }

  return {
    selectedDates: normalizeDateList(input.selectedDates),
  }
}

function normalizeWord(value: unknown) {
  if (typeof value !== 'string') {
    throw new Error('单词不能为空。')
  }

  const normalized = value.trim().toLowerCase()

  if (!normalized) {
    throw new Error('单词不能为空。')
  }

  return normalized
}

function normalizeKeyword(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  return value.trim().toLowerCase()
}

function normalizeDate(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return ''
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error('日期格式必须是 YYYY-MM-DD。')
  }

  return trimmed
}

function normalizeDateList(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error('至少选择一个日期。')
  }

  const dates = Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => normalizeDate(item))
        .filter(Boolean),
    ),
  )

  if (dates.length === 0) {
    throw new Error('至少选择一个日期。')
  }

  return dates
}

function normalizeWordList(value: unknown, message: string) {
  if (!Array.isArray(value)) {
    throw new Error(message)
  }

  const words = Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  )

  if (words.length === 0) {
    throw new Error(message)
  }

  return words
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  const parsed = Number(value)

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback
  }

  return parsed
}

function normalizePageSize(value: unknown, fallback: number) {
  const pageSize = normalizePositiveInteger(value, fallback)

  return Math.min(pageSize, 100)
}

function normalizeReviewNewCount(value: unknown, fallback: number) {
  const count = normalizePositiveInteger(value, fallback)

  return Math.min(count, 100)
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string') {
    throw new Error(message)
  }

  const trimmed = value.trim()

  if (!trimmed) {
    throw new Error(message)
  }

  return trimmed
}

function normalizeTopic(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return ''
  }

  return trimmed
}

function normalizeArticleLength(value: unknown): 'short' | 'medium' | 'long' {
  if (value === 'short' || value === 'medium' || value === 'long') {
    return value
  }

  throw new Error('文章篇幅必须是 short、medium 或 long。')
}

function normalizeReviewRating(value: unknown) {
  if (value === 'recognized' || value === 'vague' || value === 'forgot') {
    return value
  }

  throw new Error('背诵反馈类型无效。')
}

function normalizeBoolean(value: unknown) {
  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()

    if (normalized === 'true' || normalized === '1') {
      return true
    }

    if (normalized === 'false' || normalized === '0' || normalized === '') {
      return false
    }
  }

  return false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
