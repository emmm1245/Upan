// 这个文件用于处理数学模块的输入清洗和校验。
export type MathTagInput = {
  name: string
}

export type MathTagQuery = {
  keyword: string
}

export type MathMistakeInput = {
  contentMd: string
  answerMd: string
  pitfallMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}

export type MathPointInput = {
  contentMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}

export type MathItemQuery = {
  keyword: string
  tagIds: string[]
  dateRangeStart: string
  dateRangeEnd: string
  page: number
  pageSize: number
  includeFavorites?: boolean
}

export type MathMistakeUpdateInput = {
  contentMd: string
  answerMd: string
  pitfallMd: string
  recordedAt: string
}

export type MathPointUpdateInput = {
  contentMd: string
  recordedAt: string
}

export type MathGeneratedFavoriteUpdateInput = {
  contentMd: string
  answerMd: string
}

export type MathPracticePickInput = {
  tagIds: string[]
}

export type MathPracticeReviewInput = {
  itemId: string
  rating: 'again' | 'hard' | 'good'
}

export type MathPracticeAiGenerateInput = {
  mode: 'point' | 'mistake'
  tagIds: string[]
  dateRangeStart: string
  dateRangeEnd: string
}

export type MathAiFavoriteInput = {
  contentMd: string
  answerMd: string
  tagIds: string[]
}

export function normalizeMathTagInput(input: unknown): MathTagInput {
  if (!isRecord(input)) {
    throw new Error('标签数据格式不正确。')
  }

  return {
    name: readRequiredString(input.name, '标签名称不能为空。'),
  }
}

export function normalizeMathTagQuery(input: unknown): MathTagQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
  }
}

export function normalizeMathMistakeInput(input: unknown): MathMistakeInput {
  if (!isRecord(input)) {
    throw new Error('错题数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。'),
    answerMd: readOptionalString(input.answerMd),
    pitfallMd: readOptionalString(input.pitfallMd),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
    tagIds: normalizeTagIdList(input.tagIds),
    useAiTags: Boolean(input.useAiTags),
  }
}

export function normalizeMathPointInput(input: unknown): MathPointInput {
  if (!isRecord(input)) {
    throw new Error('知识点数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '知识点正文不能为空。'),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
    tagIds: normalizeTagIdList(input.tagIds),
    useAiTags: Boolean(input.useAiTags),
  }
}

export function normalizeMathItemQuery(input: unknown): MathItemQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
    tagIds: normalizeTagIdList(record.tagIds),
    dateRangeStart: readOptionalDateTimeString(record.dateRangeStart),
    dateRangeEnd: readOptionalDateTimeString(record.dateRangeEnd),
    page: normalizePositiveInteger(record.page, 1),
    pageSize: normalizePageSize(record.pageSize, 10),
    includeFavorites: normalizeBoolean(record.includeFavorites),
  }
}

export function normalizeMathMistakeUpdateInput(input: unknown): MathMistakeUpdateInput {
  if (!isRecord(input)) {
    throw new Error('错题更新数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。'),
    answerMd: readOptionalString(input.answerMd),
    pitfallMd: readOptionalString(input.pitfallMd),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
  }
}

export function normalizeMathPointUpdateInput(input: unknown): MathPointUpdateInput {
  if (!isRecord(input)) {
    throw new Error('知识点更新数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '知识点正文不能为空。'),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
  }
}

export function normalizeMathGeneratedFavoriteUpdateInput(input: unknown): MathGeneratedFavoriteUpdateInput {
  if (!isRecord(input)) {
    throw new Error('AI 收藏题更新数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。'),
    answerMd: readRequiredString(input.answerMd, '答案不能为空。'),
  }
}

export function normalizeMathPracticePickInput(input: unknown): MathPracticePickInput {
  if (!isRecord(input)) {
    throw new Error('抽题数据格式不正确。')
  }

  return {
    tagIds: normalizeTagIdList(input.tagIds),
  }
}

export function normalizeMathPracticeReviewInput(input: unknown): MathPracticeReviewInput {
  if (!isRecord(input)) {
    throw new Error('复习反馈数据格式不正确。')
  }

  const itemId = readRequiredString(input.itemId, '题目 id 不能为空。')
  const rating = normalizeRating(input.rating)

  return {
    itemId,
    rating,
  }
}

export function normalizeMathPracticeAiGenerateInput(input: unknown): MathPracticeAiGenerateInput {
  if (!isRecord(input)) {
    throw new Error('AI 出题数据格式不正确。')
  }

  const mode = normalizePracticeMode(input.mode)

  return {
    mode,
    tagIds: normalizeTagIdList(input.tagIds),
    dateRangeStart: readOptionalDateTimeString(input.dateRangeStart),
    dateRangeEnd: readOptionalDateTimeString(input.dateRangeEnd),
  }
}

export function normalizeMathAiFavoriteInput(input: unknown): MathAiFavoriteInput {
  if (!isRecord(input)) {
    throw new Error('AI 题收藏数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。'),
    answerMd: readRequiredString(input.answerMd, '答案不能为空。'),
    tagIds: normalizeTagIdList(input.tagIds),
  }
}

function normalizeKeyword(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  return value.trim()
}

function normalizeTagIdList(value: unknown) {
  if (value == null) {
    return []
  }

  if (!Array.isArray(value)) {
    throw new Error('标签列表格式不正确。')
  }

  const tagIds = Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  )

  if (tagIds.length > 3) {
    throw new Error('一个题目最多只能选择 3 个标签。')
  }

  return tagIds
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

function readOptionalString(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  return value.trim()
}

function normalizeBoolean(value: unknown) {
  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'string') {
    return value === 'true'
  }

  return false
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

function readRequiredDateTimeString(value: unknown, message: string) {
  const text = readRequiredString(value, message)

  if (Number.isNaN(Date.parse(text))) {
    throw new Error('记录时间格式不正确。')
  }

  return text
}

function readOptionalDateTimeString(value: unknown) {
  if (typeof value !== 'string') {
    return ''
  }

  const trimmed = value.trim()

  if (!trimmed) {
    return ''
  }

  if (Number.isNaN(Date.parse(trimmed))) {
    throw new Error('时间范围格式不正确。')
  }

  return trimmed
}

function normalizeRating(value: unknown): MathPracticeReviewInput['rating'] {
  if (value === 'again' || value === 'hard' || value === 'good') {
    return value
  }

  throw new Error('复习反馈无效。')
}

function normalizePracticeMode(value: unknown): MathPracticeAiGenerateInput['mode'] {
  if (value === 'point' || value === 'mistake') {
    return value
  }

  throw new Error('AI 出题来源无效。')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
