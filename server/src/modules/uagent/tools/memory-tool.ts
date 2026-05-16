// 这个文件用于提供 UAgent 长期记忆的读取与局部更新工具。
import { tool } from 'ai'
import { z } from 'zod'

import { patchUAgentMemory, readUAgentMemory, UAGENT_MEMORY_MAX_CHARS, UAGENT_MEMORY_SECTIONS } from '../memory'
import type { UAgentToolDefinition } from './types'

export function createMemoryReadTool() {
  return tool({
    description: [
      '读取 UAgent 长期记忆 memory.md。默认不要调用；只有用户偏好、历史约束、稳定事实或复用经验可能影响当前任务时才读取。',
      '读取后只使用与当前任务相关的少量内容，不要复述整份记忆。',
    ].join(''),
    inputSchema: z.object({
      section: z.enum(UAGENT_MEMORY_SECTIONS).optional().describe('可选。只读取指定分区；不填则读取全部记忆。'),
    }),
    execute: async ({ section }) => {
      const memoryText = readUAgentMemory()

      if (!section) {
        return {
          memoryText,
          charCount: memoryText.length,
          maxChars: UAGENT_MEMORY_MAX_CHARS,
        }
      }

      return {
        section,
        memoryText: readSection(memoryText, section),
        charCount: memoryText.length,
        maxChars: UAGENT_MEMORY_MAX_CHARS,
      }
    },
  })
}

export function createMemoryPatchTool() {
  return tool({
    description: [
      '局部更新 UAgent 长期记忆。只有信息长期有效、未来复用价值高，且来自用户明确表达或工具验证结果时才调用。',
      '调用前必须先调用 memory_read 查看现有内容；如果已有相同或更准确内容，不要写。',
      '严禁写入临时任务进度、当前会话状态、时间戳、runId、未验证猜测、普通聊天摘要、长日志、密钥、隐私原文、通用常识。',
      `memory.md 总长度最多 ${UAGENT_MEMORY_MAX_CHARS} 字符；超过会失败且不会修改。`,
    ].join(''),
    inputSchema: z.discriminatedUnion('operation', [
      z.object({
        operation: z.literal('appendToSection'),
        section: z.enum(UAGENT_MEMORY_SECTIONS),
        content: z.string().trim().min(1).max(600).describe('追加的精简记忆。最多 3 条，每条一行；建议每条以 "- " 开头。'),
      }),
      z.object({
        operation: z.literal('replaceExact'),
        oldContent: z.string().min(1).max(1200).describe('memory_read 中存在且唯一的原文片段。'),
        newContent: z.string().max(1200).describe('替换后的精简内容。'),
      }),
    ]),
    execute: async (input) => {
      const memoryText = patchUAgentMemory(input)

      return {
        status: 'success',
        charCount: memoryText.length,
        maxChars: UAGENT_MEMORY_MAX_CHARS,
      }
    },
  })
}

export const memoryReadToolDefinition = {
  name: 'memory_read',
  displayName: '读取记忆',
  description: '按需读取 UAgent 长期记忆。',
  policies: [
    '只有当长期偏好、历史约束、稳定事实或复用经验可能影响当前任务时，才调用 memory_read。',
  ],
  createTool: () => createMemoryReadTool(),
} satisfies UAgentToolDefinition

export const memoryPatchToolDefinition = {
  name: 'memory_patch',
  displayName: '更新记忆',
  description: '局部更新 UAgent 长期记忆。',
  policies: [
    '只有长期有效、未来复用价值高、且来自用户明确表达或工具验证结果的信息，才调用 memory_patch；调用前必须先 memory_read。',
  ],
  createTool: () => createMemoryPatchTool(),
} satisfies UAgentToolDefinition

function readSection(memoryText: string, section: string) {
  const heading = `## ${section}`
  const start = memoryText.indexOf(heading)

  if (start < 0) {
    return ''
  }

  const afterHeading = start + heading.length
  const nextHeadingMatch = memoryText.slice(afterHeading).match(/\n##\s+/)
  const end = nextHeadingMatch ? afterHeading + (nextHeadingMatch.index ?? 0) : memoryText.length

  return memoryText.slice(start, end).trim()
}
