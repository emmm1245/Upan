// 这个文件用于处理 AI 模块的输入清洗和校验。
import type { AiProviderType } from './provider-presets'
import { isAiProviderType } from './provider-presets'

export type AiTemplateInput = {
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModelInput[]
  defaultModel: string
  stream: boolean
}

export type AiApiBindingInput = {
  apiKey: string
}

export type AiTemplateModelInput = {
  id: string
  supportsStructuredOutputs: boolean
  visionOverride?: 'auto' | 'enabled' | 'disabled'
  reasoningOverride?: 'auto' | 'enabled' | 'disabled'
  toolCallingOverride?: 'auto' | 'enabled' | 'disabled'
  manualSupportsEmbedding?: boolean
  manualSupportsRerank?: boolean
  manualContextWindowTokens?: number
  manualMaxOutputTokens?: number
}

export type AiFeatureBindingInput = {
  templateId: string
  model: string
  temperature: number
  timeoutMs: number
}

export function normalizeTemplateInput(input: unknown): AiTemplateInput {
  if (!isRecord(input)) {
    throw new Error('模板数据格式不正确。')
  }

  const name = readRequiredString(input.name, '模板名不能为空。')
  const providerType = normalizeProviderType(input.providerType)
  const baseUrl = normalizeBaseUrl(readRequiredString(input.baseUrl, '接口地址不能为空。'))
  const apiKey = readRequiredString(input.apiKey, 'API Key 不能为空。')
  const models = normalizeModels(input.models)
  const defaultModel = normalizeDefaultModel(input.defaultModel, models)
  const stream = Boolean(input.stream)

  return {
    providerType,
    name,
    baseUrl,
    apiKey,
    models,
    defaultModel,
    stream,
  }
}

function normalizeProviderType(value: unknown): AiProviderType {
  if (!isAiProviderType(value)) {
    throw new Error('供应商类型不正确。')
  }

  return value
}

export function normalizeAiApiBindingInput(input: unknown): AiApiBindingInput {
  if (!isRecord(input)) {
    throw new Error('API 绑定数据格式不正确。')
  }

  return {
    apiKey: readOptionalString(input.apiKey),
  }
}

export function normalizeFeatureBindingInput(input: unknown): AiFeatureBindingInput {
  if (!isRecord(input)) {
    throw new Error('功能绑定数据格式不正确。')
  }

  return {
    templateId: readRequiredString(input.templateId, '必须选择模板。'),
    model: readRequiredString(input.model, '必须选择模型。'),
    temperature: normalizeTemperature(input.temperature),
    timeoutMs: normalizeTimeoutMs(input.timeoutMs),
  }
}

function normalizeModels(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error('模型列表必须是数组。')
  }

  const uniqueModels = new Map<string, AiTemplateModelInput>()

  for (const item of value) {
    if (typeof item === 'string') {
      const id = item.trim()

      if (id && !uniqueModels.has(id)) {
        uniqueModels.set(id, {
          id,
          supportsStructuredOutputs: false,
        })
      }

      continue
    }

    if (!isRecord(item)) {
      continue
    }

    const id = typeof item.id === 'string' ? item.id.trim() : ''

    if (!id || uniqueModels.has(id)) {
      continue
    }

    uniqueModels.set(id, {
      id,
      supportsStructuredOutputs: Boolean(item.supportsStructuredOutputs),
      ...readOptionalOverride(item.visionOverride, 'visionOverride'),
      ...readOptionalOverride(item.reasoningOverride, 'reasoningOverride'),
      ...readOptionalOverride(item.toolCallingOverride, 'toolCallingOverride'),
      ...readOptionalBoolean(
        Object.prototype.hasOwnProperty.call(item, 'manualSupportsEmbedding')
          ? item.manualSupportsEmbedding
          : item.supportsEmbedding,
        'manualSupportsEmbedding',
      ),
      ...readOptionalBoolean(
        Object.prototype.hasOwnProperty.call(item, 'manualSupportsRerank')
          ? item.manualSupportsRerank
          : item.supportsRerank,
        'manualSupportsRerank',
      ),
      ...readOptionalInteger(
        Object.prototype.hasOwnProperty.call(item, 'manualContextWindowTokens')
          ? item.manualContextWindowTokens
          : item.contextWindowTokens,
        'manualContextWindowTokens',
      ),
      ...readOptionalInteger(
        Object.prototype.hasOwnProperty.call(item, 'manualMaxOutputTokens')
          ? item.manualMaxOutputTokens
          : item.maxOutputTokens,
        'manualMaxOutputTokens',
      ),
    })
  }

  const models = Array.from(uniqueModels.values())

  if (models.length === 0) {
    throw new Error('模型列表至少保留一个有效模型。')
  }

  return models
}

function normalizeDefaultModel(value: unknown, models: AiTemplateModelInput[]) {
  if (typeof value !== 'string') {
    return models[0]!.id
  }

  const normalized = value.trim()

  return models.some((model) => model.id === normalized) ? normalized : models[0]!.id
}

function normalizeBaseUrl(baseUrl: string) {
  let normalized = baseUrl.replace(/\/+$/, '')

  const hasApiPath = /\/(chat|completions|embeddings|moderations|images|audio|assistants|files|threads|runs|messages|streaming|generate|inference)\/?/i.test(normalized)

  if (hasApiPath) {
    normalized = normalized.replace(/\/(chat|completions|embeddings|moderations|images|audio|assistants|files|threads|runs|messages|streaming|generate|inference)(\/.*)?$/i, '')
  }

  // 检查是否已经有版本路径（/v1, /v1beta, /v3 等）
  const hasVersionPath = /\/v\d+(?:\w*)\/?$/i.test(normalized)

  if (!hasVersionPath) {
    normalized = `${normalized}/v1`
  }

  return normalized
}

function normalizeTemperature(value: unknown) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error('temperature 必须是数字。')
  }

  if (value < 0 || value > 2) {
    throw new Error('temperature 必须在 0 到 2 之间。')
  }

  return value
}

function normalizeTimeoutMs(value: unknown) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new Error('超时时间必须是数字。')
  }

  if (!Number.isInteger(value)) {
    throw new Error('超时时间必须是整数毫秒值。')
  }

  if (value < 1000) {
    throw new Error('超时时间不能小于 1000 毫秒。')
  }

  return value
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

function readOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readOptionalBoolean<TKey extends keyof AiTemplateModelInput>(value: unknown, key: TKey) {
  return typeof value === 'boolean' ? { [key]: value } as Pick<AiTemplateModelInput, TKey> : {}
}

function readOptionalInteger<TKey extends keyof AiTemplateModelInput>(value: unknown, key: TKey) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? { [key]: value } as Pick<AiTemplateModelInput, TKey>
    : {}
}

function readOptionalOverride<TKey extends keyof AiTemplateModelInput>(value: unknown, key: TKey) {
  return value === 'auto' || value === 'enabled' || value === 'disabled'
    ? { [key]: value } as Pick<AiTemplateModelInput, TKey>
    : {}
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
