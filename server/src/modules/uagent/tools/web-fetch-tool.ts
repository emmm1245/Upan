// 这个文件用于提供基于 Tavily Extract 的网页正文读取工具。
import { tool } from 'ai'
import { tavily } from '@tavily/core'
import { z } from 'zod'

import type { UAgentToolDefinition } from './types'

const inputSchema = z.object({
  url: z.string().url(),
})

export function createWebFetchTool(input: {
  tavilyApiKey: string
}) {
  const client = tavily({
    apiKey: input.tavilyApiKey,
  })

  return tool({
    description: [
      '读取指定网页的正文内容。',
      '当搜索摘要不够，或用户明确要求阅读某个链接时使用。',
      '拿到正文后直接继续整理结果，不要停在“已读取网页”的说明上。',
    ].join(''),
    inputSchema,
    execute: async ({ url }) => {
      const response = await client.extract([url], {
        extractDepth: 'advanced',
        format: 'markdown',
      })

      const match = response.results.find((item) => item.url === url) ?? response.results[0]

      if (!match) {
        const failed = response.failedResults.find((item) => item.url === url)

        throw new Error(failed?.error || '网页正文提取失败。')
      }

      return {
        url: match.url,
        title: match.title ?? '',
        content: match.rawContent,
      }
    },
  })
}

export const webFetchToolDefinition = {
  name: 'web_fetch_tool',
  displayName: '网页正文',
  description: '读取指定网页的正文内容。',
  policies: [
    '当用户给出具体链接，或搜索结果不足以支撑结论时，使用 web_fetch_tool 读取正文。',
  ],
  createTool: (context) => createWebFetchTool({
    tavilyApiKey: context.tavilyApiKey,
  }),
} satisfies UAgentToolDefinition
