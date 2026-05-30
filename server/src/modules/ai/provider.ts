// 这个文件用于把模板配置和功能绑定解析成 OpenAI 兼容模型，并在开发时接入 AI SDK DevTools。
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createDeepSeek } from '@ai-sdk/deepseek'
import { devToolsMiddleware } from '@ai-sdk/devtools'
import { defaultSettingsMiddleware, wrapLanguageModel } from 'ai'

import {
  getAiFeatureBindingByKey,
  getAiTemplateById,
  type AiFeatureBindingRecord,
  type AiTemplateRecord,
} from './repository'
import type { AiReasoningPreferenceInput } from './reasoning-controls'

export type ResolvedAiFeatureConfig = {
  binding: AiFeatureBindingRecord
  template: AiTemplateRecord
}

export function resolveAiFeatureConfig(featureKey: string): ResolvedAiFeatureConfig {
  const binding = getAiFeatureBindingByKey(featureKey)

  if (!binding) {
    throw new Error('当前 AI 功能还没有绑定模板和模型，请先去设置页完成 AI 功能绑定。')
  }

  const template = getAiTemplateById(binding.templateId)

  if (!template) {
    throw new Error('当前 AI 功能绑定的模板不存在，请重新检查功能绑定。')
  }

  if (!template.models.some((model) => model.id === binding.model)) {
    throw new Error('当前 AI 功能绑定的模型不在模板模型列表中，请重新检查功能绑定。')
  }

  return {
    binding,
    template,
  }
}

export function createAiProvider(
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>,
  options?: { supportsStructuredOutputs?: boolean },
) {
  if (template.providerType === 'deepseek') {
    return createDeepSeek({
      apiKey: template.apiKey,
      baseURL: template.baseUrl,
    })
  }

  return createOpenAICompatible({
    name: resolveAiProviderKey(template),
    apiKey: template.apiKey,
    baseURL: template.baseUrl,
    supportsStructuredOutputs: Boolean(options?.supportsStructuredOutputs),
  })
}

export function createAiChatModel(
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>,
  modelId: string,
  options?: { supportsStructuredOutputs?: boolean; reasoningPreference?: AiReasoningPreferenceInput | null },
) {
  let model = createAiProvider(template, options)(modelId)
  const providerOptions = buildProviderOptions(template, options?.reasoningPreference)

  if (providerOptions) {
    model = wrapLanguageModel({
      model,
      middleware: defaultSettingsMiddleware({
        settings: {
          providerOptions,
        },
      }),
    })
  }

  if (!shouldEnableAiDevTools()) {
    return model
  }

  return wrapLanguageModel({
    model,
    middleware: devToolsMiddleware(),
  })
}

export function resolveTemplateModelCapability(template: Pick<AiTemplateRecord, 'models'>, modelId: string) {
  return template.models.find((model) => model.id === modelId) ?? null
}

function toProviderName(name: string) {
  const normalized = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

  return normalized || 'openai-compatible'
}

function resolveAiProviderKey(template: Pick<AiTemplateRecord, 'providerType' | 'name'>) {
  if (template.providerType !== 'openai-compatible') {
    return template.providerType
  }

  return toProviderName(template.name)
}

function buildProviderOptions(
  template: Pick<AiTemplateRecord, 'providerType' | 'name'>,
  reasoningPreference: AiReasoningPreferenceInput | null | undefined,
) {
  if (!reasoningPreference) {
    return undefined
  }

  if (template.providerType === 'deepseek' && reasoningPreference.effort) {
    if (reasoningPreference.effort === 'minimal') {
      return {
        deepseek: {
          thinking: { type: 'disabled' },
        },
      }
    }

    if (reasoningPreference.effort === 'low') {
      return {
        deepseek: {
          thinking: { type: 'adaptive' },
        },
      }
    }

    return {
      deepseek: {
        thinking: { type: 'enabled' },
        reasoningEffort: reasoningPreference.effort,
      },
    }
  }

  if (template.providerType === 'volcengine' && reasoningPreference.effort) {
    return {
      [resolveAiProviderKey(template)]: {
        thinking: {
          type: reasoningPreference.effort === 'minimal' ? 'disabled' : 'enabled',
        },
        reasoning: {
          effort: reasoningPreference.effort,
        },
      },
    }
  }

  if (template.providerType === 'siliconflow' && reasoningPreference.effort) {
    const thinkingBudget = resolveSiliconflowThinkingBudget(reasoningPreference.effort)

    return {
      [resolveAiProviderKey(template)]: {
        enable_thinking: reasoningPreference.effort !== 'minimal',
        ...(thinkingBudget === null ? {} : { thinking_budget: thinkingBudget }),
      },
    }
  }

  if (template.providerType === 'modelscope' && reasoningPreference.effort) {
    return {
      [resolveAiProviderKey(template)]: {
        enable_thinking: reasoningPreference.effort !== 'minimal',
      },
    }
  }

  if (template.providerType === 'openai-compatible' && reasoningPreference.effort) {
    const thinkingEnabled = reasoningPreference.effort !== 'minimal'

    return {
      [resolveAiProviderKey(template)]: {
        reasoningEffort: thinkingEnabled ? reasoningPreference.effort : 'low',
        enable_thinking: thinkingEnabled,
        thinking: {
          type: thinkingEnabled ? 'enabled' : 'disabled',
        },
      },
    }
  }

  return undefined
}

function shouldEnableAiDevTools() {
  return process.env.NODE_ENV !== 'production'
}

function resolveSiliconflowThinkingBudget(effort: NonNullable<AiReasoningPreferenceInput['effort']>) {
  switch (effort) {
    case 'minimal':
      return null
    case 'low':
      return 8192
    case 'medium':
      return 16_384
    case 'high':
      return 32_768
    default:
      return null
  }
}
