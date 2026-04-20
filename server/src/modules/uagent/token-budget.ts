// 这个文件用于给 UAgent 提供近似 token 预算推断与消息体积估算。
import type { ModelMessage } from 'ai'
import { z } from 'zod'
import { resolveKnownModelTokenPreset } from '../ai/model-token-presets'

export type UAgentTokenBudget = {
  contextWindowTokens: number
  outputReserveTokens: number
  hardHistoryBudgetTokens: number
  targetHistoryBudgetTokens: number
}

const DEFAULT_CONTEXT_WINDOW_TOKENS = 128_000
const DEFAULT_OUTPUT_RESERVE_RATIO = 0.2
const DEFAULT_HARD_HISTORY_RATIO = 0.6
const DEFAULT_TARGET_HISTORY_RATIO = 0.48
const DEFAULT_IMAGE_ATTACHMENT_TOKENS = 1_600

export function resolveUAgentTokenBudget(input: { modelId: string; contextWindowTokens?: number; maxOutputTokens?: number }): UAgentTokenBudget {
  const contextWindowTokens = normalizePositiveInteger(input.contextWindowTokens) ?? resolveContextWindowTokens(input.modelId)
  const inferredMaxOutputTokens = normalizePositiveInteger(input.maxOutputTokens) ?? inferMaxOutputTokens(input.modelId)
  const outputReserveTokens = Math.min(
    Math.max(Math.round(contextWindowTokens * DEFAULT_OUTPUT_RESERVE_RATIO), Math.min(inferredMaxOutputTokens, 8_000)),
    inferredMaxOutputTokens,
  )
  const maxInputBudget = Math.max(contextWindowTokens - outputReserveTokens, 12_000)
  const hardHistoryBudgetTokens = Math.min(
    Math.round(contextWindowTokens * DEFAULT_HARD_HISTORY_RATIO),
    maxInputBudget,
  )
  const targetHistoryBudgetTokens = Math.min(
    Math.round(contextWindowTokens * DEFAULT_TARGET_HISTORY_RATIO),
    hardHistoryBudgetTokens,
  )

  return {
    contextWindowTokens,
    outputReserveTokens,
    hardHistoryBudgetTokens,
    targetHistoryBudgetTokens,
  }
}

export function estimateModelMessagesTokens(messages: ModelMessage[]) {
  let total = 0

  for (const message of messages) {
    total += estimateSingleMessageTokens(message)
  }

  return total
}

export function estimateFallbackInputTokens(messages: ModelMessage[]) {
  let total = 0

  for (const message of messages) {
    total += 4 + estimateWeightedMessageContent(message)
  }

  return Math.max(Math.round(total), 0)
}

export function estimateStaticContextTokens(input: {
  system?: string
  tools?: Record<string, unknown>
}) {
  let total = 0

  if (typeof input.system === 'string' && input.system.trim()) {
    total += 6 + estimateWeightedText(input.system)
  }

  if (input.tools && typeof input.tools === 'object') {
    for (const [toolName, toolValue] of Object.entries(input.tools)) {
      total += estimateSingleToolContext(toolName, toolValue)
    }
  }

  return Math.max(Math.round(total), 0)
}

function estimateSingleMessageTokens(message: ModelMessage) {
  let characters = message.role.length + 12

  if (typeof message.content === 'string') {
    characters += message.content.length
  } else if (Array.isArray(message.content)) {
    for (const part of message.content) {
      characters += estimateContentPartCharacters(part)
    }
  }

  return estimateCharactersAsTokens(characters) + 6
}

function estimateWeightedMessageContent(message: ModelMessage) {
  let total = estimateWeightedText(message.role)

  if (typeof message.content === 'string') {
    return total + estimateWeightedText(message.content)
  }

  if (!Array.isArray(message.content)) {
    return total
  }

  for (const part of message.content) {
    total += estimateWeightedPart(part)
  }

  return total
}

function estimateContentPartCharacters(part: unknown) {
  if (typeof part === 'string') {
    return part.length
  }

  if (typeof part !== 'object' || part === null) {
    return 0
  }

  const record = part as Record<string, unknown>
  const type = typeof record.type === 'string' ? record.type : ''

  if (type === 'text' || type === 'reasoning') {
    return typeof record.text === 'string' ? record.text.length : 0
  }

  if (type === 'file') {
    return readStringLength(record.mediaType) + readStringLength(record.filename) + readUnknownLength(record.data) + 48
  }

  if (type === 'tool-call') {
    return readStringLength(record.toolName) + readStringLength(record.toolCallId) + readJsonLength(record.input) + 96
  }

  if (type === 'tool-result') {
    return readStringLength(record.toolName) + readStringLength(record.toolCallId) + readJsonLength(record.output) + 96
  }

  return readJsonLength(record)
}

function estimateWeightedPart(part: unknown) {
  if (typeof part === 'string') {
    return estimateWeightedText(part)
  }

  if (typeof part !== 'object' || part === null) {
    return 0
  }

  const record = part as Record<string, unknown>
  const type = typeof record.type === 'string' ? record.type : ''

  if (type === 'text' || type === 'reasoning') {
    return estimateWeightedText(typeof record.text === 'string' ? record.text : '')
  }

  if (type === 'file') {
    const mediaType = readString(record.mediaType)

    if (mediaType.startsWith('image/')) {
      return DEFAULT_IMAGE_ATTACHMENT_TOKENS
    }

    return (
      estimateWeightedText(mediaType)
      + estimateWeightedText(readString(record.filename))
      // URL 型文件附件没有正文可供本地精确统计，这里只计元信息，不估正文体积。
      + 24
    )
  }

  if (type === 'tool-call') {
    return (
      estimateWeightedText(readString(record.toolName))
      + estimateWeightedText(readString(record.toolCallId))
      + estimateWeightedText(safeJson(record.input))
      + 32
    )
  }

  if (type === 'tool-result') {
    return (
      estimateWeightedText(readString(record.toolName))
      + estimateWeightedText(readString(record.toolCallId))
      + estimateWeightedText(safeJson(record.output))
      + 32
    )
  }

  return estimateWeightedText(safeJson(record))
}

function estimateSingleToolContext(toolName: string, toolValue: unknown) {
  if (typeof toolValue !== 'object' || toolValue === null) {
    return estimateWeightedText(toolName)
  }

  const toolRecord = toolValue as {
    description?: unknown
    inputSchema?: unknown
  }

  return (
    8
    + estimateWeightedText(toolName)
    + estimateWeightedText(readString(toolRecord.description))
    + estimateWeightedText(serializeToolInputSchema(toolRecord.inputSchema))
  )
}

function readUnknownLength(value: unknown) {
  if (typeof value === 'string') {
    return value.length
  }

  return readJsonLength(value)
}

function readStringLength(value: unknown) {
  return typeof value === 'string' ? value.length : 0
}

function readString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function readJsonLength(value: unknown) {
  try {
    return JSON.stringify(value)?.length ?? 0
  } catch {
    return 0
  }
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
}

function serializeToolInputSchema(inputSchema: unknown) {
  if (!inputSchema || typeof inputSchema !== 'object') {
    return ''
  }

  const schemaWithMethod = inputSchema as {
    toJSONSchema?: () => unknown
  }

  try {
    if (typeof schemaWithMethod.toJSONSchema === 'function') {
      return safeJson(schemaWithMethod.toJSONSchema())
    }
  } catch {
    // Ignore and continue to other strategies.
  }

  try {
    return safeJson(z.toJSONSchema(inputSchema as Parameters<typeof z.toJSONSchema>[0]))
  } catch {
    return safeJson(inputSchema)
  }
}

function estimateCharactersAsTokens(characters: number) {
  return Math.ceil(characters / 4)
}

function estimateWeightedText(text: string) {
  let total = 0

  for (const char of text) {
    total += estimateCharTokens(char)
  }

  return total
}

function estimateCharTokens(char: string) {
  if (/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/u.test(char)) {
    return 0.6
  }

  if (/[A-Za-z0-9]/.test(char)) {
    return 0.3
  }

  if (/\s/u.test(char)) {
    return 0.3
  }

  return 1
}

function resolveContextWindowTokens(modelId: string) {
  const preset = resolveKnownModelTokenPreset(modelId)

  if (preset) {
    return preset.contextWindowTokens
  }

  const normalized = modelId.trim().toLowerCase()

  if (!normalized) {
    return DEFAULT_CONTEXT_WINDOW_TOKENS
  }

  if (normalized.includes('gpt-4.1')) {
    return 1_047_576
  }

  if (normalized.includes('gpt-5-chat')) {
    return 128_000
  }

  if (/gpt-5(?:[.-]|$)/.test(normalized)) {
    return 400_000
  }

  if (normalized.includes('claude')) {
    return 200_000
  }

  if (normalized.includes('gemini-1.5')) {
    return 1_000_000
  }

  if (normalized.includes('gemini-2.0') || normalized.includes('gemini-2.5')) {
    return 1_000_000
  }

  if (normalized.includes('deepseek')) {
    return 128_000
  }

  if (normalized.includes('qwen')) {
    return 128_000
  }

  return DEFAULT_CONTEXT_WINDOW_TOKENS
}

function inferMaxOutputTokens(modelId: string) {
  const preset = resolveKnownModelTokenPreset(modelId)

  if (preset) {
    return preset.maxOutputTokens
  }

  const normalized = modelId.trim().toLowerCase()

  if (normalized.includes('gpt-4.1') || /gpt-5(?:[.-]|$)/.test(normalized)) {
    return 128_000
  }

  if (normalized.includes('claude') || normalized.includes('gemini')) {
    return 32_000
  }

  return 16_384
}

function normalizePositiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}
