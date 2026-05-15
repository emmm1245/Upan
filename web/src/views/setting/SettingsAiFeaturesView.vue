<!-- 这个文件用于渲染带模块分类和筛选的 AI 功能绑定页。 -->
<template>
  <section class="ai-page">
    <section class="panel module-strip-panel">
      <header class="panel-header">
        <div>
          <span>模块分类</span>
          <div class="section-stats">
            <span>{{ features.length }} 功能</span>
            <span>{{ boundFeatureCount }} 已绑定</span>
          </div>
        </div>
      </header>

      <div class="module-strip-body">
        <button
          v-for="item in moduleTabOptions"
            :key="item.key"
          type="button"
          class="module-tab-button"
          :class="{ 'module-tab-button-active': item.key === activeModuleKey }"
          @click="handleModuleChange(item.key)"
        >
          {{ item.label }}
        </button>
      </div>
    </section>

    <section class="panel content-panel">
        <header class="panel-header panel-header-with-filters">
          <span>功能列表</span>

          <div class="filter-bar">
            <n-input
              :value="keyword"
              clearable
              placeholder="搜索功能名、说明或 key"
              @update:value="handleKeywordChange"
            />

            <n-select
              :value="statusFilter"
              :options="statusOptions"
              class="status-select"
              @update:value="handleStatusChange"
            />
          </div>
        </header>

        <div v-if="loading" class="loading-state">
          <n-spin size="small" />
        </div>

        <n-alert v-else-if="errorMessage" type="error" :show-icon="false" class="top-alert">
          {{ errorMessage }}
        </n-alert>

        <div v-else-if="filteredSections.length === 0" class="empty-state">
          <n-empty description="当前筛选条件下没有功能" />
        </div>

        <div v-else class="section-list">
          <section
            v-for="section in filteredSections"
            :key="section.key"
            class="feature-section"
          >
            <div class="feature-section-header">
              <div>
                <h3 class="feature-section-title">{{ section.label }}</h3>
                <p class="feature-section-description">{{ section.description }}</p>
              </div>

              <span class="count-pill">{{ section.items.length }}</span>
            </div>

            <div class="feature-list">
              <article v-for="feature in section.items" :key="feature.key" class="feature-item">
                <div class="feature-main">
                  <div class="feature-copy">
                    <h4 class="feature-name">{{ feature.name }}</h4>
                    <p class="feature-description">{{ feature.description }}</p>
                  </div>

                  <div class="feature-status">
                    <span v-if="isFeatureDirty(feature)" class="state-pill save-state-dirty">未保存</span>
                    <span class="state-pill" :class="{ 'state-pill-success': feature.binding, 'state-pill-warning': !feature.binding }">
                      {{ feature.binding ? '已绑定' : '未绑定' }}
                    </span>
                  </div>
                </div>

                <div class="feature-form">
                  <div class="field">
                    <label class="field-label">模板</label>
                    <n-select
                      :value="drafts[feature.key]?.templateId ?? null"
                      :options="templateOptions"
                      placeholder="选择模板"
                      @update:value="handleTemplateChange(feature.key, $event)"
                    />
                  </div>

                  <div class="field">
                    <label class="field-label">模型</label>
                    <n-select
                      :value="drafts[feature.key]?.model ?? null"
                      :options="getModelOptions(drafts[feature.key]?.templateId ?? '')"
                      :disabled="!drafts[feature.key]?.templateId"
                      placeholder="先选择模板"
                      @update:value="handleModelChange(feature.key, $event)"
                    />
                  </div>

                  <div class="field">
                    <label class="field-label">温度</label>
                    <n-input-number
                      :value="drafts[feature.key]?.temperature ?? null"
                      :min="0"
                      :max="2"
                      :step="0.1"
                      class="short-number-input"
                      placeholder="默认 0.7"
                      @update:value="handleTemperatureChange(feature.key, $event)"
                    />
                  </div>

                  <div class="field">
                    <label class="field-label">超时时间（秒）</label>
                    <n-input-number
                      :value="drafts[feature.key]?.timeoutSeconds ?? null"
                      :min="1"
                      :step="1"
                      class="short-number-input"
                      placeholder="默认 30"
                      @update:value="handleTimeoutChange(feature.key, $event)"
                    />
                  </div>

                  <div class="field action-field">
                    <n-button
                      type="primary"
                      :loading="savingFeatureKey === feature.key"
                      @click="handleSave(feature.key)"
                    >
                      保存绑定
                    </n-button>
                  </div>
                </div>

                <n-text v-if="feature.binding" depth="3" class="binding-text">
                  当前绑定：{{ getTemplateName(feature.binding.templateId) }} / {{ feature.binding.model }} /
                  temp {{ feature.binding.temperature }} / {{ Math.floor(feature.binding.timeoutMs / 1000) }} 秒
                </n-text>
              </article>
            </div>
          </section>
        </div>
    </section>
</section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  NAlert,
  NButton,
  NEmpty,
  NInput,
  NInputNumber,
  NSelect,
  NSpin,
  NText,
  useMessage,
} from 'naive-ui'

import {
  fetchAiFeatures,
  saveAiFeatureBinding,
  type AiFeatureItem,
} from '../../app/api/ai'
import { studyModules } from '../../app/config/modules'
import { useGenericModulesStore } from '../../app/store/generic-modules'
import { useGlobalSettingsStore } from '../../app/store/global-settings'
import { getErrorMessage } from '../../app/utils/error'

type TemplateOption = {
  id: string
  name: string
  models: Array<{ id: string; supportsStructuredOutputs: boolean; supportsVision: boolean }>
  defaultModel: string
}

type FeatureStatusFilter = 'all' | 'bound' | 'unbound'

type ModuleMeta = {
  key: string
  label: string
  description: string
}

type FeatureSection = {
  key: string
  label: string
  description: string
  items: AiFeatureItem[]
}

const statusOptions = [
  { label: '全部状态', value: 'all' },
  { label: '只看已绑定', value: 'bound' },
  { label: '只看未绑定', value: 'unbound' },
]

const message = useMessage()
const genericModulesStore = useGenericModulesStore()
const globalSettingsStore = useGlobalSettingsStore()
const features = ref<AiFeatureItem[]>([])
const templates = ref<TemplateOption[]>([])
const loading = ref(false)
const errorMessage = ref('')
const savingFeatureKey = ref('')
const activeModuleKey = ref('all')
const keyword = ref('')
const statusFilter = ref<FeatureStatusFilter>('all')
const drafts = reactive<
  Record<string, { templateId: string; model: string; temperature: number | null; timeoutSeconds: number | null }>
>({})

const templateOptions = computed(() =>
  templates.value.map((template) => ({
    label: template.name,
    value: template.id,
  })),
)

const boundFeatureCount = computed(() => features.value.filter((feature) => feature.binding).length)

const featureModuleMetas = computed(() => {
  const metas = new Map<string, ModuleMeta>()

  for (const feature of features.value) {
    if (metas.has(feature.moduleKey)) {
      continue
    }

    metas.set(feature.moduleKey, {
      key: feature.moduleKey,
      label: getCurrentModuleLabel(feature),
      description: getModuleDescription(feature),
    })
  }

  return Array.from(metas.values())
})

const orderedFeatureModules = computed(() => {
  const featureModuleKeys = new Set(featureModuleMetas.value.map((module) => module.key))

  return globalSettingsStore.orderModules([
    ...studyModules,
    ...genericModulesStore.runtimeModules,
  ]).filter((module) => featureModuleKeys.has(module.key))
})

const moduleMetas = computed(() => {
  const metaMap = new Map(featureModuleMetas.value.map((module) => [module.key, module]))
  const orderedMetas = orderedFeatureModules.value
    .map((module) => metaMap.get(module.key))
    .filter((module): module is ModuleMeta => Boolean(module))
  const orderedKeys = new Set(orderedMetas.map((module) => module.key))

  return [
    ...orderedMetas,
    ...featureModuleMetas.value.filter((module) => !orderedKeys.has(module.key)),
  ]
})

const moduleTabOptions = computed(() => [
  { label: `全部功能 (${features.value.length})`, key: 'all' },
  ...moduleMetas.value
    .map((module) => ({
      label: `${module.label} (${features.value.filter((feature) => feature.moduleKey === module.key).length})`,
      key: module.key,
    })),
])

const filteredSections = computed<FeatureSection[]>(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase()
  const matchedItems = features.value.filter((feature) => {
    const matchesModule =
      activeModuleKey.value === 'all' || feature.moduleKey === activeModuleKey.value
    const matchesKeyword =
      !normalizedKeyword ||
      feature.name.toLowerCase().includes(normalizedKeyword) ||
      feature.description.toLowerCase().includes(normalizedKeyword) ||
      feature.key.toLowerCase().includes(normalizedKeyword)
    const matchesStatus =
      statusFilter.value === 'all' ||
      (statusFilter.value === 'bound' && !!feature.binding) ||
      (statusFilter.value === 'unbound' && !feature.binding)

    return matchesModule && matchesKeyword && matchesStatus
  })

  if (activeModuleKey.value !== 'all') {
    const module = moduleMetas.value.find((item) => item.key === activeModuleKey.value)

    return module && matchedItems.length
      ? [
          {
            key: module.key,
            label: module.label,
            description: module.description,
            items: matchedItems,
          },
        ]
      : []
  }

  return moduleMetas.value
    .map((module) => ({
      key: module.key,
      label: module.label,
      description: module.description,
      items: matchedItems.filter((feature) => feature.moduleKey === module.key),
    }))
    .filter((section) => section.items.length > 0)
})

onMounted(() => {
  if (!genericModulesStore.loaded) {
    void genericModulesStore.loadModules()
  }

  void loadFeatures()
})

async function loadFeatures() {
  loading.value = true
  errorMessage.value = ''

  try {
    const data = await fetchAiFeatures()
    features.value = data.items
    templates.value = data.templates

    for (const feature of data.items) {
      drafts[feature.key] = {
        templateId: feature.binding?.templateId ?? '',
        model: feature.binding?.model ?? '',
        temperature: feature.binding?.temperature ?? 0.7,
        timeoutSeconds: Math.max(1, Math.floor((feature.binding?.timeoutMs ?? 30000) / 1000)),
      }
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '加载功能绑定失败。')
  } finally {
    loading.value = false
  }
}

function handleModuleChange(value: string) {
  activeModuleKey.value = value === 'all' || moduleMetas.value.some((module) => module.key === value) ? value : 'all'
}

function handleKeywordChange(value: string) {
  keyword.value = value
}

function handleStatusChange(value: FeatureStatusFilter) {
  statusFilter.value = value
}

function handleTemplateChange(featureKey: string, value: string | null) {
  const templateId = value ?? ''
  const template = templates.value.find((item) => item.id === templateId)

  drafts[featureKey] = {
    templateId,
    model: template && template.models.some((model) => model.id === (drafts[featureKey]?.model ?? ''))
      ? drafts[featureKey]!.model
      : (template?.defaultModel ?? ''),
    temperature: drafts[featureKey]?.temperature ?? null,
    timeoutSeconds: drafts[featureKey]?.timeoutSeconds ?? null,
  }
}

function handleModelChange(featureKey: string, value: string | null) {
  drafts[featureKey] = {
    templateId: drafts[featureKey]?.templateId ?? '',
    model: value ?? '',
    temperature: drafts[featureKey]?.temperature ?? null,
    timeoutSeconds: drafts[featureKey]?.timeoutSeconds ?? null,
  }
}

function handleTemperatureChange(featureKey: string, value: number | null) {
  drafts[featureKey] = {
    templateId: drafts[featureKey]?.templateId ?? '',
    model: drafts[featureKey]?.model ?? '',
    temperature: value,
    timeoutSeconds: drafts[featureKey]?.timeoutSeconds ?? null,
  }
}

function handleTimeoutChange(featureKey: string, value: number | null) {
  drafts[featureKey] = {
    templateId: drafts[featureKey]?.templateId ?? '',
    model: drafts[featureKey]?.model ?? '',
    temperature: drafts[featureKey]?.temperature ?? null,
    timeoutSeconds: value,
  }
}

function getModelOptions(templateId: string) {
  const template = templates.value.find((item) => item.id === templateId)

  return (template?.models ?? []).map((model) => ({
    label: model.id,
    value: model.id,
  }))
}

function getTemplateName(templateId: string) {
  return templates.value.find((item) => item.id === templateId)?.name ?? '未知模板'
}

function isFeatureDirty(feature: AiFeatureItem) {
  const draft = drafts[feature.key]

  if (!draft) {
    return false
  }

  const binding = feature.binding
  const expectedTemplateId = binding?.templateId ?? ''
  const expectedModel = binding?.model ?? ''
  const expectedTemperature = binding?.temperature ?? 0.7
  const expectedTimeoutSeconds = binding ? Math.max(1, Math.floor(binding.timeoutMs / 1000)) : 30

  return (
    draft.templateId !== expectedTemplateId ||
    draft.model !== expectedModel ||
    draft.temperature !== expectedTemperature ||
    draft.timeoutSeconds !== expectedTimeoutSeconds
  )
}

function getCurrentModuleLabel(feature: AiFeatureItem) {
  if (!feature.moduleKey.startsWith('generic:')) {
    return feature.moduleLabel
  }

  const moduleId = feature.moduleKey.slice('generic:'.length)

  return genericModulesStore.findModuleById(moduleId)?.name ?? feature.moduleLabel
}

async function handleSave(featureKey: string) {
  const draft = drafts[featureKey]

  if (!draft?.templateId || !draft.model) {
    message.error('请先选择模板和模型。')
    return
  }

  if (draft.temperature === null || draft.timeoutSeconds === null) {
    message.error('请填写完整的温度和超时时间。')
    return
  }

  if (draft.temperature < 0 || draft.temperature > 2) {
    message.error('Temperature 需要在 0 到 2 之间。')
    return
  }

  if (draft.timeoutSeconds < 1) {
    message.error('超时时间至少为 1 秒。')
    return
  }

  savingFeatureKey.value = featureKey
  errorMessage.value = ''

  try {
    const item = await saveAiFeatureBinding(featureKey, {
      templateId: draft.templateId,
      model: draft.model,
      temperature: draft.temperature,
      timeoutMs: Math.max(1000, Math.floor(draft.timeoutSeconds * 1000)),
    })
    const index = features.value.findIndex((feature) => feature.key === featureKey)

    if (index >= 0) {
      features.value[index] = item
    }

    message.success('绑定已保存。')
  } catch (error) {
    message.error(getErrorMessage(error, '保存绑定失败。'))
  } finally {
    savingFeatureKey.value = ''
  }
}

function getModuleDescription(feature: AiFeatureItem) {
  if (feature.moduleKey.startsWith('generic:')) {
    return `${getCurrentModuleLabel(feature)}模块的 AI 功能。`
  }

  switch (feature.moduleKey) {
    case 'english':
      return '英语相关的 AI 功能，比如文章生成、背诵例句。'
    case 'math':
      return '数学相关的 AI 功能，比如标签推荐、题目生成。'
    case 'uagent':
      return 'UAgent 沉浸式工作台使用的主 Agent 能力与后续工具链绑定。'
    case 'bookshelf':
      return '书架相关的 AI 功能。'
    case 'demo':
      return '不归属于某个学科的通用 AI 功能。'
    default:
      return '暂时无法识别模块前缀的功能。'
  }
}

</script>

<style scoped>
.ai-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  --features-subtle-bg: color-mix(in srgb, var(--upan-panel-bg) 74%, transparent);
  --features-row-hover: color-mix(in srgb, var(--upan-accent) 8%, var(--upan-surface-bg));
  --features-hairline: color-mix(in srgb, var(--upan-panel-border) 62%, transparent);
}



.panel {
  border: 1px solid var(--features-hairline);
  border-radius: 18px;
  background: var(--features-subtle-bg);
  box-shadow: var(--upan-panel-shadow);
  overflow: visible;
}

.module-strip-body {
  padding: 10px 14px 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.module-tab-button {
  min-height: 32px;
  border: 0;
  border-radius: 999px;
  padding: 0 12px;
  background: transparent;
  color: var(--upan-muted-text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}

.module-tab-button:hover {
  background: var(--features-row-hover);
  color: var(--upan-strong-text);
}

.module-tab-button-active {
  background: color-mix(in srgb, var(--upan-accent) 14%, var(--upan-surface-bg));
  color: color-mix(in srgb, var(--upan-accent) 82%, var(--upan-strong-text));
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.section-stats {
  display: flex;
  gap: 10px;
  color: var(--upan-soft-text);
  font-size: 12px;
  margin-top: 4px;
}

.panel-header-with-filters {
  align-items: flex-start;
}

.filter-bar {
  display: grid;
  grid-template-columns: minmax(240px, 320px) 160px;
  gap: 12px;
}

.status-select {
  min-width: 0;
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: 24px;
}

.top-alert {
  margin: 18px 22px 0;
}

.section-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 18px 20px;
}

.feature-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.feature-section-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.feature-section-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.feature-section-description {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--upan-muted-text);
  line-height: 1.5;
}

.feature-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.feature-item {
  padding: 14px;
  border-radius: 14px;
  background: transparent;
  transition: background 0.16s ease;
}

.feature-item:hover {
  background: var(--features-row-hover);
}

.feature-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.feature-copy {
  min-width: 0;
}

.feature-name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.feature-description {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--upan-muted-text);
  line-height: 1.5;
}

.feature-form {
  display: grid;
  grid-template-columns: minmax(220px, 1.2fr) minmax(220px, 1.2fr) 120px 140px auto;
  gap: 12px;
  margin-top: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-muted-text);
}

.action-field {
  align-self: end;
}

.short-number-input {
  width: 100%;
}

.binding-text {
  display: block;
  margin-top: 10px;
  font-size: 12px;
}

.feature-status {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.count-pill,
.state-pill {
  min-height: 24px;
  border-radius: 999px;
  padding: 3px 9px;
  display: inline-flex;
  align-items: center;
  background: color-mix(in srgb, var(--upan-surface-bg) 72%, transparent);
  color: var(--upan-muted-text);
  font-size: 12px;
  font-weight: 600;
}

.state-pill-success {
  color: var(--upan-state-success);
}

.state-pill-warning {
  color: var(--upan-state-warning);
}

.save-state-dirty {
  color: var(--upan-state-warning);
}

@media (max-width: 960px) {
  .filter-bar,
  .feature-form {
    grid-template-columns: 1fr;
  }

  .action-field {
    align-self: auto;
  }
}

@media (max-width: 768px) {
  .page-toolbar,
  .panel-header,
  .feature-section-header,
  .feature-main {
    flex-direction: column;
  }
}
</style>
