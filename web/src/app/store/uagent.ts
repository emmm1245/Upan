// 这个文件用于在页面组件之外持有 UAgent 的会话状态与真实聊天流实例。
import { DefaultChatTransport, type UIMessage } from 'ai'
import { Chat } from '@ai-sdk/vue'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'

import { getApiBaseUrl } from '../config/runtime'
import { apiClient } from '../api/client'
import {
  createUAgentSession,
  deleteUAgentSession,
  fetchUAgentRuntime,
  fetchUAgentSession,
  fetchUAgentSessions,
  renameUAgentSession,
  stopUAgentSessionRun,
  type UAgentReasoningInput,
  type UAgentRuntimeRecord,
  type UAgentSessionDetailRecord,
  type UAgentSessionRecord,
} from '../api/uagent'
import { readAiReasoningPreference, writeAiReasoningPreference } from '../composables/use-ai-reasoning-preference'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

const ACTIVE_SESSION_STORAGE_KEY = 'upan.uagent.active-session-id'
const REASONING_STORAGE_KEY = 'upan.ai-reasoning.uagent'
const chatMap = new Map<string, Chat<UIMessage>>()

export const useUAgentStore = defineStore('uagent', () => {
  const runtime = ref<UAgentRuntimeRecord | null>(null)
  const runtimeError = ref('')
  const sessions = ref<UAgentSessionRecord[]>([])
  const currentDetail = ref<UAgentSessionDetailRecord | null>(null)
  const currentSessionId = ref('')
  const loadingSessions = ref(false)
  const loadingCurrent = ref(false)
  const composerReasoning = ref<UAgentReasoningInput>({})
  const chatTransport = markRaw(new DefaultChatTransport({
    api: `${String(apiClient.defaults.baseURL ?? getApiBaseUrl())}/uagent/chat`,
    prepareSendMessagesRequest: ({ id, messages }: { id: string; messages: UIMessage[] }) => ({
      body: {
        id,
        message: messages[messages.length - 1],
        reasoning: composerReasoning.value,
      },
    }),
  }))
  const currentChat = shallowRef<Chat<UIMessage> | null>(null)

  const currentSession = computed(() =>
    sessions.value.find((item) => item.id === currentSessionId.value) ?? currentDetail.value?.session ?? null,
  )

  async function initialize() {
    await loadRuntime()
    await refreshSessions()

    const preferredSessionId = currentSessionId.value || readCachedSessionId()
    const initialSessionId = preferredSessionId && sessions.value.some((item) => item.id === preferredSessionId)
      ? preferredSessionId
      : sessions.value[0]?.id ?? ''

    if (initialSessionId) {
      await loadSession(initialSessionId)
      return
    }

    await createSessionAndSelect()
  }

  async function loadRuntime() {
    runtimeError.value = ''

    try {
      runtime.value = await fetchUAgentRuntime()
      composerReasoning.value = readAiReasoningPreference(REASONING_STORAGE_KEY, runtime.value.reasoningControl)
    } catch (error) {
      runtime.value = null
      runtimeError.value = error instanceof Error ? error.message : 'UAgent 还没有绑定模板和模型。'
    }
  }

  async function refreshSessions(options: { silent?: boolean } = {}) {
    if (!options.silent) {
      loadingSessions.value = true
    }

    try {
      sessions.value = await fetchUAgentSessions()
    } finally {
      if (!options.silent) {
        loadingSessions.value = false
      }
    }
  }

  let loadNumber = 0
  async function loadSession(sessionId: string) {
    const number = ++loadNumber
    loadingCurrent.value = true

    try {
      const detail = await fetchUAgentSession(sessionId)
      if (number !== loadNumber) return
      currentDetail.value = detail
      currentSessionId.value = sessionId
      writeCachedSessionId(sessionId)
      currentChat.value = ensureChat(detail)
    } catch (error) {
      if (number !== loadNumber) return
      currentDetail.value = null
      currentSessionId.value = ''
      currentChat.value = null
      writeCachedSessionId('')
      throw error
    } finally {
      if (number === loadNumber) loadingCurrent.value = false
    }
  }

  async function createSessionAndSelect(projectId = '') {
    const empty = sessions.value.find(item => item.projectId === projectId && item.title === '新会话' &&
      !item.runCount && item.lastRunStatus !== 'running' && !readStorageValue('upan.uagent.draft.' + item.id))
    if (empty && (projectId || !(await apiClient.get<unknown[]>('/uagent/files/session/' + empty.id)).data.length)) {
      await selectSession(empty.id)
      return empty
    }

    const created = await createUAgentSession({ projectId })
    await refreshSessions()
    await loadSession(created.id)

    return created
  }

  async function selectSession(sessionId: string) {
    if (sessionId === currentSessionId.value) {
      return
    }

    await loadSession(sessionId)
  }

  async function syncCurrentSessionMeta() {
    await refreshSessions()

    if (!currentSessionId.value || !currentDetail.value) {
      return
    }

    const sessionId = currentSessionId.value
    const latestDetail = await fetchUAgentSession(sessionId)
    if (currentSessionId.value !== sessionId) return
    const matched = sessions.value.find((item) => item.id === currentSessionId.value)

    currentDetail.value = {
      ...latestDetail,
      session: matched ?? latestDetail.session,
    }

    const existingChat = chatMap.get(currentSessionId.value)

    if (existingChat && !isChatStreaming(existingChat)) {
      existingChat.messages = latestDetail.messages
    }
  }

  async function renameSession(sessionId: string, title: string) {
    const item = await renameUAgentSession(sessionId, { title })
    sessions.value = sessions.value.map((session) => (session.id === sessionId ? item : session))

    if (currentDetail.value?.session.id === sessionId) {
      currentDetail.value = {
        ...currentDetail.value,
        session: item,
      }
    }

    return item
  }

  async function deleteSession(sessionId: string) {
    await deleteUAgentSession(sessionId)
    chatMap.delete(sessionId)
    sessions.value = sessions.value.filter((session) => session.id !== sessionId)

    if (currentSessionId.value !== sessionId) {
      return
    }

    const nextSessionId = sessions.value[0]?.id ?? ''

    if (nextSessionId) {
      await loadSession(nextSessionId)
      return
    }

    currentDetail.value = null
    currentSessionId.value = ''
    currentChat.value = null
    writeCachedSessionId('')
  }

  async function stopCurrentRun() {
    if (!currentSessionId.value) {
      return
    }

    await stopUAgentSessionRun(currentSessionId.value)
    markSessionRunStatus(currentSessionId.value, 'cancelled')
  }

  function markSessionRunStatus(sessionId: string, status: UAgentSessionRecord['lastRunStatus']) {
    if (!sessionId) {
      return
    }

    const now = new Date().toISOString()

    sessions.value = sessions.value.map((session) =>
      session.id === sessionId
        ? {
          ...session,
          lastRunStatus: status,
          lastMessageAt: now,
          updatedAt: now,
        }
        : session,
    )

    if (currentDetail.value?.session.id === sessionId) {
      currentDetail.value = {
        ...currentDetail.value,
        session: {
          ...currentDetail.value.session,
          lastRunStatus: status,
          lastMessageAt: now,
          updatedAt: now,
        },
      }
    }
  }

  function ensureChat(detail: UAgentSessionDetailRecord) {
    const existing = chatMap.get(detail.session.id)

    if (existing) {
      if (!isChatStreaming(existing)) {
        existing.messages = detail.messages
      }

      return existing
    }

    const chat = markRaw(new Chat<UIMessage>({
      id: detail.session.id,
      messages: detail.messages,
      transport: chatTransport,
      onFinish: () => {
        void syncCurrentSessionMeta()
      },
      onError: () => {
        void syncCurrentSessionMeta()
      },
    }))

    chatMap.set(detail.session.id, chat)
    return chat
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

  function setComposerReasoning(value: UAgentReasoningInput) {
    composerReasoning.value = writeAiReasoningPreference(
      REASONING_STORAGE_KEY,
      runtime.value?.reasoningControl ?? { mode: 'none' },
      value,
    )
  }

  function isChatStreaming(chat: Chat<UIMessage>) {
    return chat.status === 'submitted' || chat.status === 'streaming'
  }

  return {
    runtime,
    runtimeError,
    sessions,
    currentDetail,
    currentSessionId,
    currentSession,
    currentChat,
    composerReasoning,
    chatTransport,
    loadingSessions,
    loadingCurrent,
    initialize,
    loadRuntime,
    refreshSessions,
    loadSession,
    createSessionAndSelect,
    selectSession,
    syncCurrentSessionMeta,
    renameSession,
    deleteSession,
    stopCurrentRun,
    markSessionRunStatus,
    setComposerReasoning,
  }
})
