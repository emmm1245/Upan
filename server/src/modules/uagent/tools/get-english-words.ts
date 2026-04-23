// 这个文件用于提供 UAgent 查询英语生词记录与统计的工具。
import { tool } from 'ai'
import { z } from 'zod'

import {
  getEnglishOverviewStats,
  listEnglishWordDateGroups,
  listWordsByDates,
} from '../../english/repository'

const getEnglishWordsInputSchema = z
  .object({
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

export function createGetEnglishWordsTool() {
  return tool({
    description:
      '查询英语生词记录，支持查询最近有记录的 1 到 7 天，或查询总生词数统计。recent-record-days 返回的是最近有记录的日期，不是自然连续日期。',
    inputSchema: getEnglishWordsInputSchema,
    execute: async ({ mode, days }) => {
      const dateGroups = listEnglishWordDateGroups()
      const overview = getEnglishOverviewStats()

      if (mode === 'all-stats') {
        return {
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
