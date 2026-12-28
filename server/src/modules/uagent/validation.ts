// 这个文件用于校验和规范化 UAgent 会话创建与聊天输入。
import { validateUIMessages, type UIMessage } from 'ai'
import type { AiReasoningEffort } from '../ai/reasoning-controls'

export type UAgentSessionCreateInput = {
  projectId?: string
  title?: string
}

export type UAgentSessionRenameInput = {
  title: string
}

export type UAgentScheduleTaskInput = {
  name: string
  scheduleType: 'daily' | 'weekly'
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
}

export type UAgentChatInput = {
  scheduled?: boolean
  id: string
  message: UIMessage
  reasoning: {
    enabled: boolean | null
    effort: AiReasoningEffort | null
  }
}

export function normalizeUAgentSessionCreateInput(input: unknown): UAgentSessionCreateInput {
  if (typeof input !== 'object' || input === null) {
    return {}
  }

  const record = input as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title.trim() : ''

  return { title, projectId: typeof record.projectId === 'string' ? record.projectId : '' }
}

export async function normalizeUAgentChatInput(input: unknown): Promise<UAgentChatInput> {
  if (typeof input !== 'object' || input === null) {
    throw new Error('UAgent 请求体无效。')
  }

  const record = input as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  const message = await normalizeUAgentMessage(record.message)

  if (!id) {
    throw new Error('会话 id 无效。')
  }

  if (message.role !== 'user') {
    throw new Error('UAgent 当前只接受用户消息。')
  }

  if (!hasUsableUAgentMessagePart(message)) {
    throw new Error('消息内容不能为空。')
  }

  return {
    id,
    message,
    reasoning: normalizeReasoning(record.reasoning),
  }
}

export function normalizeUAgentSessionRenameInput(input: unknown): UAgentSessionRenameInput {
  if (typeof input !== 'object' || input === null) {
    throw new Error('重命名请求无效。')
  }

  const record = input as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title.trim() : ''

  if (!title) {
    throw new Error('会话标题不能为空。')
  }

  return {
    title,
  }
}

export function normalizeUAgentScheduleTaskInput(input: unknown): UAgentScheduleTaskInput {
  if (typeof input !== 'object' || input === null) {
    throw new Error('定时任务请求无效。')
  }

  const record = input as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  const scheduleType = record.scheduleType === 'daily' || record.scheduleType === 'weekly'
    ? record.scheduleType
    : null
  const timeHm = typeof record.timeHm === 'string' ? record.timeHm.trim() : ''
  const prompt = typeof record.prompt === 'string' ? record.prompt.trim() : ''
  const weekday = Number.isInteger(record.weekday) ? Number(record.weekday) : null
  const enabled = typeof record.enabled === 'boolean' ? record.enabled : true

  if (!name) {
    throw new Error('任务名称不能为空。')
  }

  if (!scheduleType) {
    throw new Error('任务类型无效。')
  }

  if (scheduleType === 'daily' && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeHm)) {
    throw new Error('每日任务时间格式应为 HH:mm。')
  }

  if (scheduleType === 'weekly' && (weekday === null || weekday < 0 || weekday > 6)) {
    throw new Error('每周任务必须选择有效的周几。')
  }

  if (!prompt) {
    throw new Error('任务 prompt 不能为空。')
  }

  return {
    name,
    scheduleType,
    timeHm: scheduleType === 'daily' ? timeHm : '',
    weekday: scheduleType === 'weekly' ? weekday : null,
    prompt,
    enabled,
  }
}

async function normalizeUAgentMessage(input: unknown): Promise<UIMessage> {
  const [message] = await validateUIMessages({
    messages: [input],
  })

  if (!message) {
    throw new Error('消息结构无效。')
  }

  return {
    ...message,
    parts: message.parts.map((part) => {
      if (part.type === 'text') {
        return {
          type: 'text',
          text: part.text,
        } satisfies Extract<UIMessage['parts'][number], { type: 'text' }>
      }

      if (part.type === 'file') {
        return {
          type: 'file',
          url: part.url.trim(),
          mediaType: part.mediaType.trim(),
          ...(typeof part.filename === 'string' && part.filename ? { filename: part.filename } : {}),
        } satisfies Extract<UIMessage['parts'][number], { type: 'file' }>
      }

      return part
    }),
  }
}

function hasUsableUAgentMessagePart(message: UIMessage) {
  return message.parts.some((part) => {
    if (part.type === 'text') {
      return part.text.trim().length > 0
    }

    if (part.type === 'file') {
      return part.url.trim().length > 0 && part.mediaType.trim().length > 0
    }

    return false
  })
}

function normalizeReasoning(input: unknown): UAgentChatInput['reasoning'] {
  if (typeof input !== 'object' || input === null) {
    return {
      enabled: null,
      effort: null,
    }
  }

  const record = input as Record<string, unknown>
  const effort = record.effort === 'minimal' || record.effort === 'low' || record.effort === 'medium' || record.effort === 'high' || record.effort === 'max'
    ? record.effort
    : null

  return {
    enabled: typeof record.enabled === 'boolean' ? record.enabled : null,
    effort,
  }
}
