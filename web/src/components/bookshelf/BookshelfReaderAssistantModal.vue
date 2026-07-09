<!-- 这个文件用于提供 PDF 阅读器内的临时 AI 助手弹窗。 -->
<template>
  <n-modal
    :show="show"
    :mask="false"
    :auto-focus="false"
    :trap-focus="false"
    display-directive="show"
    @update:show="emit('update:show', $event)"
  >
    <section class="reader-assistant-panel" :style="panelStyle">
      <div class="assistant-window-bar" @mousedown="handleDragStart">
        <div class="assistant-title">
          <strong>阅读助手</strong>
          <n-text depth="3">第 {{ displayPage }} 页</n-text>
        </div>

        <div class="assistant-actions">
          <AiContextMeter
            v-if="contextStatus"
            :model-id="displayModelId"
            :used-percent="contextStatus.usedPercent"
            :used-tokens-text="contextStatus.usedTokensText"
            :total-tokens-text="contextStatus.windowTokensText"
          />
          <n-button secondary size="small" @click.stop="handleNewSession">新会话</n-button>
          <n-button quaternary size="small" @click.stop="emit('update:show', false)">关闭</n-button>
        </div>
      </div>

      <n-alert v-if="statusMessage" :type="statusType" :show-icon="false">
        {{ statusMessage }}
      </n-alert>

      <AiChat
        :key="chatKey"
        class="assistant-chat"
        :chat-instance="assistantChat"
        :chat-id="chatId"
        :initial-messages="[]"
        :transport="chatTransport"
        :disabled="disabled"
        :disabled-reason="statusMessage"
        empty-text="围绕当前页附近内容提问。"
        input-placeholder="Ctrl+Enter 发送。"
        assistant-empty-text="正在阅读当前页附近内容。"
        :tool-display-names="toolDisplayNames"
        auto-collapse-intermediate-parts
        @request-start="handleChatRequestStart"
      >
        <template #composer-toolbar>
          <div class="assistant-composer-toolbar">
            <button
              type="button"
              class="feature-tag"
              :class="{ 'feature-tag-active': contextMode === 'deep' }"
              @click="toggleDeepReference"
            >
              深度参考
            </button>
          </div>
        </template>

        <template #input-secondary>
          <div class="assistant-input-options">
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
          </div>
        </template>
      </AiChat>
    </section>
  </n-modal>
</template>

<script setup lang="ts">
import { DefaultChatTransport, type UIMessage } from 'ai'
import { Chat } from '@ai-sdk/vue'
import { computed, markRaw, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { NAlert, NButton, NModal, NSelect, NText } from 'naive-ui'

import { getApiBaseUrl } from '../../app/config/runtime'
import { apiClient } from '../../app/api/client'
import { readAiReasoningPreference, writeAiReasoningPreference } from '../../app/composables/use-ai-reasoning-preference'
import {
  fetchBookshelfAssistantRuntime,
  fetchBookshelfMineruJob,
  fetchBookshelfReaderAssistantSession,
  deleteBookshelfReaderAssistantSession,
  saveBookshelfReaderAssistantSession,
  type BookshelfAssistantReasoningEffort,
  type BookshelfAssistantRuntimeRecord,
  type BookshelfReadingSlot,
} from '../../app/api/bookshelf'
import { getErrorMessage } from '../../app/utils/error'
import { AiChat, AiContextMeter } from '../ai'
import type { PdfOutlineNode } from '../../app/utils/pdf'

const REASONING_STORAGE_KEY = 'upan.ai-reasoning.bookshelf-reader-assistant'

type AssistantOutlineItem = {
  label: string
  pageNumber: number | null
  children: AssistantOutlineItem[]
}

const props = defineProps<{
  show: boolean
  bookId: string
  slot: BookshelfReadingSlot
  currentPage: number
  displayPage: number
  outlineItems: PdfOutlineNode[]
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const chatId = ref(createChatId())
const chatKey = ref(0)
const loadingStatus = ref(false)
const statusMessage = ref('')
const statusType = ref<'default' | 'error' | 'info' | 'success' | 'warning'>('info')
const runtime = ref<BookshelfAssistantRuntimeRecord | null>(null)
const sessionLoaded = ref(false)
const latestInputTokens = ref<number | null>(null)
const contextMode = ref<'nearby' | 'deep'>('nearby')
const reasoning = ref<{
  enabled?: boolean
  effort?: BookshelfAssistantReasoningEffort
}>({})
const panelX = ref(0)
const panelY = ref(0)
const hasPosition = ref(false)
const dragging = ref(false)
const dragOffsetX = ref(0)
const dragOffsetY = ref(0)
const disabled = computed(() => loadingStatus.value || Boolean(statusMessage.value))
const panelStyle = computed(() => ({
  left: `${panelX.value}px`,
  top: `${panelY.value}px`,
}))
const reasoningEffortLabels = {
  minimal: '不思考',
  low: '低',
  medium: '中',
  high: '高',
} as const
const reasoningControl = computed(() => runtime.value?.reasoningControl ?? { mode: 'none' as const })
const reasoningEnabled = computed(() => Boolean(reasoning.value.enabled))
const selectedReasoningEffort = computed(() => reasoning.value.effort ?? reasoningControl.value.defaultEffort ?? 'medium')
const reasoningEffortOptions = computed(() =>
  (reasoningControl.value.efforts ?? []).map((effort) => ({
    label: reasoningEffortLabels[effort],
    value: effort,
  })),
)
const displayModelId = computed(() => runtime.value?.model ?? '')
const toolDisplayNames = computed(() =>
  Object.fromEntries(
    (runtime.value?.tools ?? []).map((tool) => [tool.name, tool.displayName]),
  ) as Record<string, string>,
)
const contextStatus = computed(() => {
  const contextWindowTokens = runtime.value?.contextWindowTokens ?? 0

  if (!runtime.value || !contextWindowTokens) {
    return null
  }

  const inputTokens = latestInputTokens.value
  const usedPercent = typeof inputTokens === 'number'
    ? Math.min(Math.max(Math.round((inputTokens / contextWindowTokens) * 100), 0), 100)
    : null

  return {
    usedPercent,
    usedTokensText: formatTokenCountCompact(inputTokens),
    windowTokensText: formatTokenCount(contextWindowTokens),
  }
})
const chatTransport = shallowRef(createChatTransport())
const assistantChat = shallowRef<Chat<UIMessage>>(createAssistantChat(chatId.value))

watch(() => props.show, (value) => {
  if (value) {
    ensurePanelPosition()
    void loadAssistantState()
  }
})

watch(() => [props.bookId, props.slot] as const, () => {
  runtime.value = null
  sessionLoaded.value = false
  latestInputTokens.value = null
  reasoning.value = {}
  resetChat()
  if (props.show) {
    void loadAssistantState()
  }
})

watch(runtime, (value) => {
  reasoning.value = value
    ? readAiReasoningPreference(REASONING_STORAGE_KEY, value.reasoningControl)
    : {}
})

onBeforeUnmount(() => {
  stopDragging()
})

async function loadAssistantState() {
  if (!props.bookId) {
    return
  }

  loadingStatus.value = true
  statusMessage.value = '正在检查解析状态。'
  statusType.value = 'info'

  try {
    const [job, runtimeInfo, session] = await Promise.all([
      fetchBookshelfMineruJob(props.bookId),
      fetchBookshelfAssistantRuntime(props.bookId),
      fetchBookshelfReaderAssistantSession(props.bookId, props.slot),
    ])

    runtime.value = runtimeInfo
    sessionLoaded.value = true
    resetChat(session.sessionId || createChatId(), session.messages)

    if (!job) {
      statusMessage.value = '请先在书架总览页完成 MinerU 解析。'
      statusType.value = 'warning'
      return
    }

    if (job.state !== 'done') {
      statusMessage.value = job.state === 'failed'
        ? job.errorMessage || 'MinerU 解析失败，请在书架总览页重试。'
        : 'MinerU 解析还未完成，请稍后再使用 AI 助手。'
      statusType.value = job.state === 'failed' ? 'error' : 'warning'
      return
    }

    statusMessage.value = ''
    statusType.value = 'success'
  } catch (error) {
    sessionLoaded.value = false
    statusMessage.value = getErrorMessage(error, '读取 MinerU 解析状态失败。')
    statusType.value = 'error'
  } finally {
    loadingStatus.value = false
  }
}

function resetChat(nextChatId = createChatId(), messages: UIMessage[] = []) {
  chatId.value = nextChatId
  chatKey.value += 1
  latestInputTokens.value = readInputTokensFromMessages(messages)
  chatTransport.value = createChatTransport()
  assistantChat.value = createAssistantChat(nextChatId, messages)
}

async function handleChatRequestStart() {
  await nextTick()
  await persistAssistantSession()
}

async function handleNewSession() {
  if (!props.bookId) {
    resetChat()
    return
  }

  try {
    await deleteBookshelfReaderAssistantSession(props.bookId, props.slot)
    sessionLoaded.value = true
    resetChat()
  } catch (error) {
    statusMessage.value = getErrorMessage(error, '清理阅读助手会话失败。')
    statusType.value = 'error'
  }
}

function toggleDeepReference() {
  contextMode.value = contextMode.value === 'deep' ? 'nearby' : 'deep'
}

function handleToggleReasoning() {
  reasoning.value = writeAiReasoningPreference(REASONING_STORAGE_KEY, reasoningControl.value, {
    enabled: !reasoningEnabled.value,
  })
}

function handleSelectReasoningEffort(value: string | null) {
  if (value !== 'minimal' && value !== 'low' && value !== 'medium' && value !== 'high') {
    return
  }

  reasoning.value = writeAiReasoningPreference(REASONING_STORAGE_KEY, reasoningControl.value, {
    effort: value,
  })
}

function createAssistantChat(id: string, messages: UIMessage[] = []) {
  return markRaw(new Chat<UIMessage>({
    id,
    messages,
    transport: chatTransport.value,
    onFinish: ({ message, messages }) => {
      latestInputTokens.value = readInputTokensFromMessages([message]) ?? readInputTokensFromMessages(messages)
      void persistAssistantSession(messages)
    },
  }))
}

function createChatTransport() {
  return markRaw(new DefaultChatTransport({
    api: `${String(apiClient.defaults.baseURL ?? getApiBaseUrl())}/bookshelf/books/${props.bookId}/assistant/chat?slot=${props.slot}`,
    prepareSendMessagesRequest: ({ id, messages }: { id: string; messages: UIMessage[] }) => ({
      body: {
        id,
        currentPage: props.currentPage,
        contextMode: contextMode.value,
        reasoning: reasoning.value,
        outlineItems: normalizeOutlineItems(props.outlineItems),
        messages,
        message: messages[messages.length - 1],
      },
    }),
  }))
}

async function persistAssistantSession(messages: UIMessage[] = assistantChat.value.messages) {
  if (!props.bookId || !sessionLoaded.value) {
    return
  }

  try {
    await saveBookshelfReaderAssistantSession(props.bookId, {
      sessionId: chatId.value,
      messages,
    }, props.slot)
  } catch (error) {
    console.warn('[bookshelf] save reader assistant session failed', error)
  }
}

function readInputTokensFromMessages(messages: UIMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const metadata = messages[index]?.metadata

    if (typeof metadata !== 'object' || metadata === null) {
      continue
    }

    const contextUsage = (metadata as { contextUsage?: unknown }).contextUsage

    if (typeof contextUsage !== 'object' || contextUsage === null) {
      continue
    }

    const inputTokens = (contextUsage as { inputTokens?: unknown }).inputTokens

    if (typeof inputTokens === 'number' && Number.isFinite(inputTokens) && inputTokens >= 0) {
      return inputTokens
    }
  }

  return null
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

function formatTokenCountCompact(value: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? formatTokenCount(value)
    : '--'
}

function trimTrailingZeros(value: string) {
  return value.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')
}

function ensurePanelPosition() {
  if (hasPosition.value) {
    clampPanelPosition()
    return
  }

  const size = readPanelSize()
  panelX.value = Math.max(window.innerWidth - size.width - 28, 28)
  panelY.value = 86
  hasPosition.value = true
  clampPanelPosition()
}

function handleDragStart(event: MouseEvent) {
  event.preventDefault()
  dragging.value = true
  dragOffsetX.value = event.clientX - panelX.value
  dragOffsetY.value = event.clientY - panelY.value
  window.addEventListener('mousemove', handleDragMove)
  window.addEventListener('mouseup', stopDragging)
}

function handleDragMove(event: MouseEvent) {
  if (!dragging.value) {
    return
  }

  panelX.value = event.clientX - dragOffsetX.value
  panelY.value = event.clientY - dragOffsetY.value
  clampPanelPosition()
}

function stopDragging() {
  if (!dragging.value) {
    return
  }

  dragging.value = false
  window.removeEventListener('mousemove', handleDragMove)
  window.removeEventListener('mouseup', stopDragging)
}

function clampPanelPosition() {
  const size = readPanelSize()
  panelX.value = Math.min(Math.max(panelX.value, 12), Math.max(window.innerWidth - size.width - 12, 12))
  panelY.value = Math.min(Math.max(panelY.value, 12), Math.max(window.innerHeight - size.height - 12, 12))
}

function readPanelSize() {
  const width = Math.min(430, Math.max(window.innerWidth - 48, 320))
  const height = Math.min(720, Math.max(window.innerHeight - 120, 480))

  return {
    width,
    height,
  }
}

function createChatId() {
  return `reader-assistant-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function normalizeOutlineItems(items: PdfOutlineNode[]): AssistantOutlineItem[] {
  return items.map((item) => ({
    label: item.label,
    pageNumber: item.pageNumber,
    children: normalizeOutlineItems(item.children),
  }))
}
</script>

<style scoped>
.reader-assistant-panel {
  position: fixed;
  z-index: 32;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(430px, calc(100vw - 48px));
  height: min(720px, calc(100vh - 120px));
  min-height: 480px;
  padding: 12px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 14px;
  background: var(--upan-panel-bg);
  box-shadow: 0 22px 56px rgba(15, 23, 42, 0.2);
}

.assistant-window-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 2px 2px 8px;
  border-bottom: 1px solid var(--upan-surface-border);
  cursor: move;
  user-select: none;
}

.assistant-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.assistant-title strong {
  color: var(--upan-strong-text);
  font-size: 14px;
  line-height: 1.35;
}

.assistant-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.assistant-chat {
  flex: 1;
  min-height: 0;
}

.assistant-composer-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0 8px;
  pointer-events: auto;
}

.feature-tag {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--upan-muted-text) 46%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--n-card-color) 92%, black);
  color: var(--upan-muted-text);
  font-size: 12px;
  cursor: pointer;
}

.feature-tag-active {
  border-color: color-mix(in srgb, var(--n-primary-color) 82%, transparent);
  background: color-mix(in srgb, var(--n-primary-color) 14%, transparent);
  color: var(--n-primary-color);
}

.assistant-input-options {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.reasoning-select {
  width: 104px;
}

.reasoning-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  min-width: 52px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 86%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--n-card-color) 92%, black);
  color: var(--upan-muted-text);
  font-size: 12px;
  cursor: pointer;
}

.reasoning-chip-active {
  border-color: color-mix(in srgb, var(--n-primary-color) 72%, transparent);
  background: color-mix(in srgb, var(--n-primary-color) 14%, transparent);
  color: var(--n-primary-color);
}
</style>
