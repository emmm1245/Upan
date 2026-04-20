<!-- 这个文件用于渲染 UAgent 沉浸式工作台，并通过 store 持有真实聊天流。 -->
<template>
  <section class="uagent-page">
    <header class="uagent-topbar">
      <div class="topbar-left">
        <n-button tertiary class="back-button" @click="handleBack">
          返回工作台
        </n-button>

        <div class="title-block">
          <span class="eyebrow">UAgent V1</span>
          <h1 class="title">UAgent 工作台</h1>
        </div>
      </div>

      <div class="topbar-right">
        <AiContextWidget
          v-if="contextStatus"
          :model-id="displayModelId"
          :used-percent="contextStatus.usedPercent"
          :used-tokens-text="contextStatus.usedTokensText"
          :total-tokens-text="contextStatus.windowTokensText"
        />

        <AppDayNightThemeSwitchLocal
          :value="uiStore.isDarkMode"
          aria-label="切换深色模式"
          @update:value="uiStore.setDarkMode"
        />

        <n-tag size="small" round :bordered="false" type="warning">
          实验性
        </n-tag>
      </div>
    </header>

    <main class="uagent-body">
      <aside class="session-panel">
        <div class="session-head">
          <h2>会话</h2>
          <n-button text type="primary" :disabled="Boolean(store.runtimeError)" @click="handleCreateSession">
            新建会话
          </n-button>
        </div>

        <div v-if="store.runtimeError" class="session-error">
          <n-alert type="error" :show-icon="false">
            {{ store.runtimeError }}
          </n-alert>
        </div>

        <div v-else-if="store.loadingSessions" class="session-loading">
          <n-spin size="small" />
        </div>

        <nav v-else class="session-list" aria-label="UAgent 会话列表">
          <button
            v-for="session in store.sessions"
            :key="session.id"
            type="button"
            class="session-item"
            :class="{ 'session-item-active': session.id === store.currentSessionId }"
            @click="handleSelectSession(session.id)"
            @contextmenu.prevent="handleSessionContextMenu($event, session.id)"
          >
            <span class="session-title">{{ session.title || '新会话' }}</span>
            <span class="session-meta">
              {{ getRunStatusLabel(session.lastRunStatus) }} · {{ formatDateTime(session.lastMessageAt) }}
            </span>
          </button>

          <div v-if="store.sessions.length === 0" class="session-empty">
            暂无会话
          </div>
        </nav>
      </aside>

      <section class="workspace-panel">
        <n-spin v-if="store.loadingCurrent" size="small" class="workspace-loading" />

        <template v-else-if="store.currentDetail && store.currentChat">
          <div class="workspace-layout" :class="{ 'workspace-layout-with-sidebar': latestTodos.length > 0 }">
            <div class="workspace-chat">
              <AiChatPanel
                :key="store.currentDetail.session.id"
                :chat-instance="store.currentChat"
                :chat-id="store.currentDetail.session.id"
                :initial-messages="store.currentDetail.messages"
                :transport="store.chatTransport"
                :disabled="Boolean(store.runtimeError)"
                :disabled-reason="store.runtimeError"
                :upload-file="uploadUAgentFile"
                :draft-storage-key="`upan.uagent.draft.${store.currentDetail.session.id}`"
                empty-text="请输入你的任务。"
                input-placeholder="把任务交给 UAgent~"
                assistant-empty-text="UAgent 正在组织响应。"
                assistant-title=""
                user-title=""
                accepted-file-types="image/*,.pdf,.txt,.md,.csv,.json"
                attachment-trigger-tooltip="添加图片或文件"
                :tool-display-names="toolDisplayNames"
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
              </AiChatPanel>
            </div>

            <aside
              v-if="latestTodos.length > 0"
              class="todo-sidebar"
              :class="{ 'todo-sidebar-collapsed': todoSidebarCollapsed }"
            >
              <button
                type="button"
                class="todo-sidebar-toggle"
                @click="todoSidebarCollapsed = !todoSidebarCollapsed"
              >
                <span v-if="!todoSidebarCollapsed">任务</span>
                <span v-else>任务</span>
                <span v-if="!todoSidebarCollapsed" class="todo-sidebar-summary">{{ todoSummary }}</span>
              </button>

              <div v-if="!todoSidebarCollapsed" class="todo-sidebar-body">
                <div class="todo-sidebar-head">
                  <h3>任务清单</h3>
                  <span>{{ latestTodos.length }} 项</span>
                </div>

                <ol class="todo-sidebar-list">
                  <li
                    v-for="(item, index) in latestTodos"
                    :key="`${index}-${item.content}`"
                    class="todo-sidebar-item"
                    :class="`todo-sidebar-item-${item.status}`"
                  >
                    <span class="todo-sidebar-marker" />
                    <div class="todo-sidebar-copy">
                      <p class="todo-sidebar-content">{{ item.content }}</p>
                      <p class="todo-sidebar-status">{{ getTodoStatusText(item.status, item.activeForm) }}</p>
                    </div>
                  </li>
                </ol>
              </div>
            </aside>
          </div>
        </template>

        <div v-else class="workspace-placeholder">
          <p>新建一个会话开始工作。</p>
        </div>
      </section>
    </main>

    <AppSingleFieldModal
      :show="showRenameModal"
      v-model:value="renameTitle"
      title="重命名会话"
      placeholder="请输入会话名称"
      :loading="renamingSession"
      @update:show="(value) => !value && closeRenameModal()"
      @confirm="handleRenameSession"
    />

    <AppContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :items="contextMenuItems"
      @select="handleContextMenuSelect"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NSelect, NSpin, NTag, useDialog, useMessage } from 'naive-ui'
import { useRouter } from 'vue-router'

import type { UAgentSessionRecord } from '../../app/api/uagent'
import { uploadUAgentFile } from '../../app/api/uagent'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import { useUiStore } from '../../app/store/ui'
import { useUAgentStore } from '../../app/store/uagent'
import AppContextMenu, { type AppContextMenuItem } from '../../components/AppContextMenu.vue'
import AppDayNightThemeSwitchLocal from '../../components/AppDayNightThemeSwitchLocal.vue'
import AppSingleFieldModal from '../../components/AppSingleFieldModal.vue'
import AiChatPanel from '../../components/ai/AiChatPanel.vue'
import AiContextWidget from '../../components/ai/AiContextWidget.vue'

type ContextMenuAction = 'rename' | 'delete'
type ContextMenuState = {
  visible: boolean
  x: number
  y: number
  sessionId: string
}
type TodoItem = {
  content: string
  activeForm: string
  status: 'pending' | 'in_progress' | 'completed'
}

const router = useRouter()
const dialog = useDialog()
const message = useMessage()
const uiStore = useUiStore()
const store = useUAgentStore()
const sessionUsageMap = ref(new Map<string, number>())
const todoSidebarCollapsed = ref(false)
const showRenameModal = ref(false)
const renameSessionId = ref('')
const renameTitle = ref('')
const renamingSession = ref(false)
const deletingSession = ref(false)
const contextMenu = ref<ContextMenuState>({
  visible: false,
  x: 0,
  y: 0,
  sessionId: '',
})
const toolDisplayNames = computed(() =>
  Object.fromEntries(
    (store.runtime?.tools ?? []).map((tool) => [tool.name, tool.displayName]),
  ) as Record<string, string>,
)
const reasoningEffortLabels = {
  minimal: '不思考',
  low: '低',
  medium: '中',
  high: '高',
} as const
const reasoningControl = computed(() => store.runtime?.reasoningControl ?? { mode: 'none' as const })
const reasoningEnabled = computed(() => Boolean(store.composerReasoning.enabled))
const selectedReasoningEffort = computed(() => store.composerReasoning.effort ?? reasoningControl.value.defaultEffort ?? 'medium')
const reasoningEffortOptions = computed(() =>
  (reasoningControl.value.efforts ?? []).map((effort) => ({
    label: reasoningEffortLabels[effort],
    value: effort,
  })),
)
const sessionMap = computed(() => new Map(store.sessions.map((session) => [session.id, session])))
const contextMenuItems = computed<AppContextMenuItem[]>(() => ([
  { key: 'rename', label: '重命名' },
  { key: 'delete', label: '删除' },
]))
const latestTodos = computed<TodoItem[]>(() => {
  const messages = store.currentChat?.messages ?? []

  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex -= 1) {
    const message = messages[messageIndex]

    if (message.role !== 'assistant') {
      continue
    }

    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex] as Record<string, unknown>
      const partType = typeof part.type === 'string' ? part.type : ''
      const state = typeof part.state === 'string' ? part.state : ''

      if (partType !== 'tool-todo_tool' || state !== 'output-available') {
        continue
      }

      return normalizeTodoItems('output' in part ? part.output : undefined)
    }
  }

  return normalizeTodoItems(store.currentDetail?.session.todos ?? [])
})
const todoSummary = computed(() => {
  const pendingCount = latestTodos.value.filter((item) => item.status === 'pending').length
  const inProgressCount = latestTodos.value.filter((item) => item.status === 'in_progress').length
  const completedCount = latestTodos.value.filter((item) => item.status === 'completed').length

  return `${inProgressCount} 进行中 · ${pendingCount} 待处理 · ${completedCount} 已完成`
})
const displayModelId = computed(() => store.runtime?.model ?? store.currentDetail?.session.model ?? '')
const displayInputTokens = computed(() => {
  const liveInputTokens = store.currentDetail?.contextUsage.inputTokens

  if (typeof liveInputTokens === 'number' && Number.isFinite(liveInputTokens) && liveInputTokens >= 0) {
    return liveInputTokens
  }

  const sessionId = store.currentDetail?.session.id ?? store.currentSessionId

  if (!sessionId) {
    return null
  }

  return sessionUsageMap.value.get(sessionId) ?? null
})
const contextStatus = computed(() => {
  const contextWindowTokens = store.runtime?.contextWindowTokens ?? 0

  if (!contextWindowTokens) {
    return null
  }

  const inputTokens = displayInputTokens.value
  const usedPercent = typeof inputTokens === 'number'
    ? Math.min(Math.max(Math.round((inputTokens / contextWindowTokens) * 100), 0), 100)
    : null

  return {
    usedPercent,
    usedTokensText: formatTokenCountCompact(inputTokens),
    windowTokensText: formatTokenCount(contextWindowTokens),
  }
})

watch(
  () => ({
    sessionId: store.currentDetail?.session.id ?? '',
    inputTokens: store.currentDetail?.contextUsage.inputTokens ?? null,
  }),
  ({ sessionId, inputTokens }) => {
    if (!sessionId || typeof inputTokens !== 'number' || !Number.isFinite(inputTokens) || inputTokens < 0) {
      return
    }

    sessionUsageMap.value.set(sessionId, inputTokens)
  },
  { immediate: true },
)

onMounted(() => {
  void initializePage()
  window.addEventListener('click', handleWindowClick)
  window.addEventListener('keydown', handleWindowKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', handleWindowClick)
  window.removeEventListener('keydown', handleWindowKeydown)
})

async function initializePage() {
  try {
    await store.initialize()
  } catch (error) {
    message.error(getErrorMessage(error, '初始化 UAgent 失败。'))
  }
}

async function handleCreateSession() {
  try {
    await store.createSessionAndSelect()
  } catch (error) {
    message.error(getErrorMessage(error, '创建 UAgent 会话失败。'))
  }
}

function handleToggleReasoning() {
  store.setComposerReasoning({
    enabled: !reasoningEnabled.value,
  })
}

function handleSelectReasoningEffort(value: string | null) {
  if (value !== 'minimal' && value !== 'low' && value !== 'medium' && value !== 'high') {
    return
  }

  store.setComposerReasoning({
    effort: value,
  })
}

async function handleSelectSession(sessionId: string) {
  hideContextMenu()

  try {
    await store.selectSession(sessionId)
  } catch (error) {
    message.error(getErrorMessage(error, '读取 UAgent 会话失败。'))
  }
}

async function handleSessionPersisted() {
  try {
    await store.syncCurrentSessionMeta()
  } catch (error) {
    message.error(getErrorMessage(error, '刷新 UAgent 会话状态失败。'))
  }
}

function handleSessionContextMenu(event: MouseEvent, sessionId: string) {
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    sessionId,
  }
}

function handleContextMenuAction(action: ContextMenuAction) {
  const session = contextMenu.value.sessionId ? sessionMap.value.get(contextMenu.value.sessionId) ?? null : null
  hideContextMenu()

  if (!session) {
    return
  }

  if (action === 'rename') {
    openRenameModal(session)
    return
  }

  void confirmDeleteSession(session)
}

function handleContextMenuSelect(key: string) {
  if (key !== 'rename' && key !== 'delete') {
    return
  }

  handleContextMenuAction(key)
}

function handleWindowClick() {
  hideContextMenu()
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    hideContextMenu()
  }
}

function hideContextMenu() {
  contextMenu.value.visible = false
}

function openRenameModal(session: UAgentSessionRecord) {
  renameSessionId.value = session.id
  renameTitle.value = session.title || '新会话'
  showRenameModal.value = true
}

function closeRenameModal() {
  showRenameModal.value = false
  renameSessionId.value = ''
  renameTitle.value = ''
}

async function handleRenameSession() {
  if (!renameSessionId.value) {
    return
  }

  renamingSession.value = true

  try {
    await store.renameSession(renameSessionId.value, renameTitle.value)
    closeRenameModal()
    message.success('会话名称已更新。')
  } catch (error) {
    message.error(getErrorMessage(error, '重命名 UAgent 会话失败。'))
  } finally {
    renamingSession.value = false
  }
}

async function confirmDeleteSession(session: UAgentSessionRecord) {
  dialog.warning({
    title: '删除会话',
    content: `确定删除“${session.title || '新会话'}”吗？会话中的运行记录也会一起删除。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: () => {
      void handleDeleteSession(session.id)
    },
  })
}

async function handleDeleteSession(sessionId: string) {
  if (deletingSession.value) {
    return
  }

  deletingSession.value = true

  try {
    await store.deleteSession(sessionId)
    message.success('会话已删除。')
  } catch (error) {
    message.error(getErrorMessage(error, '删除 UAgent 会话失败。'))
  } finally {
    deletingSession.value = false
  }
}

async function handleBack() {
  if (window.history.length > 1) {
    await router.back()
    return
  }

  await router.push('/english?tab=overview')
}

function getRunStatusLabel(status: string) {
  if (status === 'running') {
    return '运行中'
  }

  if (status === 'completed') {
    return '已完成'
  }

  if (status === 'failed') {
    return '失败'
  }

  if (status === 'cancelled') {
    return '已停止'
  }

  if (status === 'queued') {
    return '排队中'
  }

  return '未运行'
}

function normalizeTodoItems(input: unknown): TodoItem[] {
  const source = Array.isArray(input)
    ? input
    : (typeof input === 'object' && input !== null && Array.isArray((input as Record<string, unknown>).newTodos)
      ? (input as Record<string, unknown>).newTodos as unknown[]
      : [])

  return source.flatMap((item) => {
    if (typeof item !== 'object' || item === null) {
      return []
    }

    const record = item as Record<string, unknown>
    const content = typeof record.content === 'string' ? record.content.trim() : ''
    const activeForm = typeof record.activeForm === 'string' ? record.activeForm.trim() : ''
    const status = record.status

    if (
      !content ||
      !activeForm ||
      (status !== 'pending' && status !== 'in_progress' && status !== 'completed')
    ) {
      return []
    }

    return [{
      content,
      activeForm,
      status,
    } satisfies TodoItem]
  })
}

function getTodoStatusText(status: TodoItem['status'], activeForm: string) {
  if (status === 'completed') {
    return '已完成'
  }

  if (status === 'in_progress') {
    return activeForm
  }

  return '待处理'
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

</script>

<style scoped>
.uagent-page {
  min-height: 100vh;
  height: 100vh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 22px;
  padding: 24px 28px 22px;
  background:
    radial-gradient(circle at top left, rgba(188, 164, 119, 0.12), transparent 28%),
    radial-gradient(circle at top right, rgba(120, 136, 164, 0.08), transparent 24%),
    var(--n-body-color);
}

.uagent-topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.topbar-left {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.back-button {
  margin-top: 6px;
}

.title-block {
  min-width: 0;
}

.eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--upan-soft-text);
}

.title {
  margin: 8px 0 0;
  font-size: 34px;
  line-height: 1.02;
  color: var(--upan-strong-text);
}

.uagent-body {
  min-height: 0;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 26px;
}

.session-panel {
  min-height: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 16px;
  padding-top: 8px;
}

.session-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.session-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--upan-strong-text);
}

.session-error,
.session-loading {
  padding-right: 8px;
}

.session-loading {
  display: flex;
  align-items: center;
  min-height: 48px;
}

.session-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  overflow: auto;
}

.session-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 14px;
  border: none;
  border-left: 2px solid transparent;
  border-radius: 0 14px 14px 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.session-item:hover {
  background: color-mix(in srgb, var(--upan-strong-text) 4%, transparent);
}

.session-item-active {
  border-left-color: var(--n-primary-color);
  background: color-mix(in srgb, var(--n-primary-color) 10%, transparent);
}

.session-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--upan-strong-text);
}

.session-meta,
.session-empty {
  font-size: 12px;
  color: var(--upan-muted-text);
}

.session-empty {
  padding: 10px 14px;
}

.workspace-panel {
  min-height: 0;
  display: block;
  padding: 8px 0 0;
}

.workspace-layout {
  min-height: 0;
  height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.workspace-layout-with-sidebar {
  grid-template-columns: minmax(0, 1fr) auto;
}

.workspace-chat {
  min-height: 0;
  height: 100%;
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

.todo-sidebar {
  min-height: 0;
  height: 100%;
  width: 300px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 10px;
  transition: width 0.18s ease;
}

.todo-sidebar-collapsed {
  width: 52px;
}

.todo-sidebar-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 84%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--n-card-color) 92%, black);
  color: var(--upan-strong-text);
  cursor: pointer;
}

.todo-sidebar-summary {
  font-size: 12px;
  color: var(--upan-muted-text);
}

.todo-sidebar-body {
  min-height: 0;
  overflow: auto;
  padding: 14px 14px 16px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 84%, transparent);
  border-radius: 18px;
  background: color-mix(in srgb, var(--n-card-color) 88%, black);
}

.todo-sidebar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.todo-sidebar-head h3 {
  margin: 0;
  font-size: 15px;
  color: var(--upan-strong-text);
}

.todo-sidebar-head span {
  font-size: 12px;
  color: var(--upan-muted-text);
}

.todo-sidebar-list {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-sidebar-item {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 10px 10px 12px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--n-body-color) 18%, transparent);
}

.todo-sidebar-item-in_progress {
  background: color-mix(in srgb, var(--n-primary-color) 10%, transparent);
}

.todo-sidebar-item-completed {
  opacity: 0.72;
}

.todo-sidebar-marker {
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--upan-soft-text) 70%, transparent);
}

.todo-sidebar-item-in_progress .todo-sidebar-marker {
  background: var(--n-primary-color);
}

.todo-sidebar-item-completed .todo-sidebar-marker {
  background: var(--n-success-color);
}

.todo-sidebar-copy {
  min-width: 0;
}

.todo-sidebar-content {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
  line-height: 1.6;
}

.todo-sidebar-item-completed .todo-sidebar-content {
  text-decoration: line-through;
}

.todo-sidebar-status {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--upan-muted-text);
}

.workspace-placeholder p {
  margin: 0;
  font-size: 16px;
  line-height: 1.7;
  color: var(--upan-soft-text);
}

.workspace-loading,
.workspace-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  height: 100%;
}

.workspace-placeholder {
  flex-direction: column;
  text-align: center;
}

</style>
