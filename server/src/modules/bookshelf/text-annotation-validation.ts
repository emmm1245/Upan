// 这个文件用于清洗和校验 PDF 文字批注的查询与保存输入。
export const BOOKSHELF_TEXT_ANNOTATION_FONT_SIZES = ['small', 'medium', 'large'] as const
export const BOOKSHELF_TEXT_ANNOTATION_COLORS = ['black', 'red', 'blue'] as const

export type BookshelfTextAnnotationFontSize = typeof BOOKSHELF_TEXT_ANNOTATION_FONT_SIZES[number]
export type BookshelfTextAnnotationColor = typeof BOOKSHELF_TEXT_ANNOTATION_COLORS[number]

export type BookshelfTextAnnotationUpsertInput = {
  pageNumber: number
  xRatio: number
  yRatio: number
  content: string
  fontSize: BookshelfTextAnnotationFontSize
  color: BookshelfTextAnnotationColor
}

const MAX_QUERY_PAGES = 12
const MAX_CONTENT_LENGTH = 1000

export function normalizeBookshelfTextAnnotationPages(value: unknown, pageCount: number) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('请指定要读取批注的页码。')
  }

  const pages = Array.from(new Set(
    value.split(',').map((item) => Number(item.trim())),
  ))

  if (
    pages.length === 0
    || pages.length > MAX_QUERY_PAGES
    || pages.some((page) => !Number.isInteger(page) || page < 1 || page > pageCount)
  ) {
    throw new Error('批注页码范围无效。')
  }

  return pages.sort((left, right) => left - right)
}

export function normalizeBookshelfTextAnnotationId(value: unknown) {
  if (typeof value !== 'string') {
    throw new Error('批注标识无效。')
  }

  const id = value.trim()
  if (!id || id.length > 100) {
    throw new Error('批注标识无效。')
  }

  return id
}

export function normalizeBookshelfTextAnnotationUpsertInput(
  input: unknown,
  pageCount: number,
): BookshelfTextAnnotationUpsertInput {
  if (!isRecord(input)) {
    throw new Error('文字批注数据格式不正确。')
  }

  const pageNumber = Number(input.pageNumber)
  const xRatio = Number(input.xRatio)
  const yRatio = Number(input.yRatio)
  const content = typeof input.content === 'string' ? input.content.trim() : ''

  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount) {
    throw new Error('文字批注页码无效。')
  }
  if (!Number.isFinite(xRatio) || xRatio < 0 || xRatio > 1 || !Number.isFinite(yRatio) || yRatio < 0 || yRatio > 1) {
    throw new Error('文字批注位置无效。')
  }
  if (!content) {
    throw new Error('文字批注内容不能为空。')
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new Error(`文字批注不能超过 ${MAX_CONTENT_LENGTH} 个字符。`)
  }
  if (!isFontSize(input.fontSize)) {
    throw new Error('文字批注字号无效。')
  }
  if (!isColor(input.color)) {
    throw new Error('文字批注颜色无效。')
  }

  return {
    pageNumber,
    xRatio,
    yRatio,
    content,
    fontSize: input.fontSize,
    color: input.color,
  }
}

function isFontSize(value: unknown): value is BookshelfTextAnnotationFontSize {
  return typeof value === 'string' && BOOKSHELF_TEXT_ANNOTATION_FONT_SIZES.includes(value as BookshelfTextAnnotationFontSize)
}

function isColor(value: unknown): value is BookshelfTextAnnotationColor {
  return typeof value === 'string' && BOOKSHELF_TEXT_ANNOTATION_COLORS.includes(value as BookshelfTextAnnotationColor)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
