// 这个文件用于定义不同供应商的思考控制能力与请求映射。
import type { AiProviderType } from './provider-presets'
import { deepSeekModelCapabilities } from '@ai-sdk/deepseek'

export type AiReasoningControlMode = 'none' | 'toggle' | 'effort'
export type AiReasoningEffort = 'minimal' | 'low' | 'medium' | 'high' | 'max'

export type AiReasoningControl = {
  mode: AiReasoningControlMode
  defaultEnabled?: boolean
  defaultEffort?: AiReasoningEffort
  efforts?: AiReasoningEffort[]
}

export type AiReasoningPreferenceInput = {
  enabled?: boolean
  effort?: AiReasoningEffort
}

export function resolveAgentReasoning(provider: AiProviderType, model: string, supportsReasoning: boolean, disabled: boolean): AiReasoningControl {
  if (disabled) return { mode: 'none' }
  if (provider === 'deepseek') {
    const levels = deepSeekModelCapabilities(model)?.endpoints.chat?.capabilities.reasoning.efforts
    if (levels?.length) {
      const efforts = levels.filter((level): level is 'low' | 'high' | 'max' => level === 'low' || level === 'high' || level === 'max')
      return { mode: 'effort', efforts: ['minimal', ...efforts], defaultEffort: 'high' }
    }
    return { mode: 'effort', efforts: ['minimal', 'low', 'high'], defaultEffort: 'minimal' }
  }
  if (!supportsReasoning) return { mode: 'none' }
  if (provider === 'modelscope') return { mode: 'effort', efforts: ['minimal', 'high'], defaultEffort: 'high' }
  return resolveAiReasoningControl(provider, model)
}

export function resolveAiReasoningControl(providerType: AiProviderType, modelId: string): AiReasoningControl {
  if (providerType === 'deepseek') {
    return {
      mode: 'effort',
      defaultEffort: /deepseek-v4/i.test(modelId) ? 'medium' : 'minimal',
      efforts: ['minimal', 'low', 'medium', 'high'],
    }
  }

  if (providerType === 'volcengine') {
    return {
      mode: 'effort',
      defaultEffort: 'medium',
      efforts: ['minimal', 'low', 'medium', 'high'],
    }
  }

  if (providerType === 'siliconflow') {
    return {
      mode: 'effort',
      defaultEffort: /\b(?:thinking|reasoning|glm-5|glm-4\.7|qwen3|deepseek-v3\.2|deepseek-v3\.1|deepseek-v4)\b/i.test(modelId)
        ? 'medium'
        : 'minimal',
      efforts: ['minimal', 'low', 'medium', 'high'],
    }
  }

  return {
    mode: 'none',
  }
}
