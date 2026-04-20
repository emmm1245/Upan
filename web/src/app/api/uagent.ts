// 这个文件用于封装 UAgent 模块的前端接口请求。
import type { UIMessage } from 'ai'

import { getServerOrigin } from '../config/runtime'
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
