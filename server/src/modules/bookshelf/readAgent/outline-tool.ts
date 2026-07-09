// 这个文件用于提供当前 PDF 书籍的目录查看工具。
import { tool } from 'ai'
import { z } from 'zod'

import { normalizeCoverOffset, toReaderPage, toReaderPageCount } from './page-mapping'
import type { ReadAgentOutlineNode } from './types'

const inputSchema = z.object({})

export function createReadBookOutlineTool(input: {
  outlineItems: ReadAgentOutlineNode[]
  pageCount: number
  coverOffset: number
}) {
  return tool({
    description: [
      '查看当前 PDF 书籍的目录，返回和用户界面一致的章节标题与页码。',
      '当需要了解全书结构、定位章节页码、判断章节范围时使用。',
    ].join(''),
    inputSchema,
    execute: async () => {
      const coverOffset = normalizeCoverOffset(input.coverOffset)

      return {
        pageCount: toReaderPageCount(input.pageCount, coverOffset),
        outline: formatOutlineItems(input.outlineItems, coverOffset),
      }
    },
  })
}

export const readBookOutlineToolDefinition = {
  name: 'read_book_outline_tool',
  displayName: '查看目录',
  description: '查看当前 PDF 书籍目录，返回和阅读器界面一致的章节标题与页码。',
}

function formatOutlineItems(items: ReadAgentOutlineNode[], coverOffset: number) {
  return items
    .flatMap((item) => formatOutlineNode(item, coverOffset, 0))
    .join('\n')
}

function formatOutlineNode(item: ReadAgentOutlineNode, coverOffset: number, depth: number): string[] {
  const displayPage = typeof item.pageNumber === 'number'
    ? toReaderPage(item.pageNumber, coverOffset)
    : null
  const line = `${'  '.repeat(depth)}${item.label}${displayPage == null ? '' : `  ${displayPage}`}`

  return [
    line,
    ...item.children.flatMap((child) => formatOutlineNode(child, coverOffset, depth + 1)),
  ]
}
