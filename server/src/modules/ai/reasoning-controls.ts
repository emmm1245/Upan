// 这个文件用于定义不同供应商的思考控制能力与请求映射。
import type { AiProviderType } from './provider-presets'

export type AiReasoningControlMode = 'none' | 'toggle' | 'effort'
export type AiReasoningEffort = 'minimal' | 'low' | 'medium' | 'high'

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
