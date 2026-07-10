// 这个文件用于生成书架 PDF 页面复制所需的 Markdown 内容。
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'
import { getBookshelfMineruJob } from './mineru-repository'
import { omitMineruImagePlaceholders } from './readAgent/image-placeholders'
import {
  COVER_OFFSET_PAGE_CONTENT,
  normalizeCoverOffset,
  toReaderPage,
  toRealPage,
} from './readAgent/page-mapping'
import type { MineruPagesJson } from './readAgent/types'

export function buildBookshelfPagesMarkdown(input: {
  bookId: string
  currentPage: number
  coverOffset: number
  includeNearby: boolean
}) {
  const coverOffset = normalizeCoverOffset(input.coverOffset)
  const readerPage = toReaderPage(input.currentPage, coverOffset)
  const readerPages = input.includeNearby
    ? [readerPage - 1, readerPage, readerPage + 1]
    : [readerPage]
  return buildBookshelfReaderPagesMarkdown({
    bookId: input.bookId,
    coverOffset,
    readerPages,
    currentReaderPage: readerPage,
  })
}

export function buildBookshelfPageRangeMarkdown(input: {
  bookId: string
  startPage: number
  endPage: number
  coverOffset: number
}) {
  const coverOffset = normalizeCoverOffset(input.coverOffset)
  const startReaderPage = coverOffset > 0 ? input.startPage : toReaderPage(input.startPage, coverOffset)
  const endReaderPage = coverOffset > 0 ? input.endPage : toReaderPage(input.endPage, coverOffset)
  const readerPages = Array.from(
    { length: endReaderPage - startReaderPage + 1 },
    (_, index) => startReaderPage + index,
  )

  return buildBookshelfReaderPagesMarkdown({
    bookId: input.bookId,
    coverOffset,
    readerPages,
    currentReaderPage: null,
  })
}

export function hasBookshelfPagesMarkdown(bookId: string) {
  try {
    readBookshelfMineruPagesJson(bookId)
    return true
  } catch {
    return false
  }
}

function buildBookshelfReaderPagesMarkdown(input: {
  bookId: string
  coverOffset: number
  readerPages: number[]
  currentReaderPage: number | null
}) {
  const pagesJson = readBookshelfMineruPagesJson(input.bookId)
  const pageMap = new Map(pagesJson.pages.map((page) => [page.page, page.content]))
  const pages = Array.from(new Set(input.readerPages))
    .filter((page) => page >= 0)
    .map((page) => {
      const content = readPageContent({
        page,
        coverOffset: input.coverOffset,
        pageCount: pagesJson.pageCount,
        pageMap,
      })

      return content
        ? {
            page,
            current: page === input.currentReaderPage,
            content,
          }
        : null
    })
    .filter((page): page is { page: number; current: boolean; content: string } => Boolean(page))

  if (pages.length === 0) {
    throw new Error('当前页没有可复制的 Markdown 内容。')
  }

  return {
    pages,
    markdown: pages
      .map((page) => {
        const title = page.current ? `# 第 ${page.page} 页（当前页）` : `# 第 ${page.page} 页`
        return `${title}\n\n${page.content}`
      })
      .join('\n\n'),
  }
}

function readBookshelfMineruPagesJson(bookId: string): MineruPagesJson {
  const job = getBookshelfMineruJob(bookId)
  const pagesJsonPath = job?.pagesJsonPath ?? path.join(getBookMineruDir(bookId), 'pages.json')

  if (!job || job.state !== 'done' || !fs.existsSync(pagesJsonPath)) {
    throw new Error('PDF 还没有完成 MinerU 解析，请先在书架总览页完成解析。')
  }

  return JSON.parse(fs.readFileSync(pagesJsonPath, 'utf-8')) as MineruPagesJson
}

function readPageContent(input: {
  page: number
  coverOffset: number
  pageCount: number
  pageMap: Map<number, string>
}) {
  if (input.page === 0) {
    return input.coverOffset > 0 ? COVER_OFFSET_PAGE_CONTENT : ''
  }

  const realPage = toRealPage(input.page, input.coverOffset)
  if (realPage > input.pageCount) {
    return ''
  }

  return omitMineruImagePlaceholders(input.pageMap.get(realPage)?.trim() ?? '')
}

function getBookMineruDir(bookId: string) {
  return path.join(getRuntimePaths().bookshelfMineruDir, bookId)
}
