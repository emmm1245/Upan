// 这个文件用于处理通用模块的输入清洗和校验。
export type GenericModuleInput = {
  name: string
}

export type GenericTagInput = {
  name: string
}

export type GenericTagQuery = {
  keyword: string
}

export type GenericMistakeInput = {
  contentMd: string
  answerMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}

export type GenericPointInput = {
  contentMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}

export type GenericItemQuery = {
  keyword: string
  tagIds: string[]
  dateRangeStart: string
  dateRangeEnd: string
  page: number
  pageSize: number
}

export type GenericMistakeUpdateInput = {
  contentMd: string
  answerMd: string
  recordedAt: string
}

export type GenericPointUpdateInput = {
  contentMd: string
  recordedAt: string
}

export type GenericTagSuggestionInput = {
  type: 'point' | 'mistake'
  contentMd: string
  answerMd: string
}

export function normalizeGenericModuleInput(input: unknown): GenericModuleInput {
  if (!isRecord(input)) {
    throw new Error('模块数据格式不正确。')
  }

  return {
    name: readRequiredString(input.name, '模块名称不能为空。', 24),
  }
}

export function normalizeGenericTagInput(input: unknown): GenericTagInput {
  if (!isRecord(input)) {
    throw new Error('标签数据格式不正确。')
  }

  return {
    name: readRequiredString(input.name, '标签名称不能为空。', 24),
  }
}

export function normalizeGenericTagQuery(input: unknown): GenericTagQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
  }
}

export function normalizeGenericMistakeInput(input: unknown): GenericMistakeInput {
  if (!isRecord(input)) {
    throw new Error('错题数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。', 20000),
    answerMd: readOptionalString(input.answerMd, 20000),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
    tagIds: normalizeTagIdList(input.tagIds),
    useAiTags: Boolean(input.useAiTags),
  }
}

export function normalizeGenericPointInput(input: unknown): GenericPointInput {
  if (!isRecord(input)) {
    throw new Error('知识点数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '知识点正文不能为空。', 20000),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
    tagIds: normalizeTagIdList(input.tagIds),
    useAiTags: Boolean(input.useAiTags),
  }
}

export function normalizeGenericItemQuery(input: unknown): GenericItemQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: normalizeKeyword(record.keyword),
    tagIds: normalizeTagIdList(record.tagIds),
    dateRangeStart: readOptionalDateTimeString(record.dateRangeStart),
    dateRangeEnd: readOptionalDateTimeString(record.dateRangeEnd),
    page: normalizePositiveInteger(record.page, 1),
    pageSize: normalizePageSize(record.pageSize, 10),
  }
}

export function normalizeGenericMistakeUpdateInput(input: unknown): GenericMistakeUpdateInput {
  if (!isRecord(input)) {
    throw new Error('错题更新数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '题目正文不能为空。', 20000),
    answerMd: readOptionalString(input.answerMd, 20000),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
  }
}

export function normalizeGenericPointUpdateInput(input: unknown): GenericPointUpdateInput {
  if (!isRecord(input)) {
    throw new Error('知识点更新数据格式不正确。')
  }

  return {
    contentMd: readRequiredString(input.contentMd, '知识点正文不能为空。', 20000),
    recordedAt: readRequiredDateTimeString(input.recordedAt, '记录时间不能为空。'),
  }
}

export function normalizeGenericTagSuggestionInput(input: unknown): GenericTagSuggestionInput {
  if (!isRecord(input)) {
    throw new Error('标签推荐数据格式不正确。')
  }

  const type = input.type === 'point' || input.type === 'mistake' ? input.type : null

  if (!type) {
    throw new Error('标签推荐类型无效。')
  }

  return {
    type,
    contentMd: readRequiredString(input.contentMd, '内容不能为空。', 20000),
    answerMd: readOptionalString(input.answerMd, 20000),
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
    throw new Error('一个条目最多只能选择 3 个标签。')
  }

  return tagIds
}

function readRequiredString(value: unknown, message: string, maxLength: number) {
  if (typeof value !== 'string') {
    throw new Error(message)
  }

  const trimmed = value.trim()

  if (!trimmed) {
    throw new Error(message)
  }

  if (trimmed.length > maxLength) {
    throw new Error(`内容不能超过 ${maxLength} 个字符。`)
  }

  return trimmed
}

function readOptionalString(value: unknown, maxLength: number) {
  if (typeof value !== 'string') {
    return ''
  }

  const trimmed = value.trim()

  if (trimmed.length > maxLength) {
    throw new Error(`内容不能超过 ${maxLength} 个字符。`)
  }

  return trimmed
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
  const text = readRequiredString(value, message, 80)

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
