// 这个文件用于为通用模块敏感度测试来源知识点提供轻量 AI 讲解对话。
import { convertToModelMessages, validateUIMessages, type UIMessage } from 'ai'

import { streamAiConversation } from '../ai/generate'
import { getGenericPointSensitivityFeatureKey } from './repository'

export type GenericPointSensitivityExplainChatInput = {
  moduleId: string
  moduleName: string
  pointId: string
  pointContentMd: string
  tagNames: string[]
  messages: UIMessage[]
}

export async function normalizeGenericPointSensitivityExplainChatInput(input: unknown): Promise<Omit<GenericPointSensitivityExplainChatInput, 'moduleName'>> {
  if (typeof input !== 'object' || input === null) {
    throw new Error('讲解请求数据格式不正确。')
  }

  const record = input as Record<string, unknown>
  const moduleId = readRequiredString(record.moduleId, '通用模块无效。')
  const pointId = readRequiredString(record.pointId, '来源知识点无效。')
  const pointContentMd = readRequiredString(record.pointContentMd, '来源知识点内容不能为空。')
  const tagNames = Array.isArray(record.tagNames)
    ? record.tagNames.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
  const rawMessages = Array.isArray(record.messages)
    ? record.messages
    : record.message
      ? [record.message]
      : []

  if (rawMessages.length === 0) {
    throw new Error('对话消息不能为空。')
  }

  const messages = await validateUIMessages({
    messages: rawMessages,
  })

  return {
    moduleId,
    pointId,
    pointContentMd,
    tagNames,
    messages,
  }
}

export async function prepareGenericPointSensitivityExplainChat(input: GenericPointSensitivityExplainChatInput) {
  const modelMessages = await convertToModelMessages(input.messages)
  const result = streamAiConversation(getGenericPointSensitivityFeatureKey(input.moduleId), {
    system: buildExplainSystemPrompt(input),
    messages: modelMessages,
  })

  return {
    result,
    originalMessages: input.messages,
  }
}

function buildExplainSystemPrompt(input: GenericPointSensitivityExplainChatInput) {
  return [
    `你是「${input.moduleName}」模块的知识点讲解助手，回答风格：极简、实用。禁用emoji`,
    '用户对下面的知识点感到疑惑；只根据下面的“来源知识点内容”回答，不要假设或补充未提供的信息。',
    '',
    '知识点内容：',
    input.pointContentMd.trim(),
  ].join('\n')
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(message)
  }

  return value.trim()
}
