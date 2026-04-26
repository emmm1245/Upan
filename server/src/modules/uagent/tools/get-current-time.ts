// 这个文件用于提供 UAgent 获取当前北京时间的工具。
import { tool } from 'ai'
import { z } from 'zod'

import type { UAgentToolDefinition } from './types'

export function createGetCurrentTimeTool() {
  return tool({
    description: [
      '获取当前北京时间。',
      '只有当你确实需要再次精确确认当前时间时才调用。',
      '默认优先信任 system 提示词末尾注入的时间信息，不要频繁调用。',
    ].join(''),
    inputSchema: z.object({}),
    execute: async () => {
      const now = new Date()
      const formatter = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })

      return {
        timezone: 'Asia/Shanghai',
        utcOffset: '+08:00',
        iso: now.toISOString(),
        localTime: formatter.format(now),
      }
    },
  })
}

export const getCurrentTimeToolDefinition = {
  name: 'get_current_time',
  displayName: '当前时间',
  description: '获取当前北京时间，仅在需要精确校准时间时使用。',
  createTool: () => createGetCurrentTimeTool(),
} satisfies UAgentToolDefinition
