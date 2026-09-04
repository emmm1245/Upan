// 这个文件用于封装 AI 模块的基础数据库读取逻辑。
import { getDatabase } from '../../db/database'
import {
  getGenericPointSensitivityFeatureKey,
  getGenericTagSuggestFeatureKey,
  listGenericModules,
} from '../generic-module/repository'
import { aiFeatureDefinitions, findAiFeatureDefinition } from './feature-definitions'
import { applyResolvedCapabilitiesToModel } from './model-capabilities'
import { buildPresetTemplateId, getAiProviderPreset, isPresetAiProviderType, type AiProviderType } from './provider-presets'
import type { AiFeatureBindingInput, AiTemplateInput, AiTemplateModelInput } from './validation'

export type AiTemplateModelRecord = AiTemplateModelInput
  & {
    supportsVision: boolean
    supportsReasoning: boolean
    supportsEmbedding: boolean
    supportsRerank: boolean
    contextWindowTokens: number
    maxOutputTokens: number
  }

export type AiTemplateRecord = {
  id: string
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModelRecord[]
  defaultModel: string
  stream: boolean
  isPreset: boolean
}

export type AiApiBindingRecord = {
  key: string
  name: string
  description: string
  apiKey: string
}

export type AiFeatureBindingRecord = {
  featureKey: string
  templateId: string
  model: string
  temperature: number
  timeoutMs: number
}

export type AiFeatureRecord = {
  key: string
  name: string
  description: string
  moduleKey: string
  moduleLabel: string
  binding: AiFeatureBindingRecord | null
}

type TemplateRow = {
  id: string
  provider_type: string
  name: string
  base_url: string
  api_key: string
  models_json: string
  default_model: string
  stream: number
  supports_structured_outputs: number
}

type ApiBindingRow = {
  binding_key: string
  api_key: string
}

type BindingRow = {
  feature_key: string
  template_id: string
  model: string
  temperature: number
  timeout_ms: number
}

export function listAiTemplates(): AiTemplateRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT *
      FROM ai_templates
      ORDER BY CASE WHEN provider_type = 'openai-compatible' THEN 1 ELSE 0 END ASC, name ASC
    `)
    .all() as TemplateRow[]

  return rows.map(mapTemplateRow)
}

const aiApiBindingDefinitions = [
  {
    key: 'tavily',
    name: 'Tavily API',
    description: '提供联网能力。',
  },
  {
    key: 'mineru',
    name: 'MinerU Token',
    description: '用于PDF解析。',
  },
  {
    key: 'maimemo',
    name: '墨墨背单词 Token',
    description: '用于同步墨墨背单词中的当日模糊和忘记词。',
  },
] as const

export function listAiApiBindings(): AiApiBindingRecord[] {
  const db = getDatabase()
  const rows = db
    .prepare('SELECT binding_key, api_key FROM ai_api_bindings')
    .all() as ApiBindingRow[]
  const rowMap = new Map(rows.map((row) => [row.binding_key, row]))

  return aiApiBindingDefinitions.map((definition) => ({
    ...definition,
    apiKey: rowMap.get(definition.key)?.api_key ?? '',
  }))
}

export function getAiApiBindingByKey(bindingKey: string) {
  return listAiApiBindings().find((item) => item.key === bindingKey) ?? null
}

export function saveAiApiBinding(bindingKey: string, apiKey: string) {
  const definition = getAiApiBindingByKey(bindingKey)

  if (!definition) {
    return null
  }

  const db = getDatabase()
  db.prepare(`
      INSERT INTO ai_api_bindings (binding_key, api_key, updated_at)
      VALUES (@binding_key, @api_key, @updated_at)
      ON CONFLICT(binding_key) DO UPDATE SET
        api_key = excluded.api_key,
        updated_at = excluded.updated_at
    `)
    .run({
      binding_key: bindingKey,
      api_key: apiKey,
      updated_at: new Date().toISOString(),
    })

  return getAiApiBindingByKey(bindingKey)
}

export function hasAiApiBindingDefinition(bindingKey: string) {
  return aiApiBindingDefinitions.some((item) => item.key === bindingKey)
}

export function listAiFeatures(): AiFeatureRecord[] {
  const db = getDatabase()
  const bindingRows = db
    .prepare('SELECT feature_key, template_id, model, temperature, timeout_ms FROM ai_feature_bindings')
    .all() as BindingRow[]

  const bindings = new Map(
    bindingRows.map((row) => [
      row.feature_key,
      {
        featureKey: row.feature_key,
        templateId: row.template_id,
        model: row.model,
        temperature: row.temperature,
        timeoutMs: row.timeout_ms,
      },
    ]),
  )

  return [
    ...aiFeatureDefinitions.map((definition) => ({
      ...definition,
      moduleKey: getStaticFeatureModuleKey(definition.key),
      moduleLabel: getStaticFeatureModuleLabel(definition.key),
      binding: bindings.get(definition.key) ?? null,
    })),
    ...listGenericModules().flatMap((module) => {
      const key = getGenericTagSuggestFeatureKey(module.id)
      const sensitivityKey = getGenericPointSensitivityFeatureKey(module.id)

      return [
        {
          key,
          name: `${module.name}标签推荐`,
          description: `用于根据${module.name}错题或知识点内容，从现有标签中推荐最多三个合适标签。`,
          moduleKey: `generic:${module.id}`,
          moduleLabel: module.name,
          binding: bindings.get(key) ?? null,
        },
        {
          key: sensitivityKey,
          name: `${module.name}敏感度测试`,
          description: `用于读取${module.name}知识点并逐条生成联想型简短问答卡片，训练看到线索就能立刻想到相关概念、规则或判断依据。`,
          moduleKey: `generic:${module.id}`,
          moduleLabel: module.name,
          binding: bindings.get(sensitivityKey) ?? null,
        },
      ]
    }),
  ]
}

export function createAiTemplate(id: string, input: AiTemplateInput): AiTemplateRecord {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO ai_templates (
        id,
        provider_type,
        name,
        base_url,
        api_key,
        models_json,
        default_model,
        stream,
        supports_structured_outputs
      )
      VALUES (
        @id,
        @provider_type,
        @name,
        @base_url,
        @api_key,
        @models_json,
        @default_model,
        @stream,
        @supports_structured_outputs
      )
    `,
  ).run({
    id,
    provider_type: input.providerType,
    name: input.name,
    base_url: input.baseUrl,
    api_key: input.apiKey,
    models_json: JSON.stringify(input.models),
    default_model: input.defaultModel,
    stream: input.stream ? 1 : 0,
    supports_structured_outputs: 0,
  })

  return getAiTemplateById(id)!
}

export function updateAiTemplate(id: string, input: AiTemplateInput) {
  const db = getDatabase()
  const result = db
    .prepare(
      `
        UPDATE ai_templates
        SET name = @name,
            provider_type = @provider_type,
            base_url = @base_url,
            api_key = @api_key,
            models_json = @models_json,
            default_model = @default_model,
            stream = @stream,
            supports_structured_outputs = @supports_structured_outputs
        WHERE id = @id
      `,
    )
    .run({
      id,
      provider_type: input.providerType,
      name: input.name,
      base_url: input.baseUrl,
      api_key: input.apiKey,
      models_json: JSON.stringify(input.models),
      default_model: input.defaultModel,
      stream: input.stream ? 1 : 0,
      supports_structured_outputs: 0,
    })

  return result.changes > 0 ? getAiTemplateById(id) ?? null : null
}

export function getAiTemplateById(id: string) {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM ai_templates WHERE id = ?').get(id) as TemplateRow | undefined

  return row ? mapTemplateRow(row) : null
}

export function deleteAiTemplate(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM ai_templates WHERE id = ?').run(id)

  return result.changes > 0
}

export function countBindingsByTemplateId(templateId: string) {
  const db = getDatabase()
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM ai_feature_bindings WHERE template_id = ?')
    .get(templateId) as { count: number }

  return row.count
}

export function saveAiFeatureBinding(featureKey: string, input: AiFeatureBindingInput) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO ai_feature_bindings (feature_key, template_id, model, temperature, timeout_ms)
      VALUES (@feature_key, @template_id, @model, @temperature, @timeout_ms)
      ON CONFLICT(feature_key) DO UPDATE SET
        template_id = excluded.template_id,
        model = excluded.model,
        temperature = excluded.temperature,
        timeout_ms = excluded.timeout_ms
    `,
  ).run({
    feature_key: featureKey,
    template_id: input.templateId,
    model: input.model,
    temperature: input.temperature,
    timeout_ms: input.timeoutMs,
  })

  return listAiFeatures().find((item) => item.key === featureKey) ?? null
}

export function hasAiFeatureDefinition(featureKey: string) {
  return Boolean(findAiFeatureDefinition(featureKey) || findGenericFeatureDefinition(featureKey))
}

export function getAiFeatureBindingByKey(featureKey: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT feature_key, template_id, model, temperature, timeout_ms
        FROM ai_feature_bindings
        WHERE feature_key = ?
      `,
    )
    .get(featureKey) as BindingRow | undefined

  if (!row) {
    return null
  }

  return {
    featureKey: row.feature_key,
    templateId: row.template_id,
    model: row.model,
    temperature: row.temperature,
    timeoutMs: row.timeout_ms,
  }
}

function mapTemplateRow(row: TemplateRow): AiTemplateRecord {
  const parsedModels = JSON.parse(row.models_json) as unknown
  const models = normalizeStoredModels(parsedModels, Boolean(row.supports_structured_outputs))
  const providerType = normalizeProviderType(row.provider_type)
  const preset = getAiProviderPreset(providerType)

  return {
    id: row.id,
    providerType,
    name: row.name || preset?.name || '',
    baseUrl: row.base_url || preset?.baseUrl || '',
    apiKey: row.api_key,
    models,
    defaultModel: models.some((model) => model.id === row.default_model) ? row.default_model : (models[0]?.id ?? ''),
    stream: Boolean(row.stream),
    isPreset: isPresetTemplateRow(row.id, providerType),
  }
}

function findGenericFeatureDefinition(featureKey: string) {
  return listGenericModules().find((module) => (
    getGenericTagSuggestFeatureKey(module.id) === featureKey
    || getGenericPointSensitivityFeatureKey(module.id) === featureKey
  )) ?? null
}

function getStaticFeatureModuleKey(featureKey: string) {
  return featureKey.split('.')[0] || 'other'
}

function getStaticFeatureModuleLabel(featureKey: string) {
  const moduleKey = getStaticFeatureModuleKey(featureKey)

  switch (moduleKey) {
    case 'english':
      return '英语'
    case 'math':
      return '数学'
    case 'uagent':
      return 'UAgent'
    case 'bookshelf':
      return '书架'
    case 'demo':
      return '通用'
    default:
      return '其他'
  }
}

function normalizeStoredModels(value: unknown, legacyStructuredFlag: boolean): AiTemplateModelRecord[] {
  if (!Array.isArray(value)) {
    return []
  }

  const models: AiTemplateModelInput[] = []

  for (const item of value) {
    if (typeof item === 'string') {
      const id = item.trim()

      if (id) {
        models.push({
          id,
          supportsStructuredOutputs: legacyStructuredFlag,
        })
      }

      continue
    }

    if (typeof item !== 'object' || item === null) {
      continue
    }

    const id = typeof item.id === 'string' ? item.id.trim() : ''

    if (!id) {
      continue
    }

    models.push({
      id,
      supportsStructuredOutputs: Boolean((item as { supportsStructuredOutputs?: unknown }).supportsStructuredOutputs),
      reasoningOverride: normalizeOverrideValue((item as { reasoningOverride?: unknown }).reasoningOverride),
      ...(typeof (item as { manualContextWindowTokens?: unknown }).manualContextWindowTokens === 'number'
        ? { manualContextWindowTokens: Number((item as { manualContextWindowTokens?: unknown }).manualContextWindowTokens) }
        : {}),
      ...(typeof (item as { manualSupportsEmbedding?: unknown }).manualSupportsEmbedding === 'boolean'
        ? { manualSupportsEmbedding: Boolean((item as { manualSupportsEmbedding?: unknown }).manualSupportsEmbedding) }
        : {}),
      ...(typeof (item as { manualSupportsRerank?: unknown }).manualSupportsRerank === 'boolean'
        ? { manualSupportsRerank: Boolean((item as { manualSupportsRerank?: unknown }).manualSupportsRerank) }
        : {}),
      ...(typeof (item as { manualMaxOutputTokens?: unknown }).manualMaxOutputTokens === 'number'
        ? { manualMaxOutputTokens: Number((item as { manualMaxOutputTokens?: unknown }).manualMaxOutputTokens) }
        : {}),
    })
  }

  return models.map((model) => applyResolvedCapabilitiesToModel(model))
}

function normalizeOverrideValue(explicitValue: unknown) {
  if (explicitValue === 'auto' || explicitValue === 'enabled' || explicitValue === 'disabled') {
    return explicitValue
  }

  return 'auto'
}

function normalizeProviderType(value: unknown): AiProviderType {
  if (value === 'deepseek' || value === 'volcengine' || value === 'siliconflow' || value === 'modelscope') {
    return value
  }

  return 'openai-compatible'
}

function isPresetTemplateRow(id: string, providerType: AiProviderType) {
  if (!isPresetAiProviderType(providerType)) {
    return false
  }

  return id === buildPresetTemplateId(providerType)
}
