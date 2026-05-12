// 这个文件用于注册 PDF 阅读助手可调用的工具。
import type { ToolSet } from 'ai'

import { createWebFetchTool } from '../../uagent/tools/web-fetch-tool'
import { createWebSearchTool } from '../../uagent/tools/web-search-tool'
import { bookSearchToolDefinition, createBookSearchTool } from './book-search-tool'
import { createReadBookPagesTool, readBookPagesToolDefinition } from './read-pages-tool'
import type { MineruPagesJson } from './types'

export type ReadAgentToolMeta = {
  name: string
  displayName: string
  description: string
}

export type ReadAgentToolContext = {
  tavilyApiKey: string
  pagesJson: MineruPagesJson
  currentPage: number
  coverOffset: number
}

export const readAgentToolMetas: ReadAgentToolMeta[] = [
  bookSearchToolDefinition,
  readBookPagesToolDefinition,
  {
    name: 'web_search_tool',
    displayName: '联网搜索',
    description: '搜索公开网页与最新资料。',
  },
  {
    name: 'web_fetch_tool',
    displayName: '网页正文',
    description: '读取指定网页的正文内容。',
  },
]

export function getReadAgentTools(context: ReadAgentToolContext): ToolSet {
  return {
    book_search_tool: createBookSearchTool({
      pagesJson: context.pagesJson,
      currentPage: context.currentPage,
      coverOffset: context.coverOffset,
    }),
    read_book_pages_tool: createReadBookPagesTool({
      pagesJson: context.pagesJson,
      coverOffset: context.coverOffset,
    }),
    web_search_tool: createWebSearchTool({
      tavilyApiKey: context.tavilyApiKey,
    }),
    web_fetch_tool: createWebFetchTool({
      tavilyApiKey: context.tavilyApiKey,
    }),
  }
}
