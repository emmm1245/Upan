// 这个文件用于提供当前 PDF 书籍的按页完整内容读取工具。
import { tool } from 'ai'
import { z } from 'zod'

import { omitMineruImagePlaceholders } from './image-placeholders'
import {
  COVER_OFFSET_PAGE_CONTENT,
  normalizeCoverOffset,
  toReaderPageCount,
  toRealPage,
} from './page-mapping'
import type { MineruPagesJson } from './types'

const inputSchema = z.object({
  pages: z.array(z.number().int().min(0)).min(1).max(5),
})

export function createReadBookPagesTool(input: {
  pagesJson: MineruPagesJson
  coverOffset: number
}) {
  return tool({
    description: [
      '读取当前书籍资料指定页码的完整解析内容，页码使用当前提示词显示的页码。',
      '当书内搜索返回候选页，或用户明确要求查看某页内容时使用。',
      '一次最多读取 5 页；需要更多页时分批读取。',
    ].join(''),
    inputSchema,
    execute: async ({ pages }) => {
      const pageMap = new Map(input.pagesJson.pages.map((page) => [page.page, page.content]))
      const coverOffset = normalizeCoverOffset(input.coverOffset)
      const uniquePages = Array.from(new Set(pages)).sort((left, right) => left - right)

      return {
        pageCount: toReaderPageCount(input.pagesJson.pageCount, coverOffset),
        pages: uniquePages.map((page) => {
          if (page === 0) {
            return {
              page: 0,
              found: coverOffset > 0,
              content: coverOffset > 0 ? COVER_OFFSET_PAGE_CONTENT : '',
            }
          }

          const realPage = toRealPage(page, coverOffset)
          const content = pageMap.get(realPage)?.trim() ?? ''

          return {
            page,
            found: realPage <= input.pagesJson.pageCount && Boolean(content),
            content: omitMineruImagePlaceholders(content),
          }
        }),
      }
    },
  })
}

export const readBookPagesToolDefinition = {
  name: 'read_book_pages_tool',
  displayName: '读取页码',
  description: '读取当前 PDF 书籍指定页码的完整解析内容。',
}
