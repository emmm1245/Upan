// 这个文件用于注册 PDF 阅读助手可调用的工具。
import type { ToolSet } from 'ai'

import { createWebFetchTool } from '../../uagent/tools/web-fetch-tool'
import { createWebSearchTool } from '../../uagent/tools/web-search-tool'
import { bookSearchToolDefinition, createBookSearchTool } from './book-search-tool'
import { createReadBookOutlineTool, readBookOutlineToolDefinition } from './outline-tool'
import { createReadBookPagesTool, readBookPagesToolDefinition } from './read-pages-tool'
import type { MineruPagesJson, ReadAgentOutlineNode } from './types'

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
  outlineItems: ReadAgentOutlineNode[]
}

type ReadAgentToolDefinition = ReadAgentToolMeta & {
  createTool: (context: ReadAgentToolContext) => ToolSet[string]
}

const readAgentBaseToolMetas: ReadAgentToolMeta[] = [
  bookSearchToolDefinition,
  readBookPagesToolDefinition,
]

const webSearchToolMeta = {
  name: 'web_search_tool',
  displayName: '联网搜索',
  description: '搜索公开网页与最新资料。',
} satisfies ReadAgentToolMeta

const webFetchToolMeta = {
  name: 'web_fetch_tool',
  displayName: '网页正文',
  description: '读取指定网页的正文内容。',
} satisfies ReadAgentToolMeta

const readAgentWebToolMetas: ReadAgentToolMeta[] = [
  webSearchToolMeta,
  webFetchToolMeta,
]

function getReadAgentToolDefinitions(context: ReadAgentToolContext): ReadAgentToolDefinition[] {
  const definitions: ReadAgentToolDefinition[] = [
    {
      ...bookSearchToolDefinition,
      createTool: (toolContext) => createBookSearchTool({
        pagesJson: toolContext.pagesJson,
        currentPage: toolContext.currentPage,
        coverOffset: toolContext.coverOffset,
      }),
    },
    {
      ...readBookPagesToolDefinition,
      createTool: (toolContext) => createReadBookPagesTool({
        pagesJson: toolContext.pagesJson,
        coverOffset: toolContext.coverOffset,
      }),
    },
  ]

  if (context.outlineItems.length > 0) {
    definitions.push({
      ...readBookOutlineToolDefinition,
      createTool: (toolContext) => createReadBookOutlineTool({
        outlineItems: toolContext.outlineItems,
        pageCount: toolContext.pagesJson.pageCount,
        coverOffset: toolContext.coverOffset,
      }),
    })
  }

  if (context.tavilyApiKey) {
    definitions.push(
      {
        ...webSearchToolMeta,
        createTool: (toolContext) => createWebSearchTool({
          tavilyApiKey: toolContext.tavilyApiKey,
        }),
      },
      {
        ...webFetchToolMeta,
        createTool: (toolContext) => createWebFetchTool({
          tavilyApiKey: toolContext.tavilyApiKey,
        }),
      },
    )
  }

  return definitions
}

export function getReadAgentTools(context: ReadAgentToolContext): ToolSet {
  return Object.fromEntries(
    getReadAgentToolDefinitions(context).map((definition) => [definition.name, definition.createTool(context)]),
  ) as ToolSet
}

export function listReadAgentToolMetas(context: ReadAgentToolContext): ReadAgentToolMeta[] {
  return getReadAgentToolDefinitions(context).map((definition) => ({
    name: definition.name,
    displayName: definition.displayName,
    description: definition.description,
  }))
}

export function listReadAgentRuntimeToolMetas(input: { tavilyApiKey: string }): ReadAgentToolMeta[] {
  return [
    ...readAgentBaseToolMetas,
    ...(input.tavilyApiKey ? readAgentWebToolMetas : []),
  ]
}
