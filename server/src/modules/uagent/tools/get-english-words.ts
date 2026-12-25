// 这个文件用于提供 UAgent 查询英语生词记录与统计的工具。
import { tool } from 'ai'
import { z } from 'zod'

import {
  getEnglishOverviewStats,
  listEnglishWordDateGroups,
  listWordsByDates,
} from '../../english/repository'
import type { UAgentToolDefinition } from './types'

const getEnglishWordsInputSchema = (visualRepliesEnabled: boolean) => z
  .object({
    ...(visualRepliesEnabled && { display: z.boolean().optional().describe('向用户展示生词统计卡片，仅取材时省略') }),
    mode: z.enum(['recent-record-days', 'all-stats']).describe('查询模式'),
    days: z
      .number()
      .int()
      .min(1)
      .max(7)
      .optional()
      .describe('查询最近有记录的 1 到 7 天，仅 recent-record-days 模式需要'),
  })
  .refine((input) => input.mode === 'all-stats' || typeof input.days === 'number', {
    message: 'recent-record-days 模式必须提供 days。',
    path: ['days'],
  })

export function createGetEnglishWordsTool(visualRepliesEnabled = false) {
  return tool({
    description:
      '查询英语生词记录，支持查询最近有记录的 1 到 7 天，或查询总生词数统计。recent-record-days 返回的是最近有记录的日期，不是自然连续日期。',
    inputSchema: getEnglishWordsInputSchema(visualRepliesEnabled),
    execute: async ({ mode, days, display }) => {
      const dateGroups = listEnglishWordDateGroups()
      const overview = getEnglishOverviewStats()

      if (mode === 'all-stats') {
        return {
          ...(visualRepliesEnabled && display === true ? { display: true } : {}),
          mode,
          summary: {
            totalWords: overview.wordCount,
            totalDates: dateGroups.length,
          },
        }
      }

      const selectedGroups = dateGroups.slice(0, days)
      const groups = selectedGroups.map((group) => ({
        date: group.date,
        words: listWordsByDates([group.date]),
        count: group.count,
      }))

      return {
        ...(visualRepliesEnabled && display === true ? { display: true } : {}),
        mode,
        days,
        summary: {
          totalWords: groups.reduce((sum, group) => sum + group.count, 0),
          totalDates: groups.length,
        },
        groups,
      }
    },
  })
}

export const getEnglishWordsToolDefinition = {
  name: 'get_english_words',
  displayName: '生词查询',
  description: '查询最近有记录的英语生词，或查询总生词数统计。',
  policies: [
    '当用户询问今日、昨日、近几天或总生词数时，优先调用 get_english_words 再回答。',
    'get_english_words 的 recent-record-days 返回的是最近有记录的日期，不是自然连续日期。',
    '如果查询结果对应的真实日期与用户口中的今天、昨天或近几天不完全一致，需要在回答中简要告知实际命中的日期。',
  ],
  createTool: ({ visualRepliesEnabled }) => createGetEnglishWordsTool(visualRepliesEnabled),
} satisfies UAgentToolDefinition
