// 这个文件用于封装 UAgent 模块的前端接口请求。
import type { UIMessage } from 'ai'

import { getServerOrigin } from '../config/runtime'
import { getSseErrorMessage, readSseEvents, type ParsedSseEvent } from './sse'
import { apiClient } from './client'

export type UAgentRuntimeRecord = {
  featureKey: string
  templateId: string
  templateName: string
  model: string
  contextWindowTokens: number
  providerType: string
  reasoningControl: {
    mode: 'none' | 'toggle' | 'effort'
    defaultEnabled?: boolean
    defaultEffort?: 'minimal' | 'low' | 'medium' | 'high'
    efforts?: Array<'minimal' | 'low' | 'medium' | 'high'>
  }
  tools: Array<{
    name: string
    displayName: string
    description: string
  }>
}

export type UAgentSessionRecord = {
  id: string
  title: string
  status: 'active' | 'archived'
  featureKey: string
  todos: UAgentTodoRecord[]
  templateId: string
  model: string
  lastRunId: string
  lastRunStatus: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | ''
  lastMessageAt: string
  createdAt: string
  updatedAt: string
  runCount: number
}

export type UAgentTodoRecord = {
  content: string
  activeForm: string
  status: 'pending' | 'in_progress' | 'completed'
}

export type UAgentRunRecord = {
  id: string
  sessionId: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  userPrompt: string
  featureKey: string
  templateId: string
  model: string
  outputFile: string
  outputOffset: number
  stepCount: number
  errorMessage: string
  startedAt: string
  finishedAt: string
  createdAt: string
  updatedAt: string
}

export type UAgentSessionDetailRecord = {
  session: UAgentSessionRecord
  runs: UAgentRunRecord[]
  messages: UIMessage[]
  contextUsage: {
    inputTokens: number | null
  }
}

export type UAgentUploadedFileRecord = {
  fileName: string
  mediaType: string
  url: string
}

export type UAgentScheduleTaskRecord = {
  id: string
  name: string
  scheduleType: 'daily' | 'weekly'
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
  lastRunDay: string
  lastSessionId: string
  createdAt: string
  updatedAt: string
}

export type UAgentTaskRunResult = {
  taskId: string
  sessionId: string
  runId: string
}

export type UAgentSettingsRecord = {
  visualRepliesEnabled: boolean
  memoryEnabled: boolean
  memoryText: string
  memoryMaxChars: number
}

type UAgentFilePart = {
  type: 'file'
  url: string
  mediaType?: string
  filename?: string
}

export async function fetchUAgentRuntime() {
  const response = await apiClient.get<{ item: UAgentRuntimeRecord }>('/uagent/runtime')

  return response.data.item
}

export async function fetchUAgentSettings() {
  const response = await apiClient.get<{ item: UAgentSettingsRecord }>('/uagent/settings')

  return response.data.item
}

export async function updateUAgentSettings(input: { memoryEnabled?: boolean; visualRepliesEnabled?: boolean }) {
  const response = await apiClient.patch<{ item: UAgentSettingsRecord }>('/uagent/settings', input)

  return response.data.item
}

export async function updateUAgentMemory(input: { memoryText: string }) {
  const response = await apiClient.put<{ item: UAgentSettingsRecord }>('/uagent/memory', input)

  return response.data.item
}

export async function resetUAgentMemory() {
  const response = await apiClient.post<{ item: UAgentSettingsRecord }>('/uagent/memory/reset')

  return response.data.item
}

export type UAgentReasoningInput = {
  enabled?: boolean
  effort?: 'minimal' | 'low' | 'medium' | 'high'
}

export async function fetchUAgentSessions() {
  const response = await apiClient.get<{ items: UAgentSessionRecord[] }>('/uagent/sessions')

  return response.data.items
}

export async function createUAgentSession(input: { title?: string } = {}) {
  const response = await apiClient.post<{ item: UAgentSessionRecord }>('/uagent/sessions', input)

  return response.data.item
}

export async function fetchUAgentSession(sessionId: string) {
  const response = await apiClient.get<UAgentSessionDetailRecord>(`/uagent/sessions/${sessionId}`)

  return normalizeUAgentSessionDetail(response.data)
}

export async function renameUAgentSession(sessionId: string, input: { title: string }) {
  const response = await apiClient.patch<{ item: UAgentSessionRecord }>(`/uagent/sessions/${sessionId}`, input)

  return response.data.item
}

export async function deleteUAgentSession(sessionId: string) {
  await apiClient.delete(`/uagent/sessions/${sessionId}`)
}

export async function stopUAgentSessionRun(sessionId: string) {
  await apiClient.post(`/uagent/sessions/${sessionId}/stop`)
}

export async function uploadUAgentFile(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiClient.post<{ item: UAgentUploadedFileRecord }>('/uagent/uploads', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return {
    ...response.data.item,
    url: toServerAssetUrl(response.data.item.url),
  }
}

export async function fetchUAgentScheduleTasks() {
  const response = await apiClient.get<{ items: UAgentScheduleTaskRecord[] }>('/uagent/schedule-tasks')

  return response.data.items
}

export async function createUAgentScheduleTask(input: {
  name: string
  scheduleType: 'daily' | 'weekly'
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
}) {
  const response = await apiClient.post<{ item: UAgentScheduleTaskRecord }>('/uagent/schedule-tasks', input)

  return response.data.item
}

export async function updateUAgentScheduleTask(taskId: string, input: {
  name: string
  scheduleType: 'daily' | 'weekly'
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
}) {
  const response = await apiClient.patch<{ item: UAgentScheduleTaskRecord }>(`/uagent/schedule-tasks/${taskId}`, input)

  return response.data.item
}

export async function deleteUAgentScheduleTask(taskId: string) {
  await apiClient.delete(`/uagent/schedule-tasks/${taskId}`)
}

export async function runUAgentScheduleTaskNow(taskId: string) {
  const response = await apiClient.post<{ item: UAgentTaskRunResult }>(`/uagent/schedule-tasks/${taskId}/run`)

  return response.data.item
}

export async function subscribeUAgentTaskEvents(
  onEvent: (event: ParsedSseEvent) => void | Promise<void>,
  signal?: AbortSignal,
) {
  const response = await fetch(new URL('/api/uagent/task-events', getServerOrigin()).toString(), {
    method: 'GET',
    signal,
  })

  if (!response.ok) {
    throw new Error(await getSseErrorMessage(response, '连接定时任务事件流失败。'))
  }

  await readSseEvents(response, onEvent)
}

function normalizeUAgentSessionDetail(detail: UAgentSessionDetailRecord): UAgentSessionDetailRecord {
  return {
    session: detail.session,
    runs: detail.runs,
    contextUsage: detail.contextUsage,
    messages: detail.messages.map((message) => ({
      ...message,
      parts: Array.isArray(message.parts)
        ? message.parts.map((part): typeof part => {
          if (
            part
            && typeof part === 'object'
            && 'type' in part
            && part.type === 'file'
            && 'url' in part
            && typeof part.url === 'string'
          ) {
            return {
              ...(part as UAgentFilePart),
              url: toServerAssetUrl(part.url),
            } as typeof part
          }

          return part
        })
        : [],
    })),
  }
}

function toServerAssetUrl(url: string) {
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) {
    return url
  }

  return new URL(url.replace(/^\//, ''), getServerOrigin()).toString()
}
