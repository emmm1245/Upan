<!-- 这个文件用于渲染 AI 供应商配置页与 openai-compatible 自定义模板列表。 -->
<template>
  <section class="ai-page">
    <header class="page-header">
      <div class="page-copy">
        <h2 class="page-title">AI 供应商</h2>
        <p class="page-description">
          左侧维护官方供应商与自定义兼容模板，右侧编辑当前配置。预设供应商直接填入密钥和模型即可，只有 OpenAI Compatible 支持新增。
        </p>
      </div>
      <div class="page-stats">
        <n-tag size="small" type="success">{{ presetTemplates.length }} 个预设供应商</n-tag>
        <n-tag size="small" type="default">{{ customTemplates.length }} 个兼容模板</n-tag>
      </div>
    </header>

    <div class="page-layout">
      <aside class="sidebar">
        <section class="sidebar-section">
          <div class="section-head">
            <div>
              <h3 class="section-title">预设供应商</h3>
              <p class="section-hint">固定入口，直接编辑即可。</p>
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
              <span class="provider-status">{{ template.models.length > 0 ? `${template.models.length} 个模型` : '待配置' }}</span>
            </button>
          </div>
        </section>

        <section class="sidebar-section">
          <div class="section-head">
            <div>
              <h3 class="section-title">OpenAI Compatible</h3>
              <p class="section-hint">用于新增自定义兼容端点。</p>
            </div>
            <n-button type="primary" secondary size="small" @click="handleCreate">
              新建
            </n-button>
          </div>

          <div class="custom-search">
            <n-input
              v-model:value="templateSearch"
              placeholder="搜索名称、地址或模型"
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
              <span class="provider-status">{{ template.models.length > 0 ? `${template.models.length} 个模型` : '待配置' }}</span>
            </button>
          </div>
        </section>
      </aside>

      <section class="editor">
        <header class="editor-header">
          <div>
            <div class="editor-headline">
              <h3 class="editor-title">{{ editorTitle }}</h3>
              <n-tag size="small" :type="draft.providerType === 'openai-compatible' ? 'default' : 'success'">
                {{ readProviderLabel(draft.providerType) }}
              </n-tag>
            </div>
            <p class="editor-hint">{{ editorHint }}</p>
          </div>
          <div class="editor-state">
            <n-tag :type="draft.stream ? 'success' : 'default'">
              {{ draft.stream ? '默认流式开启' : '默认流式关闭' }}
            </n-tag>
            <n-tag :type="getDefaultDraftModelStructuredSupport() ? 'warning' : 'default'">
              {{ getDefaultDraftModelStructuredSupport() ? '默认模型支持 Schema' : '默认模型普通文本' }}
            </n-tag>
            <n-tag size="small" :type="saveStatusTagType">
              {{ saveStatusLabel }}
            </n-tag>
          </div>
        </header>

        <n-form label-placement="top" class="editor-form">
          <section class="form-section">
            <div class="form-section-head">
              <h4 class="form-section-title">基础配置</h4>
              <p class="form-section-copy">供应商类型已固定，主要维护名称、地址与密钥。</p>
            </div>
            <n-grid :cols="2" :x-gap="16" responsive="screen" item-responsive>
              <n-form-item-gi span="2 m:1" label="模板名">
                <n-input v-model:value="draft.name" placeholder="例如：DeepSeek 主账号" />
              </n-form-item-gi>
              <n-form-item-gi span="2 m:1" label="接口地址">
                <n-input v-model:value="draft.baseUrl" placeholder="例如：https://api.openai.com/v1" />
              </n-form-item-gi>
              <n-form-item-gi span="2" label="API Key">
                <n-input
                  v-model:value="draft.apiKey"
                  type="password"
                  show-password-on="click"
                  placeholder="请输入当前供应商使用的密钥"
                />
              </n-form-item-gi>
            </n-grid>
          </section>

          <section class="form-section">
            <div class="form-section-head models-head">
              <div>
                <h4 class="form-section-title">模型列表</h4>
                <p class="form-section-copy">模型能力继续按自动识别优先，只有识别错了再手工覆盖。</p>
              </div>
              <n-button quaternary size="small" @click="handleAddModel">新增模型</n-button>
            </div>

            <div v-if="draft.models.length === 0" class="empty-models">
              <n-text depth="3">当前还没有模型，先新增一个再保存。</n-text>
            </div>

            <div v-else class="model-list">
              <article v-for="(model, index) in draft.models" :key="`${model.id}-${index}`" class="model-item">
                <div class="model-main">
                  <div class="model-copy">
                    <div class="model-line">
                      <span class="model-name">{{ model.id || '未命名模型' }}</span>
                      <span v-if="model.id === draft.defaultModel" class="model-default">默认</span>
                    </div>
                    <div class="model-tags">
                      <n-tag size="small" :type="model.supportsStructuredOutputs ? 'warning' : 'default'">
                        {{ model.supportsStructuredOutputs ? 'Schema JSON' : '普通 JSON' }}
                      </n-tag>
                      <n-tag v-if="model.supportsToolCalling" size="small" type="success">工具</n-tag>
                      <n-tag v-if="model.supportsReasoning" size="small" type="warning">推理</n-tag>
                      <n-tag v-if="model.supportsVision" size="small" type="info">视觉</n-tag>
                    </div>
                  </div>
                  <div class="model-actions">
                    <n-button size="small" secondary :disabled="!model.id || model.id === draft.defaultModel" @click="handleSetDefaultModel(index)">
                      设为默认
                    </n-button>
                    <n-button size="small" secondary :disabled="!model.id" @click="handleToggleVisionSupport(index)">
                      {{ model.supportsVision ? '关闭视觉' : '开启视觉' }}
                    </n-button>
                    <n-button size="small" secondary :loading="structuredTestingIndex === index" :disabled="!model.id" @click="handleStructuredTest(index)">
                      检测 Schema
                    </n-button>
                    <n-button size="small" tertiary @click="openModelSettings(index)">设置</n-button>
                    <n-button quaternary type="error" :disabled="draft.models.length === 1" @click="handleRemoveModel(index)">
                      删除
                    </n-button>
                  </div>
                </div>
                <div class="model-stats">
                  <span>窗口 {{ formatTokenCount(model.contextWindowTokens ?? 0) }}</span>
                  <span>输出 {{ formatTokenCount(model.maxOutputTokens ?? 0) }}</span>
                  <span>{{ getModelCapabilitySummary(model) }}</span>
                </div>
              </article>
            </div>
          </section>

          <section class="form-section">
            <div class="setting-row">
              <div>
                <h4 class="form-section-title">默认流式请求</h4>
                <p class="form-section-copy">交互型功能默认按流式请求，后续由后端统一兼容非流式。</p>
              </div>
              <n-switch v-model:value="draft.stream" />
            </div>
            <div class="setting-row">
              <div>
                <h4 class="form-section-title">Schema JSON</h4>
                <p class="form-section-copy">默认模型 {{ draft.defaultModel || '未设置' }} 的结构化能力可按模型单独检测。</p>
                <n-text
                  v-if="structuredCapabilityMessage"
                  depth="3"
                  :class="structuredCapabilityStatus === 'error' ? 'capability-error' : structuredCapabilityStatus === 'success' ? 'capability-success' : ''"
                >
                  {{ structuredCapabilityMessage }}
                </n-text>
              </div>
              <n-tag :type="getDefaultDraftModelStructuredSupport() ? 'warning' : 'default'">
                {{ getDefaultDraftModelStructuredSupport() ? '默认模型支持' : '默认模型未启用' }}
              </n-tag>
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
            <n-tag size="small" :type="editingModel.supportsStructuredOutputs ? 'warning' : 'default'">
              {{ editingModel.supportsStructuredOutputs ? 'Schema JSON' : '普通 JSON' }}
            </n-tag>
            <n-tag v-if="editingModel.supportsToolCalling" size="small" type="success">工具调用</n-tag>
            <n-tag v-if="editingModel.supportsReasoning" size="small" type="warning">推理</n-tag>
            <n-tag v-if="editingModel.supportsVision" size="small" type="info">视觉</n-tag>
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
  NForm,
  NFormItemGi,
  NGrid,
  NInput,
  NModal,
  NSelect,
  NSpin,
  NSwitch,
  NTag,
  NText,
  useMessage,
} from 'naive-ui'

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
const saveStatusTagType = computed(() => {
  if (saveStatus.value === 'saving') {
    return 'info'
  }

  if (saveStatus.value === 'dirty') {
    return 'warning'
  }

  if (saveStatus.value === 'error') {
    return 'error'
  }

  return 'success'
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
  gap: 24px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.page-copy {
  max-width: 760px;
}

.page-title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.page-description {
  margin: 10px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.page-stats {
  display: flex;
  gap: 8px;
}

.page-layout {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 24px;
}

.sidebar,
.editor {
  border: 1px solid var(--upan-panel-border);
  border-radius: 28px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--upan-panel-bg) 92%, #ffffff 8%) 0%, var(--upan-panel-bg) 100%);
  box-shadow: var(--upan-panel-shadow);
}

.sidebar {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.section-title,
.editor-title,
.form-section-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.section-hint,
.editor-hint,
.form-section-copy {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--upan-soft-text);
}

.custom-search {
  padding-top: 2px;
}

.provider-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.provider-item {
  width: 100%;
  border: 1px solid color-mix(in srgb, var(--upan-panel-border) 82%, transparent);
  border-radius: 18px;
  background: color-mix(in srgb, var(--upan-panel-bg) 88%, #ffffff 12%);
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
  transition: border-color 0.2s ease, transform 0.2s ease, background 0.2s ease;
}

.provider-item:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--upan-accent) 35%, var(--upan-panel-border));
}

.provider-item-active {
  border-color: color-mix(in srgb, var(--upan-accent) 65%, white);
  background: color-mix(in srgb, var(--upan-accent) 9%, var(--upan-panel-bg));
}

.provider-main {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
}

.provider-avatar {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, color-mix(in srgb, var(--upan-accent) 18%, white), color-mix(in srgb, var(--upan-accent) 8%, var(--upan-panel-bg)));
  color: var(--upan-strong-text);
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
  font-size: 12px;
  color: var(--upan-muted-text);
}

.empty-state,
.empty-models {
  min-height: 80px;
  border: 1px dashed color-mix(in srgb, var(--upan-panel-border) 80%, transparent);
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.editor {
  padding: 24px 28px 28px;
}

.editor-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 20px;
  border-bottom: 1px solid color-mix(in srgb, var(--upan-panel-border) 72%, transparent);
}

.editor-headline {
  display: flex;
  align-items: center;
  gap: 10px;
}

.editor-state {
  display: flex;
  gap: 8px;
}

.editor-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 20px;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px 0 0;
}

.form-section + .form-section {
  border-top: 1px solid color-mix(in srgb, var(--upan-panel-border) 68%, transparent);
}

.models-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.model-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.model-item {
  border: 1px solid color-mix(in srgb, var(--upan-panel-border) 80%, transparent);
  border-radius: 20px;
  padding: 16px 18px;
  background: color-mix(in srgb, var(--upan-panel-bg) 90%, #ffffff 10%);
}

.model-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.model-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.model-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.model-default {
  border-radius: 999px;
  padding: 2px 8px;
  background: color-mix(in srgb, var(--upan-accent) 15%, transparent);
  color: var(--upan-accent);
  font-size: 12px;
  font-weight: 600;
}

.model-tags,
.model-actions,
.editor-state {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.model-stats {
  margin-top: 10px;
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--upan-muted-text);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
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
  padding-top: 4px;
}

.model-settings-title {
  font-size: 16px;
  font-weight: 600;
}

.model-settings-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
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
  gap: 8px;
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
  }

  .sidebar {
    order: 2;
  }

  .editor {
    order: 1;
  }

  .editor-header,
  .page-header,
  .setting-row,
  .model-main {
    flex-direction: column;
    align-items: stretch;
  }

  .model-override-grid {
    grid-template-columns: 1fr;
  }
}
</style>
