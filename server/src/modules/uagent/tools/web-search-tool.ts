// 这个文件用于提供基于 Tavily 的联网搜索工具。
import { tool } from 'ai'
import { tavily } from '@tavily/core'
import { z } from 'zod'

import type { UAgentToolDefinition } from './types'

const inputSchema = z.object({
  query: z.string().trim().min(2).max(200),
  maxResults: z.number().int().min(1).max(8).optional(),
  topic: z.enum(['general', 'news']).optional(),
})

export function createWebSearchTool(input: {
  tavilyApiKey: string
}) {
  const client = tavily({
    apiKey: input.tavilyApiKey,
  })

  return tool({
    description: [
      '联网搜索最新资料、概念解释、背景信息和公开网页内容。',
      '当问题需要外部信息，且本地工具不足时使用。',
      '搜索后直接继续推进任务，不要停在“已完成搜索”的说明上。',
    ].join(''),
    inputSchema,
    execute: async ({ query, maxResults, topic }) => {
      const response = await client.search(query, {
        maxResults: maxResults ?? 5,
        topic: topic ?? 'general',
        searchDepth: 'advanced',
        includeAnswer: 'basic',
        includeRawContent: false,
      })

      return {
        query: response.query,
        answer: response.answer ?? '',
        responseTime: response.responseTime,
        results: response.results.map((item) => ({
          title: item.title,
          url: item.url,
          content: item.content,
          score: item.score,
        })),
      }
    },
  })
}

export const webSearchToolDefinition = {
  name: 'web_search_tool',
  displayName: '联网搜索',
  description: '搜索公开网页与最新资料。',
  policies: [
    '你具备联网搜索能力。',
    '当问题依赖最新资料、外部事实或公开网页信息时，使用 web_search_tool 获取依据。',
    '使用联网结果回答时，应基于检索到的内容组织答案，不要把搜索过程本身当作结果。',
  ],
  createTool: (context) => createWebSearchTool({
    tavilyApiKey: context.tavilyApiKey,
  }),
} satisfies UAgentToolDefinition
