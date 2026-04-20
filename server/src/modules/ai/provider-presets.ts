// 这个文件用于定义 AI 供应商预设及模板创建规则。
export type AiProviderType =
  | 'deepseek'
  | 'volcengine'
  | 'siliconflow'
  | 'modelscope'
  | 'openai-compatible'

export type AiProviderPreset = {
  type: AiProviderType
  name: string
  baseUrl: string
  stream: boolean
  isPreset: boolean
}

const presetList: AiProviderPreset[] = [
  {
    type: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    stream: true,
    isPreset: true,
  },
  {
    type: 'volcengine',
    name: '火山引擎',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    stream: true,
    isPreset: true,
  },
  {
    type: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    stream: true,
    isPreset: true,
  },
  {
    type: 'modelscope',
    name: 'ModelScope 魔搭',
    baseUrl: 'https://api-inference.modelscope.cn/v1',
    stream: true,
    isPreset: true,
  },
  {
    type: 'openai-compatible',
    name: 'OpenAI Compatible',
    baseUrl: '',
    stream: true,
    isPreset: false,
  },
] as const

const presetMap = new Map(presetList.map((item) => [item.type, item]))

export function listAiProviderPresets() {
  return presetList.map((item) => ({ ...item }))
}

export function getAiProviderPreset(type: string) {
  return presetMap.get(type as AiProviderType) ?? null
}

export function isAiProviderType(value: unknown): value is AiProviderType {
  return typeof value === 'string' && presetMap.has(value as AiProviderType)
}

export function isPresetAiProviderType(type: AiProviderType) {
  return type !== 'openai-compatible'
}

export function buildPresetTemplateId(type: Exclude<AiProviderType, 'openai-compatible'>) {
  return `ai-provider-${type}`
}
