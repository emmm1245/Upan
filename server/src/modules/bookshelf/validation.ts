// 这个文件用于处理书架模块的输入清洗和校验。
export type BookshelfBookCreateInput = {
  name: string
  pageCount: number
}

export type BookshelfBookRenameInput = {
  name: string
}

export type BookshelfBookReadingUpdateInput = {
  currentPage?: number
  coverOffset?: number
  answerPage?: number | null
  preferCorrectedPageJump?: boolean
}

export function normalizeBookshelfBookCreateInput(input: {
  name: unknown
  pageCount: unknown
}): BookshelfBookCreateInput {
  return {
    name: readRequiredString(input.name, '书名不能为空。'),
    pageCount: normalizePositiveInteger(input.pageCount, 'PDF 页数无效。'),
  }
}

export function normalizeBookshelfBookRenameInput(input: unknown): BookshelfBookRenameInput {
  if (!isRecord(input)) {
    throw new Error('书籍更新数据格式不正确。')
  }

  return {
    name: readRequiredString(input.name, '书名不能为空。'),
  }
}

export function normalizeBookshelfBookReadingUpdateInput(input: unknown): BookshelfBookReadingUpdateInput {
  if (!isRecord(input)) {
    throw new Error('阅读设置数据格式不正确。')
  }

  const output: BookshelfBookReadingUpdateInput = {}

  if (input.currentPage != null) {
    const currentPage = tryNormalizePositiveInteger(input.currentPage)

    if (currentPage != null) {
      output.currentPage = currentPage
    }
  }

  if (input.coverOffset != null) {
    const coverOffset = tryNormalizeNonNegativeInteger(input.coverOffset)

    if (coverOffset != null) {
      output.coverOffset = coverOffset
    }
  }

  if (input.answerPage === null || input.answerPage === '' || isEmptyNumber(input.answerPage)) {
    output.answerPage = null
  } else if (input.answerPage != null) {
    const answerPage = tryNormalizePositiveInteger(input.answerPage)

    output.answerPage = answerPage ?? null
  }

  if (input.preferCorrectedPageJump != null) {
    output.preferCorrectedPageJump = normalizeBoolean(input.preferCorrectedPageJump)
  }

  return output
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

function normalizePositiveInteger(value: unknown, message: string) {
  const numberValue = typeof value === 'string' ? Number.parseInt(value, 10) : value

  if (typeof numberValue !== 'number' || !Number.isInteger(numberValue) || numberValue < 1) {
    throw new Error(message)
  }

  return numberValue
}

function normalizeNonNegativeInteger(value: unknown, message: string) {
  const numberValue = typeof value === 'string' ? Number.parseInt(value, 10) : value

  if (typeof numberValue !== 'number' || !Number.isInteger(numberValue) || numberValue < 0) {
    throw new Error(message)
  }

  return numberValue
}

function tryNormalizePositiveInteger(value: unknown) {
  try {
    return normalizePositiveInteger(value, '')
  } catch {
    return null
  }
}

function tryNormalizeNonNegativeInteger(value: unknown) {
  try {
    return normalizeNonNegativeInteger(value, '')
  } catch {
    return null
  }
}

function isEmptyNumber(value: unknown) {
  return typeof value === 'number' && !Number.isFinite(value)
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
