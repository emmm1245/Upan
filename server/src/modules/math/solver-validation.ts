// 这个文件用于处理数学解题助手会话与聊天接口的输入校验。
import { validateUIMessages, type UIMessage } from 'ai'

import type { AiReasoningEffort } from '../ai/reasoning-controls'

type UnknownRecord = Record<string, unknown>

export type MathSolverSessionCreateInput = {
  title: string
}

export type MathSolverChatInput = {
  id: string
  message: {
    id: string
    role: 'user'
    parts: Array<
      | Extract<UIMessage['parts'][number], { type: 'text' }>
      | Extract<UIMessage['parts'][number], { type: 'file' }>
    >
  }
  reasoning: {
    enabled: boolean | null
    effort: AiReasoningEffort | null
  }
}

export function normalizeMathSolverSessionCreateInput(input: unknown): MathSolverSessionCreateInput {
  if (!isRecord(input)) {
    return { title: '' }
  }

  return {
    title: typeof input.title === 'string' ? input.title.trim() : '',
  }
}

export async function normalizeMathSolverChatInput(input: unknown): Promise<MathSolverChatInput> {
  if (!isRecord(input)) {
    throw new Error('解题助手请求数据格式不正确。')
  }

  const id = readRequiredString(input.id, '会话 id 无效。')
  const message = await normalizeUserMessage(input.message)

  return {
    id,
    message,
    reasoning: normalizeReasoning(input.reasoning),
  }
}

async function normalizeUserMessage(value: unknown): Promise<MathSolverChatInput['message']> {
  const [message] = await validateUIMessages({
    messages: [value],
  })

  if (!message) {
    throw new Error('消息内容格式不正确。')
  }

  if (message.role !== 'user') {
    throw new Error('当前只允许提交用户消息。')
  }

  const parts = normalizeMessageParts(message.parts)

  if (parts.length === 0) {
    throw new Error('消息不能为空。')
  }

  return {
    id: message.id,
    role: 'user',
    parts,
  }
}

function normalizeMessageParts(value: UIMessage['parts']): MathSolverChatInput['message']['parts'] {
  const parts: MathSolverChatInput['message']['parts'] = []

  for (const item of value) {
    if (item.type === 'text') {
      const text = item.text

      if (text) {
        parts.push({
          type: 'text',
          text,
        })
      }

      continue
    }

    if (item.type === 'file') {
      const mediaType = item.mediaType.trim()
      const url = item.url.trim()

      if (!mediaType || !url) {
        continue
      }

      parts.push({
        type: 'file',
        mediaType,
        filename: typeof item.filename === 'string' ? item.filename.trim() : '',
        url,
      })
    }
  }

  return parts
}

function normalizeReasoning(input: unknown): MathSolverChatInput['reasoning'] {
  if (!isRecord(input)) {
    return {
      enabled: null,
      effort: null,
    }
  }

  const effort = input.effort === 'minimal' || input.effort === 'low' || input.effort === 'medium' || input.effort === 'high'
    ? input.effort
    : null

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : null,
    effort,
  }
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string') {
    throw new Error(message)
  }

  const trimmed = value.trim()

  if (!trimmed) {
    throw new Error(message)
  }

  return trimmed
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}
