// 这个文件用于提供 UAgent 读取用户今日录入生词数组的工具。
import { tool } from 'ai'
import { z } from 'zod'

import { listEnglishTodayWords } from '../../english/repository'

export function createGetTodayWordsTool() {
  return tool({
    description: '仅获取用户今天录入的英语生词数组，不包含复习等其他来源的数据。',
    inputSchema: z.object({}),
    execute: async () => {
      const now = new Date()
      const today = now.toISOString().slice(0, 10)
      const items = listEnglishTodayWords({
        today,
        nowIso: now.toISOString(),
        mode: 'added-today',
      })

      return items
    },
  })
}
