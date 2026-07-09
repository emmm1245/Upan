<!-- 这个文件用于渲染通用模块知识点敏感度测试页，并管理单卡训练工作区。 -->
<template>
  <section class="generic-point-sensitivity-page">
    <div v-if="isWorkspace" class="toolbar-actions">
      <n-tag size="small" type="default">{{ stageLabel }}</n-tag>
      <n-button
        v-if="pointSensitivityStore.status === 'error'"
        secondary
        :disabled="retrying"
        :loading="retrying"
        @click="handleRetry"
      >
        重新生成
      </n-button>
      <n-button secondary @click="handleClear">
        清空结果
      </n-button>
    </div>

    <section v-if="!isWorkspace" class="panel control-panel">
      <header class="panel-header">选择内容</header>

      <p class="panel-description">
        先选一组知识点来源，再开始生成联想型问答卡片。
      </p>

      <n-radio-group v-model:value="preset" class="preset-group">
        <div class="preset-grid">
          <n-radio-button
            v-for="option in presetOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </n-radio-button>
        </div>
      </n-radio-group>

      <div class="control-actions">
        <n-button type="primary" size="large" @click="handleGenerate">
          开始生成
        </n-button>
      </div>
    </section>

    <section v-else class="panel workspace-panel">
      <n-alert v-if="pointSensitivityStore.errorMessage" type="error" :show-icon="false" class="top-alert">
        {{ pointSensitivityStore.errorMessage }}
      </n-alert>

      <div class="workspace-meta">
        <div>
          <h3 class="workspace-title">知识点敏感度测试</h3>
          <p class="workspace-summary">
            {{ presetSummary }} · 已生成 {{ pointSensitivityStore.generatedCount }} 张 · 跳过 {{ pointSensitivityStore.skippedCount }} 条
            <template v-if="pointSensitivityStore.totalPlanned > 0">
              · 计划处理 {{ pointSensitivityStore.totalPlanned }} 条知识点
            </template>
          </p>
        </div>
      </div>

      <div v-if="pointSensitivityStore.status === 'generating'" class="streaming-banner">
        <n-spin size="small" />
        <span>{{ stageBanner }}</span>
      </div>

      <template v-if="currentCard">
        <article class="card-shell">
          <div class="card-shell__head">
            <div class="card-head-main">
              <div class="card-index">第 {{ pointSensitivityStore.currentIndex + 1 }} / {{ pointSensitivityStore.generatedCount }} 张</div>
              <h4 class="card-title">看到这些线索，你应该立刻想到什么？</h4>
              <n-button
                v-if="showSourceButton"
                type="success"
                secondary
                size="small"
                class="source-button"
                @click="openSourceModal"
              >
                来源知识点
              </n-button>
            </div>
            <div class="tag-list">
              <n-tag v-for="tagName in currentCard.tagNames" :key="tagName" size="small" round>{{ tagName }}</n-tag>
            </div>
          </div>

          <section class="qa-panel">
            <div class="qa-section">
              <div class="qa-label">提问</div>
              <div class="qa-content">
                <app-markdown-renderer :content="currentCard.question" />
              </div>
            </div>

            <div class="qa-section qa-section--answer">
              <div class="qa-label-row">
                <div class="qa-label">答案</div>
                <n-button secondary size="small" @click="toggleAnswer">
                  {{ pointSensitivityStore.showAnswer ? '隐藏答案' : '查看答案' }}
                </n-button>
              </div>
              <div v-if="pointSensitivityStore.showAnswer" class="qa-content">
                <app-markdown-renderer :content="currentCard.answer" />
              </div>
              <div v-else class="answer-placeholder">
                先自己回忆，再点击查看答案。
              </div>
            </div>
          </section>
        </article>

        <section class="action-bar">
          <n-button secondary :disabled="!canGoPrevious" @click="handlePrevious">
            上一张
          </n-button>
          <n-button secondary :disabled="!canTriggerNext" @click="handleNext">
            下一张
          </n-button>
        </section>
      </template>

      <n-empty
        v-else
        :description="pointSensitivityStore.status === 'generating' ? '正在生成第一张卡片...' : '当前没有可用卡片，请重新生成。'"
      />
    </section>

    <n-modal
      v-model:show="showSourceModal"
      :class="['source-modal', { 'source-modal--ai': sourceAiActive }]"
      :auto-focus="false"
      :trap-focus="false"
      display-directive="show"
    >
      <section
        v-if="currentCard"
        class="source-dialog-card"
        :class="{ 'source-dialog-card--ai': sourceAiActive }"
      >
        <header class="source-dialog-header">
          <div class="source-dialog-title-group">
            <h3 class="source-modal-title">来源知识点</h3>
            <n-button
              secondary
              size="small"
              class="source-ai-trigger"
              :loading="sourceAiStarting"
              :disabled="sourceAiBusy"
              @click="handleAskSourceAi"
            >
              问问AI
            </n-button>
          </div>
          <button type="button" class="source-dialog-close" aria-label="关闭" @click="showSourceModal = false">
            ×
          </button>
        </header>

        <section class="source-knowledge-panel">
          <app-markdown-renderer class="source-modal-text" :content="currentCard.pointContentMd" />
        </section>

        <section v-if="sourceAiActive && sourceAiChat" class="source-ai-workspace">
          <AiChat
            class="source-ai-chat"
            :chat-instance="sourceAiChat"
            :chat-id="sourceAiChat.id"
            :initial-messages="sourceAiChat.messages"
            :transport="sourceAiTransport"
            :disabled="sourceAiStarting"
            :disabled-reason="sourceAiError"
            :hidden-message-ids="[buildHiddenSourceAiMessageId(currentCard.pointId)]"
            :show-composer="pointSensitivityStore.sourceAiInputVisible"
            empty-text=""
            input-placeholder="继续追问这个知识点，Ctrl+Enter 发送。"
            assistant-empty-text="正在组织讲解。"
            assistant-title="AI"
            user-title="我"
            @persisted="persistSourceAiMessages"
          />
        </section>
      </section>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { DefaultChatTransport, type UIMessage } from 'ai'
import { Chat } from '@ai-sdk/vue'
import { computed, markRaw, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NAlert, NButton, NEmpty, NModal, NRadioButton, NRadioGroup, NSpin, NTag, useMessage } from 'naive-ui'

import { getApiBaseUrl } from '../../app/config/runtime'
import { apiClient } from '../../app/api/client'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'
import { type GenericPointSensitivityPreset } from '../../app/api/generic-modules'
import { useGenericPointSensitivityStore } from '../../app/store/generic-point-sensitivity'
import { getErrorMessage } from '../../app/utils/error'
import { AiChat } from '../../components/ai'

const route = useRoute()
const message = useMessage()
const moduleId = computed(() => String(route.params.moduleId ?? ''))
const pointSensitivityStore = useGenericPointSensitivityStore()
const retrying = ref(false)
const preset = ref<GenericPointSensitivityPreset>('yesterday')
const showSourceModal = ref(false)
const sourceUnlockedCardIds = ref<string[]>([])
const sourceAiChat = shallowRef<Chat<UIMessage> | null>(null)
const sourceAiError = ref('')
const sourceAiStarting = ref(false)
const sourceAiTransport = shallowRef<DefaultChatTransport<UIMessage>>(createSourceAiTransport(null))

const presetOptions: Array<{
  value: GenericPointSensitivityPreset
  label: string
}> = [
  {
    value: 'yesterday',
    label: '昨日知识点',
  },
  {
    value: 'latest-10',
    label: '最近10条知识点',
  },
  {
    value: 'random-3',
    label: '随机3条',
  },
  {
    value: 'recent-3d-random-10',
    label: '最近3天随机10条',
  },
  {
    value: 'recent-7d-random-15',
    label: '最近7天随机15条',
  },
  {
    value: 'today',
    label: '今日知识点',
  },
]

const isWorkspace = computed(() => pointSensitivityStore.viewMode === 'workspace')
const currentCard = computed(() => pointSensitivityStore.cards[pointSensitivityStore.currentIndex] ?? null)
const hasAnyCard = computed(() => pointSensitivityStore.cards.length > 0)
const canGoPrevious = computed(() => pointSensitivityStore.currentIndex > 0)
const canGoNext = computed(() => pointSensitivityStore.currentIndex < pointSensitivityStore.cards.length - 1)
const canTriggerNext = computed(() => hasAnyCard.value && (canGoNext.value || pointSensitivityStore.status === 'generating'))
const showSourceButton = computed(() => (
  !!currentCard.value && (pointSensitivityStore.showAnswer || sourceUnlockedCardIds.value.includes(currentCard.value.id))
))
const sourceAiActive = computed(() => (
  !!currentCard.value && pointSensitivityStore.sourceAiPointId === currentCard.value.pointId
))
const sourceAiBusy = computed(() => (
  sourceAiStarting.value
  || sourceAiChat.value?.status === 'submitted'
  || sourceAiChat.value?.status === 'streaming'
))
const presetLabelMap: Record<GenericPointSensitivityPreset, string> = {
  yesterday: '昨日知识点',
  'latest-10': '最近10条知识点',
  'random-3': '随机3条',
  'recent-3d-random-10': '最近3天随机10条',
  'recent-7d-random-15': '最近7天随机15条',
  today: '今日知识点',
}

const presetSummary = computed(() => presetLabelMap[pointSensitivityStore.preset])
const stageLabel = computed(() => {
  if (pointSensitivityStore.status === 'error') {
    return '生成失败'
  }

  if (pointSensitivityStore.status === 'ready') {
    return '训练就绪'
  }

  if (pointSensitivityStore.status === 'generating') {
    return '生成中'
  }

  return '等待开始'
})
const stageBanner = computed(() => {
  if (pointSensitivityStore.generatedCount === 0) {
    return '正在生成第一张卡片...'
  }

  return '后续卡片继续生成中，可先开始训练。'
})

onMounted(() => {
  pointSensitivityStore.switchModule(moduleId.value)
  pointSensitivityStore.restorePersistedState()
  preset.value = pointSensitivityStore.hydrateForm().preset

  if (pointSensitivityStore.viewMode === 'workspace' && pointSensitivityStore.status === 'generating') {
    void pointSensitivityStore.ensureGenerationRunning()
  }
})

function handleGenerate() {
  pointSensitivityStore.startGenerationSession({
    preset: preset.value,
  })

  void pointSensitivityStore.ensureGenerationRunning()
}

async function handleRetry() {
  retrying.value = true

  try {
    await pointSensitivityStore.retryGeneration()
  } finally {
    retrying.value = false
  }
}

function handleClear() {
  showSourceModal.value = false
  sourceUnlockedCardIds.value = []
  pointSensitivityStore.clearWorkflow()
}

function toggleAnswer() {
  if (!pointSensitivityStore.showAnswer && currentCard.value) {
    unlockSourceButton(currentCard.value.id)
  }

  pointSensitivityStore.setShowAnswer(!pointSensitivityStore.showAnswer)
}

function handlePrevious() {
  showSourceModal.value = false
  pointSensitivityStore.goToPreviousCard()
}

function handleNext() {
  if (pointSensitivityStore.goToNextCard()) {
    showSourceModal.value = false
    return
  }

  if (pointSensitivityStore.status === 'generating') {
    message.info('下一张还在生成中。')
    return
  }

  message.info('已经是最后一张。')
}

function unlockSourceButton(cardId: string) {
  if (sourceUnlockedCardIds.value.includes(cardId)) {
    return
  }

  sourceUnlockedCardIds.value = [...sourceUnlockedCardIds.value, cardId]
}

function openSourceModal() {
  if (!currentCard.value) {
    return
  }

  showSourceModal.value = true

  if (sourceAiActive.value) {
    ensureSourceAiChat()
  }
}

async function handleAskSourceAi() {
  const card = currentCard.value

  if (!card) {
    return
  }

  sourceAiError.value = ''
  sourceAiStarting.value = true
  pointSensitivityStore.activateSourceAiSession(card.pointId)
  const chat = createSourceAiChat(card, [])
  sourceAiChat.value = chat
  pointSensitivityStore.setSourceAiMessages([])
  pointSensitivityStore.setSourceAiInputVisible(false)

  try {
    await chat.sendMessage({
      id: buildHiddenSourceAiMessageId(card.pointId),
      role: 'user',
      parts: [
        {
          type: 'text',
          text: '讲解该内容',
        },
      ],
    })
  } catch (error) {
    sourceAiError.value = getErrorMessage(error, '知识点讲解失败。')
  } finally {
    sourceAiStarting.value = false
    persistSourceAiMessages()
  }
}

function ensureSourceAiChat() {
  const card = currentCard.value

  if (!card) {
    sourceAiChat.value = null
    return null
  }

  if (sourceAiChat.value?.id === card.pointId) {
    return sourceAiChat.value
  }

  const messages = pointSensitivityStore.sourceAiPointId === card.pointId
    ? pointSensitivityStore.sourceAiMessages
    : []
  const chat = createSourceAiChat(card, messages)
  sourceAiChat.value = chat
  return chat
}

function createSourceAiChat(card: NonNullable<typeof currentCard.value>, messages: UIMessage[]) {
  sourceAiTransport.value = createSourceAiTransport(card)

  return markRaw(new Chat<UIMessage>({
    id: card.pointId,
    messages,
    transport: sourceAiTransport.value,
    onFinish: ({ messages: nextMessages }) => {
      sourceAiError.value = ''
      pointSensitivityStore.setSourceAiMessages(nextMessages)
      pointSensitivityStore.setSourceAiInputVisible(true)
    },
    onError: (error) => {
      sourceAiError.value = getErrorMessage(error, '知识点讲解失败。')
      persistSourceAiMessages()
    },
  }))
}

function createSourceAiTransport(card: NonNullable<typeof currentCard.value> | null) {
  return markRaw(new DefaultChatTransport<UIMessage>({
    api: `${String(apiClient.defaults.baseURL ?? getApiBaseUrl())}/generic-modules/${moduleId.value}/sensitivity/explain/chat`,
    prepareSendMessagesRequest: ({ messages: nextMessages }: { id: string; messages: UIMessage[] }) => ({
      body: {
        pointId: card?.pointId ?? '',
        pointContentMd: card?.pointContentMd ?? '',
        tagNames: card?.tagNames ?? [],
        messages: nextMessages,
        message: nextMessages[nextMessages.length - 1],
      },
    }),
  }))
}

function persistSourceAiMessages() {
  const chat = sourceAiChat.value

  if (!chat || !sourceAiActive.value) {
    return
  }

  pointSensitivityStore.setSourceAiMessages(chat.messages)
}

function buildHiddenSourceAiMessageId(pointId: string) {
  return `generic-point-sensitivity-source-ai-hidden-${moduleId.value}-${pointId}`
}

watch(moduleId, (nextModuleId) => {
  showSourceModal.value = false
  sourceUnlockedCardIds.value = []
  sourceAiChat.value = null
  sourceAiError.value = ''
  sourceAiStarting.value = false
  pointSensitivityStore.switchModule(nextModuleId)
  preset.value = pointSensitivityStore.hydrateForm().preset

  if (pointSensitivityStore.viewMode === 'workspace' && pointSensitivityStore.status === 'generating') {
    void pointSensitivityStore.ensureGenerationRunning()
  }
})

watch(() => currentCard.value?.pointId ?? '', () => {
  sourceAiChat.value = null
  sourceAiError.value = ''
  sourceAiStarting.value = false

  if (sourceAiActive.value) {
    ensureSourceAiChat()
  }
})
</script>

<style scoped>
.generic-point-sensitivity-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.panel {
  padding: 24px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.panel-header {
  margin-bottom: 10px;
  font-size: 14px;
  font-weight: 600;
}

.control-panel {
  max-width: 820px;
}

.panel-description {
  margin: 0 0 18px;
  color: var(--upan-soft-text);
  line-height: 1.7;
}

.preset-group {
  display: block;
  width: 100%;
}

.preset-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.preset-grid :deep(.n-radio-button) {
  width: 100%;
}

.preset-grid :deep(.n-radio-button__state-border),
.preset-grid :deep(.n-radio-button__button) {
  width: 100%;
}

.preset-grid :deep(.n-radio-button__button) {
  justify-content: center;
  min-height: 46px;
}

.control-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.workspace-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.top-alert {
  margin-bottom: 2px;
}

.workspace-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.workspace-summary {
  margin: 10px 0 0;
  color: var(--upan-soft-text);
}

.streaming-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
  color: var(--upan-muted-text);
}

.card-shell {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.card-shell__head {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.card-head-main {
  position: relative;
  min-width: 0;
  padding-right: 110px;
}

.card-index {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.card-title {
  margin: 8px 0 0;
  font-size: 20px;
  font-weight: 600;
}

.source-button {
  position: absolute;
  top: 20px;
  right: 0;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.qa-panel {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 20px 0 0;
}

.qa-section {
  display: flex;
  flex-direction: column;
}

.qa-section + .qa-section {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.qa-label,
.qa-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.qa-content {
  line-height: 1.8;
}

.qa-section--answer {
  min-height: 200px;
}

.answer-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  border: 1px dashed var(--upan-panel-border);
  border-radius: 16px;
  color: var(--upan-soft-text);
  background: var(--upan-surface-bg);
}

.action-bar {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.source-modal {
  width: min(760px, calc(100vw - 48px));
}

.source-modal--ai {
  width: min(1360px, calc(100vw - 40px));
}

.source-dialog-card {
  position: relative;
  display: grid;
  grid-template-rows: auto auto;
  gap: 18px;
  max-height: calc(100vh - 40px);
  padding: 26px 30px 30px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--upan-panel-bg) 96%, white);
  box-shadow: var(--upan-panel-shadow);
  overflow: hidden;
  pointer-events: auto;
}

.source-dialog-card--ai {
  grid-template-rows: auto 150px minmax(0, 1fr) auto;
  height: calc(100vh - 40px);
  gap: 14px;
}

.source-dialog-header {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
}

.source-dialog-title-group {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.source-dialog-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  padding: 0 0 3px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--upan-muted-text);
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}

.source-dialog-close:hover {
  background: var(--upan-surface-bg);
  color: var(--upan-strong-text);
}

.source-modal-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.source-knowledge-panel {
  position: relative;
  min-height: 0;
  max-height: min(60vh, 560px);
  overflow: auto;
  padding: 18px 26px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
  line-height: 1.8;
}

.source-dialog-card--ai .source-knowledge-panel {
  max-height: none;
}

.source-modal-text {
  min-width: 0;
}

.source-ai-trigger {
  flex: 0 0 auto;
}

.source-ai-workspace {
  position: relative;
  z-index: 2;
  min-height: 0;
  overflow: hidden;
  pointer-events: auto;
}

.source-ai-chat {
  min-height: 0;
  height: 100%;
}

.source-ai-chat :deep(.ai-conversation) {
  border-radius: 16px;
  box-shadow: none;
}

.source-ai-chat :deep(.ai-conversation-scroll) {
  overscroll-behavior: contain;
}

@media (max-width: 960px) {
  .panel {
    padding: 20px;
  }

  .preset-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .toolbar-actions,
  .action-bar,
  .card-shell__head {
    flex-wrap: wrap;
  }

  .card-head-main {
    width: 100%;
    padding-right: 0;
  }

  .source-button {
    position: static;
    margin-top: 12px;
  }
}

@media (max-width: 640px) {
  .preset-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .control-actions {
    justify-content: stretch;
  }

  .control-actions :deep(.n-button) {
    width: 100%;
  }
}
</style>
