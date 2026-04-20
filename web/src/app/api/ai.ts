// 这个文件用于封装 AI 模块[是AI模块不是所有AI功能]相关的前端接口请求。
import { apiClient } from './client'

export type AiCapabilityOverride = 'auto' | 'enabled' | 'disabled'
export type AiProviderType = 'deepseek' | 'volcengine' | 'siliconflow' | 'modelscope' | 'openai-compatible'

export type AiTemplateModel = {
  id: string
  supportsStructuredOutputs: boolean
  visionOverride: AiCapabilityOverride
  reasoningOverride: AiCapabilityOverride
  toolCallingOverride: AiCapabilityOverride
  manualSupportsEmbedding: boolean | null
  manualSupportsRerank: boolean | null
  manualContextWindowTokens: number | null
  manualMaxOutputTokens: number | null
  supportsVision: boolean
  supportsReasoning: boolean
  supportsToolCalling: boolean
  supportsEmbedding: boolean
  supportsRerank: boolean
  contextWindowTokens: number
  maxOutputTokens: number
}

export type AiTemplate = {
  id: string
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModel[]
  defaultModel: string
  stream: boolean
  isPreset: boolean
}

export type AiApiBinding = {
  key: string
  name: string
  description: string
  apiKey: string
}

export type AiFeatureBinding = {
  featureKey: string
  templateId: string
  model: string
  temperature: number
  timeoutMs: number
}

export type AiFeatureItem = {
  key: string
  name: string
  description: string
  binding: AiFeatureBinding | null
}

export type AiTemplateModelDraft = {
  id: string
  supportsStructuredOutputs: boolean
  visionOverride: AiCapabilityOverride
  reasoningOverride: AiCapabilityOverride
  toolCallingOverride: AiCapabilityOverride
  manualSupportsEmbedding: boolean | null
  manualSupportsRerank: boolean | null
  manualContextWindowTokens: number | null
  manualMaxOutputTokens: number | null
}

export type AiTemplateDraft = {
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModel[]
  defaultModel: string
  stream: boolean
}

export type AiTemplatePayload = {
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModelDraft[]
  defaultModel: string
  stream: boolean
}

export async function fetchAiTemplates() {
  const response = await apiClient.get<{ items: AiTemplate[] }>('/ai/templates')

  return response.data.items
}

export async function createAiTemplate(input: AiTemplatePayload) {
  const response = await apiClient.post<{ item: AiTemplate }>('/ai/templates', input)

  return response.data.item
}

export async function updateAiTemplate(id: string, input: AiTemplatePayload) {
  const response = await apiClient.put<{ item: AiTemplate }>(`/ai/templates/${id}`, input)

  return response.data.item
}

export async function deleteAiTemplate(id: string) {
  await apiClient.delete(`/ai/templates/${id}`)
}

export async function fetchAiApiBindings() {
  const response = await apiClient.get<{ items: AiApiBinding[] }>('/ai/api-bindings')

  return response.data.items
}

export async function saveAiApiBinding(bindingKey: string, input: { apiKey: string }) {
  const response = await apiClient.put<{ item: AiApiBinding }>(`/ai/api-bindings/${bindingKey}`, input)

  return response.data.item
}

export async function testAiTemplate(input: AiTemplatePayload) {
  const response = await apiClient.post<{
    ok: boolean
    message: string
    preview?: string
  }>('/ai/templates/test', input)

  return response.data
}

export async function testAiTemplateStructured(input: AiTemplatePayload) {
  const response = await apiClient.post<{
    ok: boolean
    message: string
    preview?: string
  }>('/ai/templates/test-structured', input)

  return response.data
}

export async function fetchAiFeatures() {
  const response = await apiClient.get<{
    items: AiFeatureItem[]
    templates: Pick<AiTemplate, 'id' | 'providerType' | 'name' | 'models' | 'defaultModel'>[]
  }>('/ai/features')

  return response.data
}

export async function saveAiFeatureBinding(featureKey: string, input: AiFeatureBindingInput) {
  const response = await apiClient.put<{ item: AiFeatureItem }>(`/ai/features/${featureKey}`, input)

  return response.data.item
}

export type AiFeatureBindingInput = {
  templateId: string
  model: string
  temperature: number
  timeoutMs: number
}

export function createEmptyAiTemplateDraft(): AiTemplateDraft {
  return {
    name: '',
    providerType: 'openai-compatible',
    baseUrl: '',
    apiKey: '',
    models: [{
      id: '',
      supportsStructuredOutputs: false,
      visionOverride: 'auto',
      reasoningOverride: 'auto',
      toolCallingOverride: 'auto',
      manualSupportsEmbedding: null,
      manualSupportsRerank: null,
      manualContextWindowTokens: null,
      manualMaxOutputTokens: null,
      supportsVision: false,
      supportsReasoning: false,
      supportsToolCalling: false,
      supportsEmbedding: false,
      supportsRerank: false,
      contextWindowTokens: 128000,
      maxOutputTokens: 16384,
    }],
    defaultModel: '',
    stream: true,
  }
}
