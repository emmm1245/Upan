<!-- 这个文件用于渲染 UAgent 沉浸式工作台，并通过 store 持有真实聊天流。 -->
<template>
  <section class="uagent-page">
    <header class="uagent-topbar">
      <div class="topbar-left">
        <n-button tertiary class="back-button" @click="handleBack">
          返回工作台
        </n-button>

        <div class="title-block">
          <h1 class="title">UAgent 工作台</h1>
        </div>
      </div>

      <div class="topbar-right">
        <AiContextMeter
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

        <n-button quaternary circle title="UAgent 设置" @click="handleOpenSettingsDrawer">
          <template #icon>
            <SettingsSharp />
          </template>
        </n-button>

        <n-tag size="small" round :bordered="false" type="warning">
          实验性
        </n-tag>
      </div>
    </header>

    <main class="uagent-body">
      <aside class="session-panel">
        <div class="session-head">
          <n-button text type="primary" :disabled="Boolean(store.runtimeError)" @click="handleCreateSession">
            <template #icon>
              <AddOutline />
            </template>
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

        <div v-else class="session-content">
          <nav class="session-list" aria-label="UAgent 会话列表">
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
              <AiSessionStatus :status="session.lastRunStatus" :meta="formatDateTime(session.lastMessageAt)" />
            </button>

            <div v-if="store.sessions.length === 0" class="session-empty">
              暂无会话
            </div>
          </nav>

          <div class="session-foot">
            <n-button quaternary block :disabled="Boolean(store.runtimeError)" @click="handleOpenTaskDrawer">
              <template #icon>
                <span aria-hidden="true" class="session-foot-icon" v-html="accessAlarmOutlinedIcon"></span>
              </template>
              定时任务
            </n-button>
          </div>
        </div>
      </aside>

      <section class="workspace-panel">
        <n-spin v-if="store.loadingCurrent" size="small" class="workspace-loading" />

        <template v-else-if="store.currentDetail && store.currentChat">
          <div class="workspace-layout">
            <div class="workspace-chat">
              <AiChat
                :key="store.currentDetail.session.id"
                :chat-instance="store.currentChat"
                :chat-id="store.currentDetail.session.id"
                :initial-messages="store.currentDetail.messages"
                :transport="store.chatTransport"
                :disabled="Boolean(store.runtimeError)"
                :disabled-reason="store.runtimeError"
                :upload-file="uploadUAgentFile"
                :stop-request="store.stopCurrentRun"
                :draft-storage-key="`upan.uagent.draft.${store.currentDetail.session.id}`"
                empty-text="请输入你的任务。"
                input-placeholder="把任务交给 UAgent~"
                assistant-empty-text="UAgent正在工作~"
                assistant-title=""
                user-title=""
                auto-collapse-intermediate-parts
                :is-presentation-part="isPresentationPart"
                accepted-file-types="image/*,.pdf,.txt,.md,.csv,.json"
                attachment-trigger-tooltip="添加图片或文件"
                :tool-display-names="toolDisplayNames"
                @request-start="handleChatRequestStart"
                @persisted="handleSessionPersisted"
              >
                <template #assistant-results="{ message, send, busy, streaming }">
                  <UAgentGenerativeUI :message="message" :busy="busy" :streaming="streaming" @reply="send" />
                </template>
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
            </div>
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

    <n-popover
      v-if="displayTodos.length > 0"
      trigger="manual"
      placement="left-start"
      :show="todoPanelVisible"
      :width="300"
      :show-arrow="false"
      :overlap="false"
      :content-style="{ padding: '0', borderRadius: '18px', overflow: 'hidden' }"
    >
      <template #trigger>
        <div
          class="todo-edge-zone"
          aria-label="任务清单触发区"
          @mouseenter="showTodoPanel"
          @mouseleave="scheduleHideTodoPanel"
        />
      </template>

      <section
        class="todo-hover-panel"
        aria-label="UAgent 任务清单"
        @mouseenter="showTodoPanel"
        @mouseleave="scheduleHideTodoPanel"
      >
        <div class="todo-sidebar-head">
          <div>
            <h3>进度</h3>
            <p>{{ todoSummary }}</p>
          </div>
          <span>{{ displayTodos.length }} 项</span>
        </div>

        <ol class="todo-sidebar-list">
          <li
            v-for="(item, index) in displayTodos"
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
      </section>
    </n-popover>

    <n-drawer v-model:show="showTaskDrawer" placement="right" :width="600">
      <n-drawer-content title="定时任务" closable>
        <div class="task-drawer">
          <div class="task-toolbar">
            <n-button type="primary" secondary @click="handleCreateTaskDraft">
              新建任务
            </n-button>
            <n-button :loading="loadingTasks" @click="handleRefreshTasks">
              刷新
            </n-button>
          </div>

          <div class="task-layout">
            <aside class="task-list">
              <button
                v-for="task in scheduleTasks"
                :key="task.id"
                type="button"
                class="task-item"
                :class="{ 'task-item-active': task.id === selectedTaskId }"
                @click="handleSelectTask(task.id)"
              >
                <span class="task-item-name">{{ task.name }}</span>
                <span class="task-item-meta">{{ formatTaskSummary(task) }}</span>
              </button>

              <div v-if="!loadingTasks && scheduleTasks.length === 0" class="task-empty">
                暂无任务
              </div>
            </aside>

            <section class="task-editor">
              <n-form label-placement="top">
                <n-form-item label="任务名称">
                  <n-input v-model:value="taskDraft.name" placeholder="例如：晨间复盘" />
                </n-form-item>

                <n-form-item label="类型">
                  <n-select
                    :value="taskDraft.scheduleType"
                    :options="taskTypeOptions"
                    :consistent-menu-width="false"
                    :fallback-option="false"
                    @update:value="handleUpdateTaskType"
                  />
                </n-form-item>

                <n-form-item v-if="taskDraft.scheduleType === 'daily'" label="每日时间">
                  <n-input v-model:value="taskDraft.timeHm" placeholder="09:00" />
                </n-form-item>

                <n-form-item v-else label="每周周几">
                  <n-select
                    :value="taskDraft.weekday"
                    :options="weekdayOptions"
                    :consistent-menu-width="false"
                    :fallback-option="false"
                    @update:value="handleUpdateTaskWeekday"
                  />
                </n-form-item>

                <n-form-item label="Prompt">
                  <n-input
                    v-model:value="taskDraft.prompt"
                    type="textarea"
                    :autosize="{ minRows: 6, maxRows: 10 }"
                    placeholder="输入要定时交给 UAgent 的内容"
                  />
                </n-form-item>

                <n-form-item label="启用" label-placement="left" :label-width="60">
                  <n-switch v-model:value="taskDraft.enabled" />
                </n-form-item>
              </n-form>

              <div v-if="selectedTaskMeta" class="task-editor-meta">
                <span>上次执行：{{ selectedTaskMeta.lastRunDay || '未执行' }}</span>
                <span>最近会话：{{ selectedTaskMeta.lastSessionId ? selectedTaskMeta.lastSessionId.slice(0, 8) : '--' }}</span>
              </div>

              <div class="task-editor-actions">
                <n-button
                  v-if="selectedTaskId"
                  :loading="runningTaskId === selectedTaskId"
                  @click="handleRunTaskNow"
                >
                  立即执行
                </n-button>
                <n-button
                  v-if="selectedTaskId"
                  type="error"
                  secondary
                  :loading="deletingTask"
                  @click="handleDeleteTask"
                >
                  删除
                </n-button>
                <n-button type="primary" :loading="savingTask" @click="handleSaveTask">
                  保存
                </n-button>
              </div>
            </section>
          </div>
        </div>
      </n-drawer-content>
    </n-drawer>

    <n-drawer v-model:show="showSettingsDrawer" placement="right" :width="820" @after-leave="handleSettingsDrawerAfterLeave">
      <n-drawer-content title="UAgent 设置" closable>
        <div class="settings-layout">
          <aside class="settings-sidebar">
            <button
              type="button"
              class="settings-nav-item"
              :class="{ 'settings-nav-item-active': activeSettingsSection === 'model' }"
              @click="activeSettingsSection = 'model'"
            >
              <span>模型</span>
              <small>{{ modelDraft.model || '未绑定' }}</small>
            </button>
            <button
              type="button"
              class="settings-nav-item"
              :class="{ 'settings-nav-item-active': activeSettingsSection === 'reply' }"
              @click="activeSettingsSection = 'reply'"
            >
              <span>回复</span>
              <small>{{ visualRepliesEnabled ? '可视化回答' : '标准回复' }}</small>
            </button>
            <button
              type="button"
              class="settings-nav-item"
              :class="{ 'settings-nav-item-active': activeSettingsSection === 'memory' }"
              @click="activeSettingsSection = 'memory'"
            >
              <span>记忆</span>
              <small>{{ memoryEnabledDraft ? '开启' : '关闭' }}</small>
            </button>
          </aside>

          <section v-if="activeSettingsSection === 'model'" class="settings-content settings-content-model">
            <header class="settings-section-head">
              <div>
                <h3>模型</h3>
                <p>这里会同步修改 AI 功能绑定里的 UAgent 主工作台。</p>
              </div>
              <span class="save-state" :class="modelBindingDirty ? 'save-state-dirty' : 'save-state-saved'">
                {{ modelBindingDirty ? '有未保存更改' : '已同步' }}
              </span>
            </header>

            <div v-if="loadingModelBinding" class="settings-loading">
              <n-spin size="small" />
            </div>

            <template v-else>
              <div class="setting-row model-setting-row">
                <div>
                  <h4 class="settings-item-title">供应商</h4>
                  <p class="settings-item-copy">{{ selectedModelTemplate?.providerType ?? '请选择模板' }}</p>
                </div>
                <n-select
                  :value="modelDraft.templateId || null"
                  :options="modelTemplateOptions"
                  placeholder="选择供应商模板"
                  :fallback-option="false"
                  @update:value="handleModelTemplateChange"
                />
              </div>

              <div class="setting-row model-setting-row">
                <div>
                  <h4 class="settings-item-title">模型</h4>
                  <p class="settings-item-copy">{{ selectedModelHint }}</p>
                </div>
                <n-select
                  :value="modelDraft.model || null"
                  :options="modelOptions"
                  placeholder="选择模型"
                  :disabled="!modelDraft.templateId"
                  :fallback-option="false"
                  @update:value="handleModelChange"
                />
              </div>

              <div class="model-binding-current">
                当前绑定：{{ currentModelBindingText }}
              </div>

              <n-alert v-if="modelErrorMessage" type="error" :show-icon="false">
                {{ modelErrorMessage }}
              </n-alert>

              <div class="settings-actions">
                <n-button
                  type="primary"
                  :disabled="!modelBindingDirty"
                  :loading="savingModelBinding"
                  @click="handleSaveModelBinding"
                >
                  保存模型
                </n-button>
              </div>
            </template>
          </section>

          <section v-else-if="activeSettingsSection === 'reply'" class="settings-content">
            <header class="settings-section-head">
              <div>
                <h3>回复</h3>
                <p>更改自动保存，从下一次提问开始生效。</p>
              </div>
            </header>
            <div class="setting-row compact-row">
              <div>
                <h4 class="settings-item-title">可视化回答</h4>
                <p class="settings-item-copy">在标准回复和包含更多视觉或互动内容的回复之间选择</p>
              </div>
              <n-switch
                aria-label="可视化回答"
                :value="visualRepliesEnabled"
                :disabled="loadingSettings || savingVisualReplies || !!visualRepliesError"
                :loading="savingVisualReplies"
                @update:value="handleVisualRepliesChange"
              />
            </div>
            <n-alert v-if="visualRepliesError" type="error" :show-icon="false">
              {{ visualRepliesError }}
            </n-alert>
          </section>

          <section v-else class="settings-content">
            <header class="settings-section-head">
              <div>
                <h3>长期记忆</h3>
                <p>AI 可按需读取或局部更新；关闭后不会清空已有内容。</p>
              </div>
              <span class="save-state" :class="`save-state-${memorySaveStatus}`">{{ memorySaveStatusLabel }}</span>
            </header>

            <div class="setting-row compact-row">
              <div>
                <h4 class="settings-item-title">启用长期记忆</h4>
                <p class="settings-item-copy">开启时才向 UAgent 注入记忆规则和记忆工具。</p>
              </div>
              <n-switch v-model:value="memoryEnabledDraft" />
            </div>

            <div class="memory-editor-head">
              <span>memory.md</span>
              <div class="memory-editor-tools">
                <n-button size="tiny" secondary :loading="resettingMemory" @click="handleResetMemory">
                  重置
                </n-button>
                <span :class="{ 'memory-count-overflow': memoryTextDraft.length > memoryMaxChars }">
                  {{ memoryTextDraft.length }} / {{ memoryMaxChars }}
                </span>
              </div>
            </div>

            <n-input
              v-model:value="memoryTextDraft"
              type="textarea"
              class="memory-editor"
              placeholder="这里保存 UAgent 的长期记忆 Markdown 原文。"
              :autosize="{ minRows: 18, maxRows: 28 }"
            />

            <n-alert v-if="settingsErrorMessage" type="error" :show-icon="false">
              {{ settingsErrorMessage }}
            </n-alert>
          </section>
        </div>
      </n-drawer-content>
    </n-drawer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NDrawer, NDrawerContent, NForm, NFormItem, NInput, NPopover, NSelect, NSpin, NSwitch, NTag, type SelectOption, useDialog, useMessage } from 'naive-ui'
import { AddOutline, SettingsSharp } from '@vicons/ionicons5'
import { useRouter } from 'vue-router'

import type { UAgentScheduleTaskRecord, UAgentSessionRecord } from '../../app/api/uagent'
import {
  fetchAiFeatures,
  saveAiFeatureBinding,
  type AiTemplate,
} from '../../app/api/ai'
import {
  createUAgentScheduleTask,
  deleteUAgentScheduleTask,
  fetchUAgentSettings,
  fetchUAgentScheduleTasks,
  resetUAgentMemory,
  runUAgentScheduleTaskNow,
  subscribeUAgentTaskEvents,
  updateUAgentMemory,
  updateUAgentSettings,
  updateUAgentScheduleTask,
  uploadUAgentFile,
} from '../../app/api/uagent'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import { useUiStore } from '../../app/store/ui'
import { useUAgentStore } from '../../app/store/uagent'
import AppContextMenu, { type AppContextMenuItem } from '../../components/AppContextMenu.vue'
import AppDayNightThemeSwitchLocal from '../../components/AppDayNightThemeSwitchLocal.vue'
import AppSingleFieldModal from '../../components/AppSingleFieldModal.vue'
import { AiChat, AiContextMeter, AiSessionStatus } from '../../components/ai'
import UAgentGenerativeUI from '../../modules/uagent/generative-ui/UAgentGenerativeUI.vue'
import { isPresentationPart } from '../../modules/uagent/generative-ui/registry'
import accessAlarmOutlinedIcon from '../../assets/AccessAlarmOutlined.svg?raw'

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
type TaskDraft = {
  name: string
  scheduleType: 'daily' | 'weekly'
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
}
type SettingsSection = 'model' | 'reply' | 'memory'
type ModelBindingDraft = {
  templateId: string
  model: string
  temperature: number
  timeoutMs: number
}
type ModelTemplateOption = Pick<AiTemplate, 'id' | 'providerType' | 'name' | 'models' | 'defaultModel'>

const UAGENT_FEATURE_KEY = 'uagent.main'

const router = useRouter()
const dialog = useDialog()
const message = useMessage()
const uiStore = useUiStore()
const store = useUAgentStore()
const sessionUsageMap = ref(new Map<string, number>())
const todoSnapshotMap = ref(new Map<string, TodoItem[]>())
const displayTodos = ref<TodoItem[]>([])
const todoPanelVisible = ref(false)
const showRenameModal = ref(false)
const renameSessionId = ref('')
const renameTitle = ref('')
const renamingSession = ref(false)
const deletingSession = ref(false)
const showTaskDrawer = ref(false)
const showSettingsDrawer = ref(false)
const activeSettingsSection = ref<SettingsSection>('model')
const loadingTasks = ref(false)
const savingTask = ref(false)
const deletingTask = ref(false)
const runningTaskId = ref('')
const scheduleTasks = ref<UAgentScheduleTaskRecord[]>([])
const selectedTaskId = ref('')
const taskDraft = ref<TaskDraft>(createEmptyTaskDraft())
const loadingSettings = ref(false)
const visualRepliesEnabled = ref(true)
const savingVisualReplies = ref(false)
const visualRepliesError = ref('')
const loadingModelBinding = ref(false)
const savingModelBinding = ref(false)
const modelTemplates = ref<ModelTemplateOption[]>([])
const modelBinding = ref<ModelBindingDraft | null>(null)
const modelDraft = ref<ModelBindingDraft>({
  templateId: '',
  model: '',
  temperature: 0.7,
  timeoutMs: 30000,
})
const modelErrorMessage = ref('')
const memoryEnabledDraft = ref(true)
const memoryTextDraft = ref('')
const memoryMaxChars = ref(10_000)
const memorySaveStatus = ref<'saved' | 'dirty' | 'saving' | 'error'>('saved')
const lastSavedMemorySnapshot = ref('')
const applyingMemoryDraft = ref(false)
const settingsErrorMessage = ref('')
const resettingMemory = ref(false)
const pendingMemoryAutosave = ref<ReturnType<typeof window.setTimeout> | null>(null)
const savingMemoryTask = ref<Promise<boolean> | null>(null)
let taskEventAbortController: AbortController | null = null
let taskEventReconnectTimer = 0
let todoPanelHideTimer = 0
const runningTaskSessionIds = ref(new Set<string>())
const sendingSessionIds = new Set<string>()
const resumingTaskSessionIds = new Set<string>()
const contextMenu = ref<ContextMenuState>({
  visible: false,
  x: 0,
  y: 0,
  sessionId: '',
})
const taskTypeOptions: SelectOption[] = [
  { label: '每日', value: 'daily' },
  { label: '每周', value: 'weekly' },
] 
const weekdayOptions: SelectOption[] = [
  { label: '周日', value: 0 },
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 },
  { label: '周六', value: 6 },
]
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
const selectedModelTemplate = computed(() =>
  modelTemplates.value.find((template) => template.id === modelDraft.value.templateId) ?? null,
)
const modelTemplateOptions = computed(() =>
  modelTemplates.value.map((template) => ({
    label: template.name,
    value: template.id,
  })),
)
const modelOptions = computed(() =>
  (selectedModelTemplate.value?.models ?? []).map((model) => ({
    label: model.id,
    value: model.id,
  })),
)
const modelBindingDirty = computed(() => {
  const binding = modelBinding.value

  if (!binding) {
    return Boolean(modelDraft.value.templateId || modelDraft.value.model)
  }

  return (
    binding.templateId !== modelDraft.value.templateId ||
    binding.model !== modelDraft.value.model ||
    binding.temperature !== modelDraft.value.temperature ||
    binding.timeoutMs !== modelDraft.value.timeoutMs
  )
})
const selectedModelHint = computed(() => {
  const template = selectedModelTemplate.value

  if (!template) {
    return '先选择供应商模板。'
  }

  return `${template.models.length} 个可用模型`
})
const currentModelBindingText = computed(() => {
  const binding = modelBinding.value

  if (!binding) {
    return '未绑定'
  }

  const templateName = modelTemplates.value.find((template) => template.id === binding.templateId)?.name ?? '未知模板'

  return `${templateName} / ${binding.model}`
})
const sessionMap = computed(() => new Map(store.sessions.map((session) => [session.id, session])))
const contextMenuItems = computed<AppContextMenuItem[]>(() => ([
  { key: 'rename', label: '重命名' },
  { key: 'delete', label: '删除' },
]))
const selectedTaskMeta = computed(() =>
  scheduleTasks.value.find((task) => task.id === selectedTaskId.value) ?? null,
)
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

      const todos = normalizeTodoItems('output' in part ? part.output : undefined)

      if (todos.length > 0) {
        return todos
      }
    }
  }

  return normalizeTodoItems(store.currentDetail?.session.todos ?? [])
})
const currentPersistedTodos = computed(() => {
  const sessionTodos = normalizeTodoItems(store.currentDetail?.session.todos ?? [])

  if (sessionTodos.length > 0) {
    return sessionTodos
  }

  const sessionId = store.currentSessionId

  if (!sessionId) {
    return []
  }

  return normalizeTodoItems(sessionMap.value.get(sessionId)?.todos ?? [])
})
const todoSummary = computed(() => {
  const pendingCount = displayTodos.value.filter((item) => item.status === 'pending').length
  const inProgressCount = displayTodos.value.filter((item) => item.status === 'in_progress').length
  const completedCount = displayTodos.value.filter((item) => item.status === 'completed').length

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
const memorySaveStatusLabel = computed(() => {
  if (memorySaveStatus.value === 'saving') {
    return '正在自动保存'
  }

  if (memorySaveStatus.value === 'dirty') {
    return '有未保存更改'
  }

  if (memorySaveStatus.value === 'error') {
    return '自动保存失败'
  }

  return '已自动保存'
})

watch(
  () => ({
    sessionId: store.currentSessionId,
    chatId: store.currentChat?.id ?? '',
    runStatus: store.currentSession?.lastRunStatus ?? '',
  }),
  ({ sessionId, runStatus }) => {
    if (!sessionId) {
      return
    }

    if (runStatus === 'running') {
      markTaskSessionRunning(sessionId)
    } else if (runStatus) {
      markTaskSessionFinished(sessionId)
    }

    void resumeCurrentTaskStream(sessionId)
  },
)

watch(
  () => ({
    sessionId: store.currentSessionId,
    todos: latestTodos.value,
    persistedTodos: currentPersistedTodos.value,
  }),
  (value, oldValue) => {
    const nextTodos = value.todos.length > 0 ? value.todos : value.persistedTodos

    if (value.sessionId !== oldValue?.sessionId) {
      if (value.sessionId && nextTodos.length > 0) {
        todoSnapshotMap.value.set(value.sessionId, nextTodos)
      }

      displayTodos.value = nextTodos.length > 0
        ? nextTodos
        : todoSnapshotMap.value.get(value.sessionId) ?? []
      todoPanelVisible.value = false
      return
    }

    if (value.sessionId && nextTodos.length > 0) {
      todoSnapshotMap.value.set(value.sessionId, nextTodos)
      displayTodos.value = nextTodos
    }
  },
  { immediate: true },
)

watch(
  () => ({
    memoryEnabled: memoryEnabledDraft.value,
    memoryText: memoryTextDraft.value,
  }),
  () => {
    if (applyingMemoryDraft.value || loadingSettings.value) {
      return
    }

    markMemoryDraftChanged()
  },
)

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
  void connectTaskEvents()
  window.addEventListener('click', handleWindowClick)
  window.addEventListener('keydown', handleWindowKeydown)
})

onBeforeUnmount(() => {
  clearPendingMemoryAutosave()
  taskEventAbortController?.abort()
  taskEventAbortController = null
  window.clearTimeout(taskEventReconnectTimer)
  window.clearTimeout(todoPanelHideTimer)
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

async function handleOpenTaskDrawer() {
  showTaskDrawer.value = true

  if (scheduleTasks.value.length === 0) {
    await handleRefreshTasks()
  }
}

async function handleOpenSettingsDrawer() {
  showSettingsDrawer.value = true
  await Promise.all([
    refreshUAgentModelBindingFromServer(),
    refreshUAgentSettingsFromServer({ preserveDirty: true }),
  ])
}

function handleSettingsDrawerAfterLeave() {
  void flushPendingMemorySave()
}

async function refreshUAgentModelBindingFromServer() {
  loadingModelBinding.value = true
  modelErrorMessage.value = ''

  try {
    const data = await fetchAiFeatures()
    const feature = data.items.find((item) => item.key === UAGENT_FEATURE_KEY) ?? null
    const binding = feature?.binding ?? null
    modelTemplates.value = data.templates

    if (!binding) {
      const fallbackTemplate = data.templates[0] ?? null
      const fallbackDraft = {
        templateId: fallbackTemplate?.id ?? '',
        model: fallbackTemplate?.defaultModel ?? '',
        temperature: 0.7,
        timeoutMs: 30000,
      }

      modelBinding.value = null
      modelDraft.value = fallbackDraft
      return
    }

    const nextBinding = {
      templateId: binding.templateId,
      model: binding.model,
      temperature: binding.temperature,
      timeoutMs: binding.timeoutMs,
    }

    modelBinding.value = nextBinding
    modelDraft.value = { ...nextBinding }
  } catch (error) {
    modelErrorMessage.value = getErrorMessage(error, '刷新 UAgent 模型绑定失败。')
  } finally {
    loadingModelBinding.value = false
  }
}

function handleModelTemplateChange(value: string | null) {
  const templateId = value ?? ''
  const template = modelTemplates.value.find((item) => item.id === templateId) ?? null
  const currentModel = modelDraft.value.model

  modelDraft.value = {
    ...modelDraft.value,
    templateId,
    model: template?.models.some((model) => model.id === currentModel)
      ? currentModel
      : (template?.defaultModel ?? ''),
  }
}

function handleModelChange(value: string | null) {
  modelDraft.value = {
    ...modelDraft.value,
    model: value ?? '',
  }
}

async function handleSaveModelBinding() {
  if (!modelDraft.value.templateId || !modelDraft.value.model) {
    modelErrorMessage.value = '请先选择供应商模板和模型。'
    message.error(modelErrorMessage.value)
    return
  }

  savingModelBinding.value = true
  modelErrorMessage.value = ''

  try {
    const item = await saveAiFeatureBinding(UAGENT_FEATURE_KEY, {
      templateId: modelDraft.value.templateId,
      model: modelDraft.value.model,
      temperature: modelDraft.value.temperature,
      timeoutMs: modelDraft.value.timeoutMs,
    })

    if (!item.binding) {
      throw new Error('保存后未读取到 UAgent 模型绑定。')
    }

    const nextBinding = {
      templateId: item.binding.templateId,
      model: item.binding.model,
      temperature: item.binding.temperature,
      timeoutMs: item.binding.timeoutMs,
    }

    modelBinding.value = nextBinding
    modelDraft.value = { ...nextBinding }
    await store.loadRuntime()
    await store.refreshSessions({ silent: true })
    message.success('UAgent 模型已切换。')
  } catch (error) {
    modelErrorMessage.value = getErrorMessage(error, '保存 UAgent 模型绑定失败。')
    message.error(modelErrorMessage.value)
  } finally {
    savingModelBinding.value = false
  }
}

async function handleVisualRepliesChange(enabled: boolean) {
  savingVisualReplies.value = true
  try {
    const item = await updateUAgentSettings({ visualRepliesEnabled: enabled })
    visualRepliesEnabled.value = item.visualRepliesEnabled
    void store.loadRuntime()
  } catch (error) {
    message.error(getErrorMessage(error, '保存可视化回答设置失败。'))
  } finally {
    savingVisualReplies.value = false
  }
}

async function refreshUAgentSettingsFromServer(options: { preserveDirty?: boolean } = {}) {
  loadingSettings.value = true
  settingsErrorMessage.value = ''

  try {
    const item = await fetchUAgentSettings()
    visualRepliesError.value = ''
    if (!savingVisualReplies.value) visualRepliesEnabled.value = item.visualRepliesEnabled

    if (options.preserveDirty && memorySaveStatus.value !== 'saved') {
      settingsErrorMessage.value = '长期记忆已在后台更新；当前有未保存编辑，保存或关闭后再刷新。'
      return
    }

    applyMemoryDraft(item)
  } catch (error) {
    settingsErrorMessage.value = getErrorMessage(error, '刷新 UAgent 设置失败。')
    visualRepliesError.value = settingsErrorMessage.value
  } finally {
    loadingSettings.value = false
  }
}

function applyMemoryDraft(input: { memoryEnabled: boolean; memoryText: string; memoryMaxChars: number }) {
  applyingMemoryDraft.value = true
  memoryEnabledDraft.value = input.memoryEnabled
  memoryTextDraft.value = input.memoryText
  memoryMaxChars.value = input.memoryMaxChars
  lastSavedMemorySnapshot.value = serializeMemoryDraft()
  memorySaveStatus.value = 'saved'
  settingsErrorMessage.value = ''

  requestAnimationFrame(() => {
    applyingMemoryDraft.value = false
  })
}

function serializeMemoryDraft() {
  return JSON.stringify({
    memoryEnabled: memoryEnabledDraft.value,
    memoryText: memoryTextDraft.value,
  })
}

function markMemoryDraftChanged() {
  if (serializeMemoryDraft() === lastSavedMemorySnapshot.value) {
    memorySaveStatus.value = 'saved'
    clearPendingMemoryAutosave()
    return
  }

  memorySaveStatus.value = 'dirty'
  scheduleMemoryAutosave()
}

function scheduleMemoryAutosave() {
  clearPendingMemoryAutosave()
  pendingMemoryAutosave.value = window.setTimeout(() => {
    pendingMemoryAutosave.value = null
    void saveMemoryDraftNow(false)
  }, 100)
}

function clearPendingMemoryAutosave() {
  if (!pendingMemoryAutosave.value) {
    return
  }

  window.clearTimeout(pendingMemoryAutosave.value)
  pendingMemoryAutosave.value = null
}

async function flushPendingMemorySave() {
  clearPendingMemoryAutosave()

  if (serializeMemoryDraft() === lastSavedMemorySnapshot.value) {
    memorySaveStatus.value = 'saved'
    return true
  }

  return saveMemoryDraftNow(false)
}

async function saveMemoryDraftNow(showErrors: boolean) {
  if (savingMemoryTask.value) {
    return savingMemoryTask.value
  }

  const snapshot = serializeMemoryDraft()

  if (snapshot === lastSavedMemorySnapshot.value) {
    memorySaveStatus.value = 'saved'
    return true
  }

  if (memoryTextDraft.value.length > memoryMaxChars.value) {
    memorySaveStatus.value = 'error'
    settingsErrorMessage.value = `长期记忆最多 ${memoryMaxChars.value} 字符。`
    if (showErrors) {
      message.error(settingsErrorMessage.value)
    }
    return false
  }

  memorySaveStatus.value = 'saving'
  settingsErrorMessage.value = ''

  savingMemoryTask.value = (async () => {
    let saved = false

    try {
      const settings = await updateUAgentSettings({ memoryEnabled: memoryEnabledDraft.value })
      const memory = await updateUAgentMemory({ memoryText: memoryTextDraft.value })

      applyingMemoryDraft.value = true
      memoryEnabledDraft.value = memory.memoryEnabled
      memoryTextDraft.value = memory.memoryText
      memoryMaxChars.value = memory.memoryMaxChars || settings.memoryMaxChars
      lastSavedMemorySnapshot.value = serializeMemoryDraft()
      memorySaveStatus.value = 'saved'
      requestAnimationFrame(() => {
        applyingMemoryDraft.value = false
      })
      saved = true
      void store.loadRuntime()
      return true
    } catch (error) {
      memorySaveStatus.value = 'error'
      settingsErrorMessage.value = getErrorMessage(error, '保存 UAgent 设置失败。')
      return false
    } finally {
      savingMemoryTask.value = null

      if (saved && serializeMemoryDraft() !== lastSavedMemorySnapshot.value) {
        memorySaveStatus.value = 'dirty'
        scheduleMemoryAutosave()
      }
    }
  })()

  return savingMemoryTask.value
}

async function handleResetMemory() {
  clearPendingMemoryAutosave()
  resettingMemory.value = true
  settingsErrorMessage.value = ''

  try {
    const item = await resetUAgentMemory()
    applyMemoryDraft(item)
  } catch (error) {
    settingsErrorMessage.value = getErrorMessage(error, '重置长期记忆失败。')
  } finally {
    resettingMemory.value = false
  }
}

async function handleRefreshTasks() {
  loadingTasks.value = true

  try {
    const items = await fetchUAgentScheduleTasks()
    scheduleTasks.value = items

    if (selectedTaskId.value) {
      const matched = items.find((item) => item.id === selectedTaskId.value) ?? null

      if (matched) {
        taskDraft.value = mapTaskToDraft(matched)
        return
      }
    }

    if (items[0]) {
      selectedTaskId.value = items[0].id
      taskDraft.value = mapTaskToDraft(items[0])
      return
    }

    selectedTaskId.value = ''
    taskDraft.value = createEmptyTaskDraft()
  } catch (error) {
    message.error(getErrorMessage(error, '读取定时任务失败。'))
  } finally {
    loadingTasks.value = false
  }
}

function handleCreateTaskDraft() {
  selectedTaskId.value = ''
  taskDraft.value = createEmptyTaskDraft()
}

function handleSelectTask(taskId: string) {
  const matched = scheduleTasks.value.find((task) => task.id === taskId)

  if (!matched) {
    return
  }

  selectedTaskId.value = taskId
  taskDraft.value = mapTaskToDraft(matched)
}

function handleUpdateTaskType(value: string | null) {
  if (value !== 'daily' && value !== 'weekly') {
    return
  }

  taskDraft.value = {
    ...taskDraft.value,
    scheduleType: value,
    timeHm: value === 'daily' ? (taskDraft.value.timeHm || '09:00') : '',
    weekday: value === 'weekly' ? (taskDraft.value.weekday ?? 1) : null,
  }
}

function handleUpdateTaskWeekday(value: number | null) {
  taskDraft.value = {
    ...taskDraft.value,
    weekday: typeof value === 'number' ? value : null,
  }
}

async function handleSaveTask() {
  savingTask.value = true

  try {
    const isEditing = Boolean(selectedTaskId.value)
    const payload = {
      name: taskDraft.value.name.trim(),
      scheduleType: taskDraft.value.scheduleType,
      timeHm: taskDraft.value.scheduleType === 'daily' ? taskDraft.value.timeHm.trim() : '',
      weekday: taskDraft.value.scheduleType === 'weekly' ? taskDraft.value.weekday : null,
      prompt: taskDraft.value.prompt.trim(),
      enabled: taskDraft.value.enabled,
    } satisfies TaskDraft
    const item = selectedTaskId.value
      ? await updateUAgentScheduleTask(selectedTaskId.value, payload)
      : await createUAgentScheduleTask(payload)

    scheduleTasks.value = upsertTask(scheduleTasks.value, item)
    selectedTaskId.value = item.id
    taskDraft.value = mapTaskToDraft(item)
    message.success(isEditing ? '定时任务已保存。' : '定时任务已创建。')
  } catch (error) {
    message.error(getErrorMessage(error, '保存定时任务失败。'))
  } finally {
    savingTask.value = false
  }
}

async function handleDeleteTask() {
  if (!selectedTaskId.value || deletingTask.value) {
    return
  }

  deletingTask.value = true

  try {
    await deleteUAgentScheduleTask(selectedTaskId.value)
    scheduleTasks.value = scheduleTasks.value.filter((item) => item.id !== selectedTaskId.value)
    const nextTask = scheduleTasks.value[0] ?? null
    selectedTaskId.value = nextTask?.id ?? ''
    taskDraft.value = nextTask ? mapTaskToDraft(nextTask) : createEmptyTaskDraft()
    message.success('定时任务已删除。')
  } catch (error) {
    message.error(getErrorMessage(error, '删除定时任务失败。'))
  } finally {
    deletingTask.value = false
  }
}

async function handleRunTaskNow() {
  if (!selectedTaskId.value || runningTaskId.value) {
    return
  }

  runningTaskId.value = selectedTaskId.value

  try {
    const result = await runUAgentScheduleTaskNow(selectedTaskId.value)
    markTaskSessionRunning(result.sessionId)
    await store.refreshSessions({ silent: true })
    await store.loadSession(result.sessionId)
    await resumeCurrentTaskStream(result.sessionId)
    showTaskDrawer.value = false
    message.success('任务已启动。')
  } catch (error) {
    message.error(getErrorMessage(error, '立即执行任务失败。'))
  } finally {
    runningTaskId.value = ''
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

function handleChatRequestStart(request: Promise<void>) {
  const sessionId = store.currentSessionId
  if (!sessionId) {
    return
  }

  // 纯文本发送时，聊天状态可能要到下一轮微任务才变为 submitted。
  sendingSessionIds.add(sessionId)
  const release = () => sendingSessionIds.delete(sessionId)
  void request.then(release, release)
  store.markSessionRunStatus(sessionId, 'running')
}

async function handleSessionPersisted() {
  try {
    await store.syncCurrentSessionMeta()
    if (showSettingsDrawer.value) {
      await refreshUAgentSettingsFromServer({ preserveDirty: true })
      window.setTimeout(() => {
        if (showSettingsDrawer.value) {
          void refreshUAgentSettingsFromServer({ preserveDirty: true })
        }
      }, 500)
    }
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
    todoPanelVisible.value = false
  }
}

function hideContextMenu() {
  contextMenu.value.visible = false
}

function showTodoPanel() {
  window.clearTimeout(todoPanelHideTimer)
  todoPanelVisible.value = true
}

function scheduleHideTodoPanel() {
  window.clearTimeout(todoPanelHideTimer)
  todoPanelHideTimer = window.setTimeout(() => {
    todoPanelVisible.value = false
  }, 180)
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

async function connectTaskEvents() {
  taskEventAbortController?.abort()
  const controller = new AbortController()
  taskEventAbortController = controller

  try {
    await subscribeUAgentTaskEvents(async (event) => {
      const isRunStarted = event.name === 'task-run-started' || event.name === 'uagent-run-started'
      const isRunFinished = event.name === 'task-run-finished' || event.name === 'uagent-run-finished'

      if (!isRunStarted && !isRunFinished) {
        return
      }

      const payload = typeof event.data === 'object' && event.data !== null
        ? event.data as Record<string, unknown>
        : {}
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : ''
      const runId = typeof payload.runId === 'string' ? payload.runId : ''

      if (!sessionId || !runId) {
        return
      }

      if (isRunStarted) {
        markTaskSessionRunning(sessionId)
        await store.refreshSessions({ silent: true })
        if (
          sessionId === store.currentSessionId
          && store.currentChat?.status !== 'submitted'
          && store.currentChat?.status !== 'streaming'
        ) {
          await store.loadSession(sessionId)
        }
        await resumeCurrentTaskStream(sessionId)
        return
      }

      await store.refreshSessions({ silent: true })
      markTaskSessionFinished(sessionId)

      if (sessionId && sessionId === store.currentSessionId) {
        await store.loadSession(sessionId)
      }
    }, controller.signal)

    if (!controller.signal.aborted) {
      taskEventReconnectTimer = window.setTimeout(() => {
        void connectTaskEvents()
      }, 2000)
    }
  } catch {
    if (controller.signal.aborted) {
      return
    }

    taskEventReconnectTimer = window.setTimeout(() => {
      void connectTaskEvents()
    }, 2000)
  }
}

async function handleBack() {
  if (window.history.length > 1) {
    await router.back()
    return
  }

  await router.push('/english?tab=overview')
}

function normalizeTodoItems(input: unknown): TodoItem[] {
  const source = Array.isArray(input)
    ? input
    : (typeof input === 'object' && input !== null
      ? readTodoToolOutputItems(input as Record<string, unknown>)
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

function readTodoToolOutputItems(output: Record<string, unknown>) {
  if (Array.isArray(output.newTodos) && output.newTodos.length > 0) {
    return output.newTodos
  }

  if (Array.isArray(output.oldTodos) && output.oldTodos.length > 0) {
    return output.oldTodos
  }

  return []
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

function createEmptyTaskDraft(): TaskDraft {
  return {
    name: '',
    scheduleType: 'daily',
    timeHm: '09:00',
    weekday: 1,
    prompt: '',
    enabled: true,
  }
}

function mapTaskToDraft(task: UAgentScheduleTaskRecord): TaskDraft {
  return {
    name: task.name,
    scheduleType: task.scheduleType,
    timeHm: task.scheduleType === 'daily' ? task.timeHm : '09:00',
    weekday: task.scheduleType === 'weekly' ? (task.weekday ?? 1) : 1,
    prompt: task.prompt,
    enabled: task.enabled,
  }
}

function upsertTask(list: UAgentScheduleTaskRecord[], task: UAgentScheduleTaskRecord) {
  const next = list.filter((item) => item.id !== task.id)
  next.unshift(task)
  return next
}

function formatTaskSummary(task: UAgentScheduleTaskRecord) {
  const scheduleText = task.scheduleType === 'daily'
    ? `每日 ${task.timeHm}`
    : `每周 ${weekdayOptions.find((item) => item.value === task.weekday)?.label ?? '未设置'}`
  const statusText = task.enabled ? '启用' : '停用'

  return `${scheduleText} · ${statusText}`
}

function markTaskSessionRunning(sessionId: string) {
  if (!sessionId || runningTaskSessionIds.value.has(sessionId)) {
    return
  }

  const next = new Set(runningTaskSessionIds.value)
  next.add(sessionId)
  runningTaskSessionIds.value = next
}

function markTaskSessionFinished(sessionId: string) {
  if (!sessionId || !runningTaskSessionIds.value.has(sessionId)) {
    return
  }

  const next = new Set(runningTaskSessionIds.value)
  next.delete(sessionId)
  runningTaskSessionIds.value = next
}

async function resumeCurrentTaskStream(sessionId: string) {
  if (!runningTaskSessionIds.value.has(sessionId)) {
    return
  }

  const currentRunStatus = store.currentSession?.lastRunStatus ?? ''

  if (currentRunStatus && currentRunStatus !== 'running') {
    markTaskSessionFinished(sessionId)
    return
  }

  if (sendingSessionIds.has(sessionId) || resumingTaskSessionIds.has(sessionId)) {
    return
  }

  const currentChat = store.currentChat

  if (!currentChat || store.currentSessionId !== sessionId) {
    return
  }

  if (currentChat.status === 'submitted' || currentChat.status === 'streaming') {
    return
  }

  resumingTaskSessionIds.add(sessionId)

  try {
    await currentChat.resumeStream()
  } catch {
    // 恢复失败时等待 task-events 下一轮重连或任务完成事件刷新会话。
  } finally {
    resumingTaskSessionIds.delete(sessionId)
  }
}

</script>

<style scoped>
.uagent-page {
  min-height: var(--upan-app-viewport-height);
  height: var(--upan-app-viewport-height);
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
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 14px;
  padding-top: 8px;
  overflow: hidden;
}

.session-content {
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 12px;
  overflow: hidden;
}

.session-head {
  display: flex;
  align-items: center;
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
  gap: 4px;
  min-height: 0;
  overflow: auto;
  padding-right: 6px;
}

.session-foot {
  padding-right: 8px;
}

.session-foot-icon {
  display: inline-block;
  width: 15px;
  height: 15px;
  line-height: 0;
}

.session-foot-icon :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.session-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 8px 12px;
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
  font-size: 13px;
  font-weight: 700;
  color: var(--upan-strong-text);
  line-height: 1.45;
}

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

.todo-edge-zone {
  position: fixed;
  top: 122px;
  right: 0;
  bottom: 28px;
  z-index: 20;
  width: 10px;
  background: transparent;
}

.todo-hover-panel {
  max-height: min(720px, calc(var(--upan-app-viewport-height) - 164px));
  overflow: auto;
  padding: 20px 18px 22px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 78%, transparent);
  background: color-mix(in srgb, var(--n-card-color) 90%, black);
}

.todo-sidebar-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 16px;
}

.todo-sidebar-head h3 {
  margin: 0;
  font-size: 16px;
  color: var(--upan-strong-text);
}

.todo-sidebar-head p {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--upan-muted-text);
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

.task-drawer {
  display: grid;
  gap: 4px;
  min-height: 0;
}

.task-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.task-layout {
  min-height: 0;
  display: grid;
  grid-template-columns: 120px minmax(0, 1fr);
}

.task-list {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: auto;
  padding-right: 4px;
}

.task-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 84%, transparent);
  border-radius: 10px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.task-item-active {
  border-color: color-mix(in srgb, var(--n-primary-color) 70%, transparent);
  background: color-mix(in srgb, var(--n-primary-color) 8%, transparent);
}

.task-item-name {
  font-size: 12px;
  font-weight: 700;
  color: var(--upan-strong-text);
}

.task-item-meta,
.task-empty {
  font-size: 11px;
  color: var(--upan-muted-text);
}

.task-editor {
  min-height: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto auto;
  gap: 10px;
}

.task-editor-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--upan-muted-text);
}

.task-editor-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.settings-layout {
  min-height: 0;
  height: calc(var(--upan-app-viewport-height) - 112px);
  display: grid;
  grid-template-columns: 180px minmax(0, 1fr);
  gap: 18px;
}

.settings-sidebar {
  min-height: 0;
  padding-right: 8px;
  border-right: 1px solid color-mix(in srgb, var(--n-border-color) 82%, transparent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.settings-nav-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--upan-strong-text);
  text-align: left;
  cursor: pointer;
}

.settings-nav-item small {
  color: var(--upan-muted-text);
}

.settings-nav-item-active {
  border-color: color-mix(in srgb, var(--n-primary-color) 62%, transparent);
  background: color-mix(in srgb, var(--n-primary-color) 9%, transparent);
}

.settings-content {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto auto auto minmax(0, 1fr) auto;
  gap: 14px;
}

.settings-content-model {
  grid-template-rows: auto auto auto auto minmax(0, 1fr);
  align-content: start;
}

.settings-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.settings-section-head h3 {
  margin: 0;
  font-size: 18px;
  color: var(--upan-strong-text);
}

.settings-section-head p,
.settings-item-copy {
  margin: 6px 0 0;
  color: var(--upan-muted-text);
  font-size: 12px;
  line-height: 1.45;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 14px 0;
  border-top: 1px solid color-mix(in srgb, var(--n-border-color) 72%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--n-border-color) 72%, transparent);
}

.compact-row {
  min-height: 64px;
}

.model-setting-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 320px);
  align-items: center;
}

.settings-loading {
  min-height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.model-binding-current {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 72%, transparent);
  border-radius: 10px;
  color: var(--upan-muted-text);
  font-size: 13px;
}

.settings-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.settings-item-title {
  margin: 0;
  font-size: 14px;
  color: var(--upan-strong-text);
}

.save-state {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--n-border-color) 28%, transparent);
  color: var(--upan-muted-text);
  font-size: 12px;
  white-space: nowrap;
}

.save-state-saved {
  color: var(--n-success-color);
  background: color-mix(in srgb, var(--n-success-color) 12%, transparent);
}

.save-state-dirty {
  color: var(--n-warning-color);
  background: color-mix(in srgb, var(--n-warning-color) 12%, transparent);
}

.save-state-saving {
  color: var(--n-info-color);
  background: color-mix(in srgb, var(--n-info-color) 12%, transparent);
}

.save-state-error {
  color: var(--n-error-color);
  background: color-mix(in srgb, var(--n-error-color) 12%, transparent);
}

.memory-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--upan-muted-text);
  font-size: 12px;
}

.memory-editor-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}

.memory-count-overflow {
  color: var(--n-error-color);
}

.memory-editor {
  min-height: 0;
}

.memory-editor :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace;
  line-height: 1.55;
}

</style>
