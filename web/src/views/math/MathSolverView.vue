<!-- 这个文件用于渲染数学模块的解题助手页，并采用紧凑聊天工作台布局。 -->
<template>
  <section class="math-solver-page">
    <div class="solver-workbench">
      <header class="workbench-toolbar">
        <n-alert v-if="runtimeError" type="error" :show-icon="false" class="runtime-error">
          {{ runtimeError }}
        </n-alert>

        <div class="toolbar-left">
          <AiSessionMenu
            v-if="sessions.length > 0"
            :value="currentSessionId"
            :options="sessionOptions"
            class="session-select"
            placeholder="选择会话"
            :deleting-value="deletingSessionId"
            delete-confirm-text="删除后，这个解题会话和其中的图片都会一起清除。确认继续？"
            @select="handleSelectSession"
            @delete="handleDeleteSession"
          />

          <n-button type="primary" secondary size="small" :disabled="Boolean(runtimeError)" @click="handleCreateSession">
            新聊天
          </n-button>
        </div>

        <div class="toolbar-right">
            <AiContextMeter
              v-if="contextStatus"
              :model-id="displayModelId"
              :used-percent="contextStatus.usedPercent"
              :used-tokens-text="contextStatus.usedTokensText"
              :total-tokens-text="contextStatus.windowTokensText"
            />

            <AiModelSelector
              v-if="runtime && modelOptions.length > 0"
              :value="runtime.model"
              :options="modelOptions"
              :disabled="switchingModel"
              compact
              label=""
              @select="handleSelectModel"
            />

            <n-popconfirm
              v-if="currentSessionId"
              :positive-button-props="{ loading: deletingSessionId === currentSessionId }"
              @positive-click="handleDeleteSession(currentSessionId)"
            >
              <template #trigger>
                <n-button quaternary size="small" type="error" :disabled="Boolean(deletingSessionId)">
                  删除
                </n-button>
              </template>
              删除后，这个解题会话和其中的图片都会一起清除。
            </n-popconfirm>
        </div>
      </header>

      <section class="workspace-panel">
        <div class="workspace-body">
          <n-spin v-if="loadingCurrent" size="small" class="loading-wrap" />
          <AiChat
            v-else-if="currentDetail"
            class="chat-workspace"
            :key="currentDetail.session.id"
            :chat-id="currentDetail.session.id"
            :initial-messages="currentDetail.messages"
            :transport="chatTransport"
            :upload-image="uploadMathSolverImage"
            :draft-storage-key="`upan.math.solver.draft.${currentDetail.session.id}`"
            :disabled="Boolean(runtimeError)"
            :disabled-reason="runtimeError"
            empty-text="直接输入题目、思路卡点，或在支持多模态模型时上传题目截图。"
            input-placeholder="Ctrl+Enter 发送，可附题目截图。"
            assistant-empty-text="助手正在组织答案。"
            @persisted="handleSessionPersisted"
          >
            <template #input-secondary>
              <button
                v-if="reasoningControl.mode === 'toggle'"
                type="button"
                class="reasoning-chip"
                :class="{ 'reasoning-chip-active': reasoningEnabled }"
                @click="handleToggleReasoning"
              >
                思考
              </button>

              <n-select
                v-else-if="reasoningControl.mode === 'effort'"
                class="reasoning-select"
                size="small"
                :value="selectedReasoningEffort"
                :options="reasoningEffortOptions"
                :consistent-menu-width="false"
                :fallback-option="false"
                @update:value="handleSelectReasoningEffort"
              />
            </template>
          </AiChat>
          <section v-else class="empty-card">
            <span>还没有可用会话。</span>
          </section>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { DefaultChatTransport, type UIMessage } from 'ai'
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NPopconfirm, NSelect, NSpin, type SelectOption, useMessage } from 'naive-ui'

import { getApiBaseUrl } from '../../app/config/runtime'
import { fetchAiFeatures, saveAiFeatureBinding, type AiFeatureItem } from '../../app/api/ai'
import { apiClient } from '../../app/api/client'
import {
  createMathSolverSession,
  deleteMathSolverSession,
  fetchMathSolverRuntime,
  fetchMathSolverSession,
  fetchMathSolverSessions,
  uploadMathSolverImage,
  type MathSolverRuntimeRecord,
  type MathSolverSessionDetailRecord,
  type MathSolverSessionRecord,
} from '../../app/api/math'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'
import { AiChat, AiContextMeter, AiModelSelector, AiSessionMenu, type AISessionOption } from '../../components/ai'

const ACTIVE_SESSION_STORAGE_KEY = 'upan.math.solver.active-session-id'

const message = useMessage()
const runtime = ref<MathSolverRuntimeRecord | null>(null)
const runtimeError = ref('')
const solverFeature = ref<AiFeatureItem | null>(null)
const solverTemplates = ref<Array<{
  id: string
  name: string
  defaultModel: string
  models: Array<{ id: string; supportsStructuredOutputs: boolean }>
}>>([])
const sessions = ref<MathSolverSessionRecord[]>([])
const currentDetail = ref<MathSolverSessionDetailRecord | null>(null)
const currentSessionId = ref('')
const loadingCurrent = ref(false)
const switchingModel = ref(false)
const deletingSessionId = ref('')
const composerReasoning = ref<{
  enabled?: boolean
  effort?: 'minimal' | 'low' | 'medium' | 'high'
}>({})
const chatTransport = new DefaultChatTransport({
  api: `${String(apiClient.defaults.baseURL ?? getApiBaseUrl())}/math/solver/chat`,
  prepareSendMessagesRequest: ({ id, messages }: { id: string; messages: UIMessage[] }) => ({
    body: {
      id,
      message: messages[messages.length - 1],
      reasoning: composerReasoning.value,
    },
  }),
})
const reasoningEffortLabels = {
  minimal: '不思考',
  low: '低',
  medium: '中',
  high: '高',
} as const

const modelOptions = computed(() => {
  const templateId = runtime.value?.templateId ?? ''
  const template = solverTemplates.value.find((item) => item.id === templateId)

  return (template?.models ?? []).map((model) => ({
    value: model.id,
    label: model.id,
    provider: template?.name,
    description: model.supportsStructuredOutputs ? '支持 Schema JSON' : '普通 JSON',
  }))
})

const sessionOptions = computed<AISessionOption[]>(() =>
  sessions.value.map((item) => ({
    label: `${item.title || '新会话'} · ${formatDateTime(item.lastMessageAt)}`,
    value: item.id,
    deletable: item.id !== currentSessionId.value,
  })),
)
const reasoningControl = computed(() => runtime.value?.reasoningControl ?? { mode: 'none' as const })
const reasoningEnabled = computed(() => Boolean(composerReasoning.value.enabled))
const selectedReasoningEffort = computed(() => composerReasoning.value.effort ?? reasoningControl.value.defaultEffort ?? 'medium')
const reasoningEffortOptions = computed<SelectOption[]>(() =>
  (reasoningControl.value.efforts ?? []).map((effort) => ({
    label: reasoningEffortLabels[effort],
    value: effort,
  })),
)
const contextStatus = computed(() => {
  const contextWindowTokens = runtime.value?.contextWindowTokens ?? 0

  if (!runtime.value || !contextWindowTokens) {
    return null
  }

  return {
    usedPercent: null,
    usedTokensText: '--',
    windowTokensText: formatTokenCount(contextWindowTokens),
  }
})
const displayModelId = computed(() => runtime.value?.model ?? '')

onMounted(() => {
  void initializePage()
})

async function initializePage() {
  await loadRuntime()
  await loadSolverFeature()
  await refreshSessions()

  const cachedSessionId = readCachedSessionId()
  const initialSessionId = cachedSessionId && sessions.value.some((item) => item.id === cachedSessionId)
    ? cachedSessionId
    : sessions.value[0]?.id ?? ''

  if (initialSessionId) {
    await loadSession(initialSessionId)
    return
  }

  if (!runtimeError.value) {
    await handleCreateSession()
  }
}

async function loadRuntime() {
  runtimeError.value = ''

  try {
    runtime.value = await fetchMathSolverRuntime()
    composerReasoning.value = buildDefaultReasoning(runtime.value)
  } catch (error) {
    runtime.value = null
    runtimeError.value = getErrorMessage(error, '数学解题助手还没有绑定模板和模型，请先去设置页配置 AI 功能绑定。')
  }
}

function handleToggleReasoning() {
  composerReasoning.value = {
    enabled: !reasoningEnabled.value,
  }
}

function handleSelectReasoningEffort(value: string | null) {
  if (value !== 'minimal' && value !== 'low' && value !== 'medium' && value !== 'high') {
    return
  }

  composerReasoning.value = {
    effort: value,
  }
}

async function loadSolverFeature() {
  try {
    const data = await fetchAiFeatures()
    solverFeature.value = data.items.find((item) => item.key === 'math.problem-solver') ?? null
    solverTemplates.value = data.templates
  } catch (error) {
    message.error(getErrorMessage(error, '读取解题助手模型列表失败。'))
  }
}

async function refreshSessions() {
  sessions.value = await fetchMathSolverSessions()
}

async function loadSession(sessionId: string) {
  loadingCurrent.value = true

  try {
    currentDetail.value = await fetchMathSolverSession(sessionId)
    currentSessionId.value = sessionId
    writeCachedSessionId(sessionId)
  } catch (error) {
    message.error(getErrorMessage(error, '读取会话失败。'))
  } finally {
    loadingCurrent.value = false
  }
}

async function handleCreateSession() {
  if (isCurrentSessionEmpty()) {
    return
  }

  try {
    const created = await createMathSolverSession()
    await refreshSessions()
    await loadSession(created.id)
  } catch (error) {
    message.error(getErrorMessage(error, '创建会话失败。'))
  }
}

async function handleSelectSession(sessionId: string) {
  if (sessionId === currentSessionId.value) {
    return
  }

  await loadSession(sessionId)
}

async function handleSessionPersisted() {
  try {
    await refreshSessions()

    if (currentSessionId.value) {
      const matched = sessions.value.find((item) => item.id === currentSessionId.value)

      if (matched && currentDetail.value) {
        currentDetail.value = {
          ...currentDetail.value,
          session: matched,
        }
      }
    }
  } catch (error) {
    message.error(getErrorMessage(error, '刷新会话列表失败。'))
  }
}

async function handleDeleteSession(sessionId: string) {
  if (!sessionId || deletingSessionId.value) {
    return
  }

  deletingSessionId.value = sessionId

  try {
    await deleteMathSolverSession(sessionId)
    await refreshSessions()

    if (currentSessionId.value === sessionId) {
      const nextSessionId = sessions.value[0]?.id ?? ''
      currentDetail.value = null
      currentSessionId.value = nextSessionId
      writeCachedSessionId(nextSessionId)

      if (nextSessionId) {
        await loadSession(nextSessionId)
      }
      return
    }

    if (currentSessionId.value && currentDetail.value) {
      const matched = sessions.value.find((item) => item.id === currentSessionId.value)

      if (matched) {
        currentDetail.value = {
          ...currentDetail.value,
          session: matched,
        }
      }
    }
  } catch (error) {
    message.error(getErrorMessage(error, '删除会话失败。'))
  } finally {
    deletingSessionId.value = ''
  }
}

async function handleSelectModel(model: string) {
  if (!runtime.value || !solverFeature.value?.binding || switchingModel.value || model === runtime.value.model) {
    return
  }

  switchingModel.value = true

  try {
    await saveAiFeatureBinding(solverFeature.value.key, {
      templateId: solverFeature.value.binding.templateId,
      model,
      temperature: solverFeature.value.binding.temperature,
      timeoutMs: solverFeature.value.binding.timeoutMs,
    })
    await loadRuntime()
    await loadSolverFeature()
    message.success('解题助手模型已切换，新建会话后会使用新模型。')
  } catch (error) {
    message.error(getErrorMessage(error, '切换解题助手模型失败。'))
  } finally {
    switchingModel.value = false
  }
}

function readCachedSessionId() {
  return readStorageValue(ACTIVE_SESSION_STORAGE_KEY) ?? ''
}

function writeCachedSessionId(value: string) {
  if (!value) {
    removeStorageValue(ACTIVE_SESSION_STORAGE_KEY)
    return
  }

  writeStorageValue(ACTIVE_SESSION_STORAGE_KEY, value)
}

function isCurrentSessionEmpty() {
  const detail = currentDetail.value

  if (!detail) {
    return false
  }

  return detail.messages.length === 0 && detail.session.messageCount === 0
}

function buildDefaultReasoning(nextRuntime: MathSolverRuntimeRecord | null): typeof composerReasoning.value {
  if (!nextRuntime) {
    return {}
  }

  if (nextRuntime.reasoningControl.mode === 'toggle') {
    return {
      enabled: Boolean(nextRuntime.reasoningControl.defaultEnabled),
    }
  }

  if (nextRuntime.reasoningControl.mode === 'effort') {
    return {
      effort: nextRuntime.reasoningControl.defaultEffort ?? 'medium',
    }
  }

  return {}
}

function formatTokenCount(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '0'
  }

  if (value >= 1_000_000) {
    return `${trimTrailingZeros((value / 1_000_000).toFixed(2))}M`
  }

  if (value >= 1_000) {
    return `${trimTrailingZeros((value / 1_000).toFixed(1))}k`
  }

  return String(Math.round(value))
}

function trimTrailingZeros(value: string) {
  return value.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')
}
</script>

<style scoped>
.math-solver-page {
  min-height: 0;
  height: 100%;
  overflow: hidden;
}

.solver-workbench {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 10px;
  height: 100%;
  min-height: 0;
}

.workbench-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  min-height: 34px;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.toolbar-left {
  flex: 1;
}

.toolbar-right {
  justify-content: flex-end;
  flex: none;
}

.runtime-error {
  flex: 1;
}

.session-select {
  width: 240px;
  min-width: 240px;
  max-width: 240px;
  flex: none;
}

.workspace-panel,
.workspace-body {
  min-height: 0;
  height: 100%;
  min-width: 0;
  overflow: hidden;
}

.chat-workspace {
  min-height: 0;
  height: 100%;
  min-width: 0;
}

.reasoning-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 60px;
  height: 32px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 86%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--n-card-color) 92%, black);
  color: var(--upan-muted-text);
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}

.reasoning-chip-active {
  border-color: color-mix(in srgb, var(--n-primary-color) 72%, transparent);
  background: color-mix(in srgb, var(--n-primary-color) 14%, transparent);
  color: var(--n-primary-color);
}

.reasoning-select {
  width: 136px;
}

.empty-card,
.loading-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  height: 100%;
  border: 1px solid var(--upan-ai-conversation-border);
  border-radius: 28px;
  background: var(--upan-ai-conversation-bg);
  box-shadow: var(--upan-ai-conversation-shadow);
  color: var(--upan-soft-text);
}
</style>
