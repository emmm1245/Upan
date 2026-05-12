// 这个文件用于统一 PDF 阅读助手内部的真实页码与 AI 可见页码映射。
export function normalizeCoverOffset(coverOffset: number) {
  return Math.max(0, Math.trunc(coverOffset))
}

export function toReaderPage(realPage: number, coverOffset: number) {
  return Math.max(0, realPage - normalizeCoverOffset(coverOffset))
}

export function toRealPage(readerPage: number, coverOffset: number) {
  return readerPage + normalizeCoverOffset(coverOffset)
}

export function toReaderPageCount(realPageCount: number, coverOffset: number) {
  return Math.max(0, realPageCount - normalizeCoverOffset(coverOffset))
}

export const COVER_OFFSET_PAGE_CONTENT = '书籍无关信息内容'
