<!-- 这个文件用于渲染 AI 供应商配置页与 openai-compatible 自定义模板列表。 -->
<template>
  <section class="ai-page">
    <header class="page-header">
      <div class="page-copy">
        <h2 class="page-title">AI 模板</h2>
        <p class="page-description">管理供应商、密钥和模型能力。</p>
      </div>
      <div class="page-stats">
        <span>{{ presetTemplates.length }} 预设</span>
        <span>{{ customTemplates.length }} 兼容</span>
      </div>
    </header>

    <div class="page-layout">
      <aside class="sidebar">
        <section class="sidebar-section">
          <div class="section-head">
            <div>
              <h3 class="section-title">供应商</h3>
            </div>
          </div>
          <div class="provider-list">
            <button
              v-for="template in presetTemplates"
              :key="template.id"
              type="button"
              class="provider-item"
              :class="{ 'provider-item-active': template.id === selectedTemplateId }"
              @click="handleSelect(template.id)"
            >
              <div class="provider-main">
                <span class="provider-avatar">{{ readProviderAvatar(template.providerType) }}</span>
                <div class="provider-copy">
                  <span class="provider-name">{{ template.name }}</span>
                  <span class="provider-meta">{{ readProviderLabel(template.providerType) }}</span>
                </div>
              </div>
              <span class="provider-status" :class="{ 'provider-status-empty': template.models.length === 0 }">
                {{ template.models.length > 0 ? template.models.length : '!' }}
              </span>
            </button>
          </div>
        </section>

        <section class="sidebar-section">
          <div class="section-head">
            <div>
              <h3 class="section-title">兼容端点</h3>
            </div>
            <n-button quaternary circle size="small" title="新建模板" @click="handleCreate">
              <template #icon>
                <n-icon><AddOutline /></n-icon>
              </template>
            </n-button>
          </div>

          <div class="custom-search">
            <n-input
              v-model:value="templateSearch"
              placeholder="搜索模板"
              clearable
            />
          </div>

          <div v-if="loading" class="empty-state">
            <n-spin size="small" />
          </div>
          <div v-else-if="filteredCustomTemplates.length === 0" class="empty-state">
            <n-text depth="3">{{ customTemplates.length === 0 ? '还没有自定义兼容模板。' : '没有匹配的模板。' }}</n-text>
          </div>
          <div v-else class="provider-list">
            <button
              v-for="template in filteredCustomTemplates"
              :key="template.id"
              type="button"
              class="provider-item"
              :class="{ 'provider-item-active': template.id === selectedTemplateId }"
              @click="handleSelect(template.id)"
            >
              <div class="provider-main">
                <span class="provider-avatar">{{ readTemplateAvatar(template.name) }}</span>
                <div class="provider-copy">
                  <span class="provider-name">{{ template.name }}</span>
                  <span class="provider-meta">{{ template.baseUrl || '未填写地址' }}</span>
                </div>
              </div>
              <span class="provider-status" :class="{ 'provider-status-empty': template.models.length === 0 }">
                {{ template.models.length > 0 ? template.models.length : '!' }}
              </span>
            </button>
          </div>
        </section>
      </aside>

      <section class="editor">
        <header class="editor-header">
          <div>
            <div class="editor-headline">
              <h3 class="editor-title">{{ editorTitle }}</h3>
              <span class="editor-provider">{{ readProviderLabel(draft.providerType) }}</span>
            </div>
            <p class="editor-hint">{{ editorHint }}</p>
          </div>
          <div class="editor-state">
            <span class="state-pill" :class="{ 'state-pill-active': draft.stream }">流式</span>
            <span class="state-pill" :class="{ 'state-pill-active': getDefaultDraftModelStructuredSupport() }">Schema</span>
            <span class="save-state" :class="`save-state-${saveStatus}`">{{ saveStatusLabel }}</span>
          </div>
        </header>

        <n-form label-placement="top" class="editor-form">
          <section class="form-section">
            <div class="form-section-head">
              <h4 class="form-section-title">基础配置</h4>
            </div>
            <div class="setting-list">
              <label class="config-row">
                <span class="config-label">模板名</span>
                <n-input v-model:value="draft.name" placeholder="例如：DeepSeek 主账号" />
              </label>
              <label class="config-row">
                <span class="config-label">接口地址</span>
                <n-input v-model:value="draft.baseUrl" placeholder="https://api.openai.com/v1" />
              </label>
              <label class="config-row">
                <span class="config-label">API Key</span>
                <n-input
                  v-model:value="draft.apiKey"
                  type="password"
                  show-password-on="click"
                  placeholder="请输入密钥"
                />
              </label>
            </div>
          </section>

          <section class="form-section">
            <div class="form-section-head models-head">
              <div>
                <h4 class="form-section-title">模型列表</h4>
              </div>
              <n-button quaternary size="small" @click="handleAddModel">
                <template #icon>
                  <n-icon><AddOutline /></n-icon>
                </template>
                新增
              </n-button>
            </div>

            <div v-if="draft.models.length === 0" class="empty-models">
              <n-text depth="3">当前还没有模型，先新增一个再保存。</n-text>
            </div>

            <div v-else class="model-list">
              <article
                v-for="(model, index) in draft.models"
                :key="`${model.id}-${index}`"
                class="model-item"
                :class="{ 'model-item-default': model.id === draft.defaultModel }"
              >
                <div class="model-main">
                  <div class="model-copy">
                    <div class="model-line">
                      <span class="model-name">{{ model.id || '未命名模型' }}</span>
                      <n-tooltip v-if="model.id === draft.defaultModel" trigger="hover">
                        <template #trigger>
                          <span class="model-default">
                            <n-icon><Star /></n-icon>
                          </span>
                        </template>
                        默认模型
                      </n-tooltip>
                    </div>
                    <div class="model-stats compact">
                      <span>窗口 {{ formatTokenCount(model.contextWindowTokens ?? 0) }}</span>
                      <span>输出 {{ formatTokenCount(model.maxOutputTokens ?? 0) }}</span>
                      <span>{{ getModelCapabilitySummary(model) }}</span>
                    </div>
                  </div>
                  <div class="model-actions">
                    <div class="capability-icons">
                      <n-tooltip v-if="model.supportsStructuredOutputs" trigger="hover">
                        <template #trigger>
                          <span class="capability-dot json-icon capability-dot-active">
                            <n-icon :size="18"><Json /></n-icon>
                          </span>
                        </template>
                        支持 Schema JSON
                      </n-tooltip>
                      <n-tooltip v-if="model.supportsToolCalling" trigger="hover">
                        <template #trigger>
                          <span class="capability-dot capability-dot-active">
                            <n-icon><Tools /></n-icon>
                          </span>
                        </template>
                        工具调用
                      </n-tooltip>
                      <n-tooltip v-if="model.supportsReasoning" trigger="hover">
                        <template #trigger>
                          <span class="capability-dot capability-dot-active">
                            <n-icon><SparklesOutline /></n-icon>
                          </span>
                        </template>
                        推理
                      </n-tooltip>
                      <n-tooltip v-if="model.supportsVision" trigger="hover">
                        <template #trigger>
                          <span class="capability-dot capability-dot-active">
                            <n-icon><EyeOutline /></n-icon>
                          </span>
                        </template>
                        视觉
                      </n-tooltip>
                    </div>

                    <n-button
                      size="small"
                      quaternary
                      circle
                      :loading="structuredTestingIndex === index"
                      title="模型设置"
                      @click="openModelSettings(index)"
                    >
                      <template #icon>
                        <n-icon><SettingsOutline /></n-icon>
                      </template>
                    </n-button>

                    <n-dropdown
                      trigger="click"
                      :options="buildModelActionOptions(index)"
                      @select="handleModelAction"
                    >
                      <n-button size="small" quaternary circle title="更多操作" @click.stop>
                        <template #icon>
                          <n-icon><EllipsisHorizontal /></n-icon>
                        </template>
                      </n-button>
                    </n-dropdown>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <section class="form-section">
            <div class="setting-row compact-row">
              <div>
                <h4 class="form-section-title">默认流式请求</h4>
              </div>
              <n-switch v-model:value="draft.stream" />
            </div>
            <div class="setting-row compact-row">
              <div>
                <h4 class="form-section-title">Schema JSON</h4>
                <p class="form-section-copy">默认模型：{{ draft.defaultModel || '未设置' }}</p>
                <n-text
                  v-if="structuredCapabilityMessage"
                  depth="3"
                  :class="structuredCapabilityStatus === 'error' ? 'capability-error' : structuredCapabilityStatus === 'success' ? 'capability-success' : ''"
                >
                  {{ structuredCapabilityMessage }}
                </n-text>
              </div>
              <span class="state-pill" :class="{ 'state-pill-active': getDefaultDraftModelStructuredSupport() }">
                {{ getDefaultDraftModelStructuredSupport() ? '已启用' : '未启用' }}
              </span>
            </div>
          </section>

          <n-alert v-if="errorMessage" type="error" :show-icon="false">{{ errorMessage }}</n-alert>
          <n-alert v-if="successMessage" type="success" :show-icon="false">{{ successMessage }}</n-alert>

          <div class="form-actions">
            <n-button :loading="testing" @click="handleTest">测试连接</n-button>
            <n-button
              type="primary"
              :loading="saving"
              :disabled="saveStatus === 'saved'"
              @click="handleSave"
            >
              {{ saveActionLabel }}
            </n-button>
            <n-button
              v-if="selectedTemplate && !selectedTemplate.isPreset"
              type="error"
              tertiary
              :loading="deleting"
              @click="handleDelete"
            >
              删除模板
            </n-button>
          </div>
        </n-form>
      </section>
    </div>

    <n-modal v-model:show="showModelSettings" preset="card" class="model-settings-modal" :bordered="false">
      <template #header>
        <div class="model-settings-title">编辑模型</div>
      </template>
      <template v-if="editingModelIndex >= 0 && editingModel">
        <div class="model-settings-body">
          <div class="model-settings-section">
            <label class="field-label">模型 ID</label>
            <n-input
              :value="editingModel.id"
              placeholder="请输入模型名"
              @update:value="handleModelChange(editingModelIndex, $event)"
            />
          </div>

          <div class="model-settings-meta">
            <span class="state-pill" :class="{ 'state-pill-active': editingModel.supportsStructuredOutputs }">Schema</span>
            <span v-if="editingModel.supportsToolCalling" class="state-pill state-pill-active">工具</span>
            <span v-if="editingModel.supportsReasoning" class="state-pill state-pill-active">推理</span>
            <span v-if="editingModel.supportsVision" class="state-pill state-pill-active">视觉</span>
          </div>

          <div class="model-stats">
            <span>窗口 {{ formatTokenCount(editingModel.contextWindowTokens ?? 0) }}</span>
            <span>输出 {{ formatTokenCount(editingModel.maxOutputTokens ?? 0) }}</span>
            <span>{{ getModelCapabilitySummary(editingModel) }}</span>
          </div>

          <div class="model-settings-section">
            <label class="field-label">快捷操作</label>
            <div class="model-actions">
              <n-button size="small" secondary :disabled="!editingModel.id || editingModel.id === draft.defaultModel" @click="handleSetDefaultModel(editingModelIndex)">
                设为默认
              </n-button>
              <n-button size="small" secondary :disabled="!editingModel.id" @click="handleToggleVisionSupport(editingModelIndex)">
                {{ editingModel.supportsVision ? '关闭视觉' : '开启视觉' }}
              </n-button>
              <n-button size="small" secondary :loading="structuredTestingIndex === editingModelIndex" :disabled="!editingModel.id" @click="handleStructuredTest(editingModelIndex)">
                检测 Schema
              </n-button>
            </div>
          </div>

          <div class="model-override-grid">
            <div class="override-item">
              <span class="override-label">视觉识别</span>
              <n-select
                :value="editingModel.visionOverride"
                :options="capabilityOverrideOptions"
                size="small"
                @update:value="handleCapabilityOverrideChange(editingModelIndex, 'visionOverride', $event)"
              />
            </div>
            <div class="override-item">
              <span class="override-label">推理识别</span>
              <n-select
                :value="editingModel.reasoningOverride"
                :options="capabilityOverrideOptions"
                size="small"
                @update:value="handleCapabilityOverrideChange(editingModelIndex, 'reasoningOverride', $event)"
              />
            </div>
            <div class="override-item">
              <span class="override-label">工具调用</span>
              <n-select
                :value="editingModel.toolCallingOverride"
                :options="capabilityOverrideOptions"
                size="small"
                @update:value="handleCapabilityOverrideChange(editingModelIndex, 'toolCallingOverride', $event)"
              />
            </div>
          </div>
        </div>
      </template>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NDropdown,
  NForm,
  NIcon,
  NInput,
  NModal,
  NSelect,
  NSpin,
  NSwitch,
  NText,
  NTooltip,
  useMessage,
  type DropdownOption,
} from 'naive-ui'
import {
  AddOutline,
  EllipsisHorizontal,
  EyeOutline,
  SettingsOutline,
  SparklesOutline,
  Star,
} from '@vicons/ionicons5'
import {
  Json,
  Tools,
} from '@vicons/carbon'

import {
  createAiTemplate,
  createEmptyAiTemplateDraft,
  deleteAiTemplate,
  fetchAiTemplates,
  testAiTemplate,
  testAiTemplateStructured,
  updateAiTemplate,
  type AiCapabilityOverride,
  type AiProviderType,
  type AiTemplate,
  type AiTemplatePayload,
} from '../../app/api/ai'
import { getErrorMessage } from '../../app/utils/error'
import { readBooleanPreference, writeStorageValue } from '../../app/utils/storage'

const STREAM_PREFERENCE_KEY = 'upan.ai.templates.default-stream'

const providerLabels: Record<AiProviderType, string> = {
  deepseek: 'DeepSeek',
  volcengine: '火山引擎',
  siliconflow: '硅基流动',
  modelscope: 'ModelScope 魔搭',
  'openai-compatible': 'OpenAI Compatible',
}

const providerAvatars: Record<AiProviderType, string> = {
  deepseek: 'D',
  volcengine: '火',
  siliconflow: '硅',
  modelscope: '魔',
  'openai-compatible': 'O',
}

const message = useMessage()
const templates = ref<AiTemplate[]>([])
const selectedTemplateId = ref<string | null>(null)
const loading = ref(false)
const saving = ref(false)
const deleting = ref(false)
const testing = ref(false)
const saveStatus = ref<'saved' | 'dirty' | 'saving' | 'error'>('saved')
const structuredTestingIndex = ref<number | null>(null)
const errorMessage = ref('')
const successMessage = ref('')
const structuredCapabilityStatus = ref<'idle' | 'success' | 'error'>('idle')
const structuredCapabilityMessage = ref('')
const showModelSettings = ref(false)
const editingModelIndex = ref(-1)
const templateSearch = ref('')
const lastSavedSnapshot = ref('')
const applyingDraft = ref(false)
const pendingAutosave = ref<ReturnType<typeof window.setTimeout> | null>(null)
const savingTask = ref<Promise<boolean> | null>(null)
const capabilityOverrideOptions = [
  { label: '自动', value: 'auto' },
  { label: '强制开启', value: 'enabled' },
  { label: '强制关闭', value: 'disabled' },
]

const draft = reactive(createEmptyAiTemplateDraft())

const selectedTemplate = computed(() =>
  selectedTemplateId.value ? templates.value.find((item) => item.id === selectedTemplateId.value) ?? null : null,
)
const presetTemplates = computed(() => templates.value.filter((item) => item.isPreset))
const customTemplates = computed(() => templates.value.filter((item) => !item.isPreset))
const filteredCustomTemplates = computed(() => {
  const keyword = templateSearch.value.trim().toLowerCase()

  if (!keyword) {
    return customTemplates.value
  }

  return customTemplates.value.filter((template) =>
    template.name.toLowerCase().includes(keyword)
    || template.baseUrl.toLowerCase().includes(keyword)
    || template.models.some((model) => model.id.toLowerCase().includes(keyword)),
  )
})
const editorTitle = computed(() => {
  if (selectedTemplate.value) {
    return selectedTemplate.value.name
  }

  return '新建 OpenAI Compatible 模板'
})
const editorHint = computed(() => {
  if (!selectedTemplate.value) {
    return '这里用于新增自定义兼容供应商。'
  }

  return selectedTemplate.value.isPreset
    ? '这是系统预设供应商，直接维护 API 地址、密钥和模型列表即可。'
    : '这是自定义兼容模板，可用于接入其他 OpenAI 兼容服务。'
})
const editingModel = computed(() =>
  editingModelIndex.value >= 0 ? draft.models[editingModelIndex.value] ?? null : null,
)
const saveStatusLabel = computed(() => {
  if (saveStatus.value === 'saving') {
    return '正在自动保存'
  }

  if (saveStatus.value === 'dirty') {
    return '有未保存更改'
  }

  if (saveStatus.value === 'error') {
    return '自动保存失败'
  }

  return '已自动保存'
})
const saveActionLabel = computed(() => {
  if (saveStatus.value === 'error') {
    return '重试保存'
  }

  if (saveStatus.value === 'saved') {
    return '已保存'
  }

  return '保存'
})
onMounted(() => {
  void loadTemplates()
})

onBeforeUnmount(() => {
  clearPendingAutosave()
})

watch(() => draft.stream, (value) => {
  writeStorageValue(STREAM_PREFERENCE_KEY, String(value))
})

watch(
  () => [draft.baseUrl, draft.apiKey, draft.defaultModel],
  () => {
    resetStructuredCapabilityState()
  },
)

watch(
  draft,
  () => {
    if (applyingDraft.value || loading.value) {
      return
    }

    markDraftChanged()
  },
  { deep: true },
)

async function loadTemplates() {
  loading.value = true
  errorMessage.value = ''

  try {
    const items = await fetchAiTemplates()
    templates.value = items

    if (selectedTemplateId.value) {
      const matched = items.find((item) => item.id === selectedTemplateId.value)
      if (matched) {
        applyTemplateToDraft(matched)
        return
      }
    }

    const firstPreset = items.find((item) => item.isPreset) ?? items[0] ?? null
    if (firstPreset) {
      selectedTemplateId.value = firstPreset.id
      applyTemplateToDraft(firstPreset)
    } else {
      handleCreate()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '加载模板失败。')
  } finally {
    loading.value = false
  }
}

function handleCreate() {
  clearPendingAutosave()
  selectedTemplateId.value = null
  successMessage.value = ''
  errorMessage.value = ''
  applyDraft({
    ...createEmptyAiTemplateDraft(),
    name: 'OpenAI Compatible',
    stream: readBooleanPreference(STREAM_PREFERENCE_KEY, true),
  })
  lastSavedSnapshot.value = serializeCurrentDraft()
  saveStatus.value = 'saved'
}

function handleSelect(templateId: string) {
  void selectTemplate(templateId)
}

async function selectTemplate(templateId: string) {
  if (!await flushPendingSave()) {
    return
  }

  const template = templates.value.find((item) => item.id === templateId)
  if (!template) {
    return
  }

  selectedTemplateId.value = template.id
  successMessage.value = ''
  errorMessage.value = ''
  applyTemplateToDraft(template)
}

function handleAddModel() {
  draft.models.push({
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
  })
}

function handleRemoveModel(index: number) {
  if (draft.models.length === 1) {
    return
  }

  const removedModel = draft.models[index]?.id ?? ''
  draft.models.splice(index, 1)
  if (editingModelIndex.value === index) {
    showModelSettings.value = false
    editingModelIndex.value = -1
  } else if (editingModelIndex.value > index) {
    editingModelIndex.value -= 1
  }

  if (removedModel === draft.defaultModel) {
    draft.defaultModel = draft.models[0]?.id ?? ''
  }
}

function handleModelChange(index: number, value: string) {
  const model = draft.models[index]
  if (!model) {
    return
  }

  const previousId = model.id
  const nextId = value.trim()
  model.id = nextId

  if (!draft.defaultModel && nextId) {
    draft.defaultModel = nextId
  }

  if (previousId && previousId === draft.defaultModel) {
    draft.defaultModel = nextId
  }
}

function handleSetDefaultModel(index: number) {
  const modelId = draft.models[index]?.id.trim() ?? ''
  if (!modelId) {
    return
  }

  draft.models[index]!.id = modelId
  draft.defaultModel = modelId
}

function handleToggleVisionSupport(index: number) {
  const targetModel = draft.models[index]
  if (!targetModel?.id) {
    return
  }

  targetModel.visionOverride = targetModel.supportsVision ? 'disabled' : 'enabled'
  targetModel.supportsVision = !targetModel.supportsVision
}

function handleCapabilityOverrideChange(
  index: number,
  key: 'visionOverride' | 'reasoningOverride' | 'toolCallingOverride',
  value: string,
) {
  const targetModel = draft.models[index]
  if (!targetModel) {
    return
  }

  targetModel[key] = fromOverrideValue(value)
}

function openModelSettings(index: number) {
  editingModelIndex.value = index
  showModelSettings.value = true
}

function buildModelActionOptions(index: number): DropdownOption[] {
  const model = draft.models[index]

  return [
    {
      label: '设为默认',
      key: `${index}:default`,
      disabled: !model?.id || model.id === draft.defaultModel,
    },
    {
      label: model?.supportsVision ? '关闭视觉' : '开启视觉',
      key: `${index}:vision`,
      disabled: !model?.id,
    },
    {
      label: '检测 Schema',
      key: `${index}:schema`,
      disabled: !model?.id,
    },
    {
      type: 'divider',
      key: `${index}:divider`,
    },
    {
      label: '删除',
      key: `${index}:remove`,
      disabled: draft.models.length === 1,
    },
  ]
}

function handleModelAction(key: string | number) {
  const [indexText, action] = String(key).split(':')
  const index = Number(indexText)

  if (!Number.isInteger(index) || index < 0 || index >= draft.models.length) {
    return
  }

  if (action === 'default') {
    handleSetDefaultModel(index)
    return
  }

  if (action === 'vision') {
    handleToggleVisionSupport(index)
    return
  }

  if (action === 'schema') {
    void handleStructuredTest(index)
    return
  }

  if (action === 'remove') {
    handleRemoveModel(index)
  }
}

async function handleSave() {
  clearPendingAutosave()
  await saveDraftNow(true)
}

async function saveDraftNow(showErrors: boolean) {
  if (savingTask.value) {
    return savingTask.value
  }

  const snapshot = serializeCurrentDraft()
  if (snapshot === lastSavedSnapshot.value) {
    saveStatus.value = 'saved'
    return true
  }

  if (!canSaveDraft()) {
    saveStatus.value = 'dirty'
    if (showErrors) {
      errorMessage.value = '模板名、接口地址、API Key 和至少一个模型都填写后才能保存。'
    }
    return false
  }

  saving.value = true
  saveStatus.value = 'saving'
  errorMessage.value = ''
  successMessage.value = ''

  savingTask.value = (async () => {
    let saved = false

    try {
      const item = selectedTemplateId.value
        ? await updateAiTemplate(selectedTemplateId.value, buildTemplatePayload())
        : await createAiTemplate(buildTemplatePayload())

      selectedTemplateId.value = item.id
      upsertTemplate(item)
      lastSavedSnapshot.value = snapshot
      saveStatus.value = 'saved'
      saved = true
      return true
    } catch (error) {
      saveStatus.value = 'error'
      errorMessage.value = getErrorMessage(error, '保存配置失败。')
      return false
    } finally {
      saving.value = false
      savingTask.value = null

      if (saved && serializeCurrentDraft() !== lastSavedSnapshot.value) {
        saveStatus.value = 'dirty'
        scheduleAutosave()
      }
    }
  })()

  return savingTask.value
}

async function handleDelete() {
  if (!selectedTemplate.value || selectedTemplate.value.isPreset) {
    return
  }

  deleting.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    await deleteAiTemplate(selectedTemplate.value.id)
    message.success('模板已删除。')
    await loadTemplates()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '删除模板失败。')
  } finally {
    deleting.value = false
  }
}

async function handleTest() {
  testing.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const result = await testAiTemplate(buildTemplatePayload())

    successMessage.value = result.preview ? `${result.message} ${result.preview}` : result.message
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '测试连接失败。')
  } finally {
    testing.value = false
  }
}

async function handleStructuredTest(index: number) {
  const targetModel = draft.models[index]
  if (!targetModel?.id) {
    return
  }

  structuredTestingIndex.value = index
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const result = await testAiTemplateStructured({
      ...buildTemplatePayload(),
      models: serializeDraftModels(draft.models).map((model, modelIndex) => ({
        ...model,
        supportsStructuredOutputs: modelIndex === index ? true : model.supportsStructuredOutputs,
      })),
      defaultModel: targetModel.id,
    })

    targetModel.supportsStructuredOutputs = true
    structuredCapabilityStatus.value = 'success'
    structuredCapabilityMessage.value = result.preview ? `${result.message} ${result.preview}` : result.message
  } catch (error) {
    targetModel.supportsStructuredOutputs = false
    structuredCapabilityStatus.value = 'error'
    structuredCapabilityMessage.value = getErrorMessage(error, 'Schema 级 JSON 能力检测失败。')
  } finally {
    structuredTestingIndex.value = null
  }
}

function applyTemplateToDraft(template: AiTemplate) {
  applyDraft({
    providerType: template.providerType,
    name: template.name,
    baseUrl: template.baseUrl,
    apiKey: template.apiKey,
    models: template.models.map((model) => normalizeDraftModel(model)),
    defaultModel: template.defaultModel,
    stream: template.stream,
  })
  lastSavedSnapshot.value = serializeTemplate(template)
  saveStatus.value = 'saved'
}

function applyDraft(nextDraft: ReturnType<typeof createEmptyAiTemplateDraft>) {
  applyingDraft.value = true
  draft.providerType = nextDraft.providerType
  draft.name = nextDraft.name
  draft.baseUrl = nextDraft.baseUrl
  draft.apiKey = nextDraft.apiKey
  draft.stream = nextDraft.stream
  draft.models.splice(0, draft.models.length, ...nextDraft.models.map((model) => normalizeDraftModel(model)))
  draft.defaultModel = nextDraft.defaultModel || nextDraft.models[0]?.id || ''
  showModelSettings.value = false
  editingModelIndex.value = -1
  resetStructuredCapabilityState()
  void nextTick(() => {
    applyingDraft.value = false
  })
}

function resetStructuredCapabilityState() {
  structuredCapabilityStatus.value = 'idle'
  structuredCapabilityMessage.value = ''
}

function getDefaultDraftModelStructuredSupport() {
  return draft.models.find((model) => model.id === draft.defaultModel)?.supportsStructuredOutputs ?? false
}

function fromOverrideValue(value: string): AiCapabilityOverride {
  return value === 'enabled' || value === 'disabled' ? value : 'auto'
}

function getModelCapabilitySummary(model: AiTemplate['models'][number]) {
  if (model.supportsVision) {
    return '视觉模型'
  }

  if (model.supportsReasoning) {
    return '推理模型'
  }

  return '对话模型'
}

function formatTokenCount(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '未知'
  }

  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  }

  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}k`
  }

  return String(value)
}

function readProviderLabel(providerType: AiProviderType) {
  return providerLabels[providerType]
}

function readProviderAvatar(providerType: AiProviderType) {
  return providerAvatars[providerType]
}

function readTemplateAvatar(name: string) {
  const normalized = name.trim()
  return normalized ? normalized.slice(0, 1).toUpperCase() : 'O'
}

function serializeDraftModels(models: AiTemplate['models']): AiTemplatePayload['models'] {
  return models.map((model) => ({
    id: model.id,
    supportsStructuredOutputs: model.supportsStructuredOutputs,
    visionOverride: model.visionOverride,
    reasoningOverride: model.reasoningOverride,
    toolCallingOverride: model.toolCallingOverride,
    manualSupportsEmbedding: model.manualSupportsEmbedding,
    manualSupportsRerank: model.manualSupportsRerank,
    manualContextWindowTokens: model.manualContextWindowTokens,
    manualMaxOutputTokens: model.manualMaxOutputTokens,
  }))
}

function buildTemplatePayload(): AiTemplatePayload {
  return {
    providerType: draft.providerType,
    name: draft.name,
    baseUrl: draft.baseUrl,
    apiKey: draft.apiKey,
    models: serializeDraftModels(draft.models),
    defaultModel: draft.defaultModel,
    stream: draft.stream,
  }
}

function serializeCurrentDraft() {
  return JSON.stringify(buildTemplatePayload())
}

function serializeTemplate(template: AiTemplate) {
  return JSON.stringify({
    providerType: template.providerType,
    name: template.name,
    baseUrl: template.baseUrl,
    apiKey: template.apiKey,
    models: serializeDraftModels(template.models),
    defaultModel: template.defaultModel,
    stream: template.stream,
  })
}

function markDraftChanged() {
  if (serializeCurrentDraft() === lastSavedSnapshot.value) {
    saveStatus.value = 'saved'
    clearPendingAutosave()
    return
  }

  saveStatus.value = 'dirty'
  scheduleAutosave()
}

function scheduleAutosave() {
  clearPendingAutosave()
  pendingAutosave.value = window.setTimeout(() => {
    pendingAutosave.value = null
    void saveDraftNow(false)
  }, 100)
}

function clearPendingAutosave() {
  if (!pendingAutosave.value) {
    return
  }

  window.clearTimeout(pendingAutosave.value)
  pendingAutosave.value = null
}

async function flushPendingSave() {
  clearPendingAutosave()

  if (serializeCurrentDraft() === lastSavedSnapshot.value) {
    saveStatus.value = 'saved'
    return true
  }

  const saved = await saveDraftNow(false)
  if (!saved) {
    message.warning('当前模板还没保存成功，先补全或修正配置后再切换。')
  }

  return saved
}

function canSaveDraft() {
  return Boolean(
    draft.name.trim()
    && draft.baseUrl.trim()
    && draft.apiKey.trim()
    && serializeDraftModels(draft.models).some((model) => model.id.trim()),
  )
}

function upsertTemplate(template: AiTemplate) {
  const index = templates.value.findIndex((item) => item.id === template.id)

  if (index >= 0) {
    templates.value[index] = template
    return
  }

  templates.value.push(template)
}

function normalizeDraftModel(model: AiTemplate['models'][number]): AiTemplate['models'][number] {
  return {
    ...model,
    visionOverride: normalizeCapabilityOverride(model.visionOverride),
    reasoningOverride: normalizeCapabilityOverride(model.reasoningOverride),
    toolCallingOverride: normalizeCapabilityOverride(model.toolCallingOverride),
  }
}

function normalizeCapabilityOverride(currentValue: unknown): AiCapabilityOverride {
  if (currentValue === 'auto' || currentValue === 'enabled' || currentValue === 'disabled') {
    return currentValue
  }

  return 'auto'
}
</script>

<style scoped>
.ai-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  --template-subtle-bg: color-mix(in srgb, var(--upan-panel-bg) 74%, transparent);
  --template-row-hover: color-mix(in srgb, var(--upan-accent) 8%, var(--upan-surface-bg));
  --template-hairline: color-mix(in srgb, var(--upan-panel-border) 62%, transparent);
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.page-copy {
  max-width: 760px;
}

.page-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.page-description {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--upan-muted-text);
}

.page-stats {
  display: flex;
  gap: 10px;
  color: var(--upan-soft-text);
  font-size: 12px;
}

.page-layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  min-height: 640px;
  overflow: hidden;
  border: 1px solid var(--template-hairline);
  border-radius: 18px;
  background: var(--template-subtle-bg);
  box-shadow: var(--upan-panel-shadow);
}

.sidebar,
.editor {
  min-width: 0;
}

.sidebar {
  padding: 16px;
  border-right: 1px solid var(--template-hairline);
  background: color-mix(in srgb, var(--upan-panel-bg) 58%, transparent);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 28px;
}

.section-title,
.editor-title,
.form-section-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.editor-title {
  font-size: 18px;
}

.editor-hint,
.form-section-copy {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--upan-soft-text);
}

.custom-search {
  padding: 2px 0 4px;
}

.provider-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.provider-item {
  width: 100%;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  padding: 8px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  transition: background 0.16s ease, color 0.16s ease;
  cursor: pointer;
}

.provider-item:hover {
  background: var(--template-row-hover);
}

.provider-item-active {
  background: color-mix(in srgb, var(--upan-accent) 12%, var(--upan-surface-bg));
}

.provider-main {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}

.provider-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--upan-accent) 15%, var(--upan-surface-bg));
  color: color-mix(in srgb, var(--upan-accent) 82%, var(--upan-strong-text));
  font-size: 13px;
  font-weight: 700;
  flex-shrink: 0;
}

.provider-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.provider-name,
.model-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.provider-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--upan-soft-text);
}

.provider-status {
  flex-shrink: 0;
  min-width: 26px;
  height: 22px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--upan-surface-bg) 82%, transparent);
  font-size: 12px;
  color: var(--upan-soft-text);
}

.provider-status-empty {
  color: #c24141;
}

.empty-state,
.empty-models {
  min-height: 72px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--upan-surface-bg) 56%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.editor {
  padding: 22px 26px 24px;
  background: color-mix(in srgb, var(--upan-panel-bg) 84%, transparent);
}

.editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--template-hairline);
}

.editor-headline {
  display: flex;
  align-items: center;
  gap: 10px;
}

.editor-provider {
  color: var(--upan-soft-text);
  font-size: 12px;
}

.editor-state {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}

.editor-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 16px;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 0 0;
}

.form-section + .form-section {
  border-top: 1px solid var(--template-hairline);
}

.models-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.setting-list {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-surface-bg) 48%, transparent);
}

.config-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 16px;
  align-items: center;
  min-height: 54px;
  padding: 8px 12px;
}

.config-row + .config-row {
  border-top: 1px solid var(--template-hairline);
}

.config-label {
  color: var(--upan-muted-text);
  font-size: 13px;
  font-weight: 600;
}

.model-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.model-item {
  border-radius: 14px;
  padding: 10px 12px;
  background: transparent;
  transition: background 0.16s ease;
}

.model-item:hover,
.model-item-default {
  background: var(--template-row-hover);
}

.model-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.model-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.model-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.model-default {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--upan-accent) 15%, transparent);
  color: var(--upan-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.model-stats {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--upan-muted-text);
}

.model-stats.compact {
  margin-top: 0;
}

.model-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.capability-icons {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-right: 2px;
}

.capability-dot {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--upan-soft-text);
  background: transparent;
}

.capability-dot-active {
  color: color-mix(in srgb, var(--upan-accent) 76%, var(--upan-strong-text));
  background: color-mix(in srgb, var(--upan-accent) 12%, transparent);
}

.json-icon {
  font-size: 18px;
}

.state-pill,
.save-state {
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

.state-pill-active {
  background: color-mix(in srgb, var(--upan-accent) 14%, transparent);
  color: color-mix(in srgb, var(--upan-accent) 82%, var(--upan-strong-text));
}

.save-state-saved {
  color: #2c7a4b;
}

.save-state-dirty,
.save-state-saving {
  color: #a16207;
}

.save-state-error {
  color: #c24141;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.compact-row {
  min-height: 52px;
  border-radius: 14px;
  padding: 10px 12px;
  background: color-mix(in srgb, var(--upan-surface-bg) 44%, transparent);
}

.capability-success {
  color: #2c7a4b;
}

.capability-error {
  color: #c24141;
}

.form-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 2px;
}

.model-settings-title {
  font-size: 16px;
  font-weight: 600;
}

.model-settings-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.model-settings-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field-label,
.override-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.model-settings-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.model-override-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.override-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

@media (max-width: 1024px) {
  .page-layout {
    grid-template-columns: 1fr;
    overflow: visible;
  }

  .sidebar {
    order: 2;
    border-right: 0;
    border-top: 1px solid var(--template-hairline);
  }

  .editor {
    order: 1;
  }

  .editor-header,
  .page-header,
  .setting-row {
    flex-direction: column;
    align-items: stretch;
  }

  .model-main {
    align-items: flex-start;
  }

  .model-override-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .editor,
  .sidebar {
    padding: 14px;
  }

  .config-row {
    grid-template-columns: 1fr;
    gap: 8px;
    align-items: stretch;
  }

  .model-main {
    flex-direction: column;
  }

  .model-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
