// 这个文件用于串联 UAgent 的会话、运行、事件与主 Agent 流式执行骨架。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { convertToModelMessages, type FilePart, type ImagePart, type ModelMessage, type TextPart, type ToolSet, type UIMessage } from 'ai'

import { getRuntimePaths, resolveFlatUploadFilePath } from '../../config/paths'
import { resolveAiFeatureConfig } from '../ai/provider'
import { getAiApiBindingByKey } from '../ai/repository'
import { resolveEnabledMcpTools } from '../mcp/service'
import { resolveAiReasoningControl, type AiReasoningControl } from '../ai/reasoning-controls'
import { createUAgentMainAgent } from './agent'
import {
  UAGENT_MAX_ATTACHMENT_FILES,
  UAGENT_MAX_ATTACHMENT_TOTAL_BYTES,
  UAGENT_MAX_SUBAGENTS_PER_RUN,
} from './constants'
import { readUAgentSettings } from './settings'
import {
  hasUAgentHistoryCleanupChanges,
  mergeUAgentHistoryCleanupReports,
  normalizeUAgentMessagesForModel,
  repairIncompleteToolHistory,
} from './messages'
import { getUAgentTools, listUAgentToolMetas, type UAgentToolContext } from './tools/registry'
import {
  createUAgentRun,
  createUAgentRunEvent,
  createUAgentSession,
  deleteUAgentSession,
  getNextUAgentRunEventSeq,
  getUAgentRunById,
  getUAgentSessionById,
  listUAgentRunEvents,
  listUAgentRunsBySessionId,
  listUAgentSessions,
  updateUAgentRun,
  updateUAgentSession,
  type UAgentRunEventRecord,
  type UAgentSessionRecord,
} from './repository'
import type { UAgentChatInput, UAgentSessionCreateInput, UAgentSessionRenameInput } from './validation'

const activeUAgentRuns = new Map<string, { runId: string; controller: AbortController }>()

const UAGENT_FEATURE_KEY = 'uagent.main'
const DEFAULT_SESSION_TITLE = '新会话'
const UAGENT_UPLOAD_PUBLIC_PREFIX = '/assets/uagent/uploads/'

export type UAgentRuntimeInfo = {
  featureKey: string
  templateId: string
  templateName: string
  model: string
  contextWindowTokens: number
  providerType: string
  reasoningControl: AiReasoningControl
  tools: Array<{
    name: string
    displayName: string
    description: string
  }>
}

export type UAgentSessionDetail = {
  session: UAgentSessionRecord
  runs: ReturnType<typeof listUAgentRunsBySessionId>
  messages: UIMessage[]
  contextUsage: {
    inputTokens: number | null
  }
}

export function getUAgentRuntimeInfo(): UAgentRuntimeInfo {
  const { binding, template } = resolveAiFeatureConfig(UAGENT_FEATURE_KEY)
  const tavilyBinding = getAiApiBindingByKey('tavily')
  const modelCapability = template.models.find((model) => model.id === binding.model) ?? null
  const settings = readUAgentSettings()

  return {
    featureKey: UAGENT_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    contextWindowTokens: modelCapability?.contextWindowTokens ?? 128_000,
    providerType: template.providerType,
    reasoningControl: resolveAiReasoningControl(template.providerType, binding.model),
    tools: listUAgentToolMetas({
      getTodos: () => [],
      setTodos: () => undefined,
      tavilyApiKey: tavilyBinding?.apiKey ?? '',
      memoryEnabled: settings.memoryEnabled,
    }),
  }
}

export function listUAgentSessionSummaries() {
  return listUAgentSessions()
}

export function getUAgentSessionDetail(sessionId: string): UAgentSessionDetail | null {
  const session = getUAgentSessionById(sessionId)

  if (!session) {
    return null
  }

  return {
    session,
    runs: listUAgentRunsBySessionId(sessionId),
    messages: listUAgentSessionMessages(sessionId),
    contextUsage: readLatestContextUsage(sessionId),
  }
}

export function createUAgentSessionRecord(input: UAgentSessionCreateInput) {
  const runtime = getUAgentRuntimeInfo()
  const now = new Date().toISOString()

  return createUAgentSession({
    id: randomUUID(),
    title: input.title || DEFAULT_SESSION_TITLE,
    featureKey: runtime.featureKey,
    templateId: runtime.templateId,
    model: runtime.model,
    createdAt: now,
  })
}

export function formatUAgentTaskSessionTitle(taskName: string, date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${taskName} ${month}-${day} ${hours}:${minutes}`
}

export function deleteUAgentSessionRecord(sessionId: string) {
  removeUAgentSessionUploadedFiles(sessionId)
  return deleteUAgentSession(sessionId)
}

export function renameUAgentSessionRecord(sessionId: string, input: UAgentSessionRenameInput) {
  const session = getUAgentSessionById(sessionId)

  if (!session) {
    return null
  }

  const updatedAt = new Date().toISOString()

  return updateUAgentSession(sessionId, {
    title: input.title,
    lastMessageAt: session.lastMessageAt,
    updatedAt,
  })
}

export async function prepareUAgentChat(input: UAgentChatInput) {
  const session = getUAgentSessionById(input.id)

  if (!session) {
    throw new Error('UAgent 会话不存在。')
  }

  const runId = randomUUID()
  cancelActiveUAgentRun(input.id)
  const controller = new AbortController()
  const runtime = getUAgentRuntimeInfo()
  const settings = readUAgentSettings()
  const now = new Date().toISOString()
  const userPrompt = readUserPrompt(input.message)
  const nextTitle = session.title && session.title !== DEFAULT_SESSION_TITLE
    ? undefined
    : buildSessionTitleFromPrompt(userPrompt)
  const originalMessages = [...listUAgentSessionMessages(session.id), input.message]
  const incompleteToolHistory = repairIncompleteToolHistory(originalMessages)
  const normalizedHistory = normalizeUAgentMessagesForModel(originalMessages)
  const cleanupReport = mergeUAgentHistoryCleanupReports(incompleteToolHistory.report, normalizedHistory.report)
  const modelMessages = await convertUAgentMessagesToModelMessages(normalizedHistory.messages)
  const stepEstimatedInputTokens = new Map<number, number>()
  const { template } = resolveAiFeatureConfig(UAGENT_FEATURE_KEY)
  const modelCapability = template.models.find((model) => model.id === runtime.model) ?? null
  const tavilyBinding = getAiApiBindingByKey('tavily')
  let subagentCount = 0
  const baseToolContext: UAgentToolContext = {
    getTodos: () => getUAgentSessionById(session.id)?.todos ?? [],
    setTodos: (todos) => {
      updateUAgentSession(session.id, {
        todos,
        lastMessageAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    },
    tavilyApiKey: tavilyBinding?.apiKey ?? '',
    memoryEnabled: settings.memoryEnabled,
    appendRunEvent: (type, payload) => {
      appendRunEvent(runId, session.id, type, payload)
    },
    tryStartSubagent: () => {
      if (subagentCount >= UAGENT_MAX_SUBAGENTS_PER_RUN) {
        return false
      }

      subagentCount += 1
      return true
    },
  }
  const localTools = getUAgentTools(baseToolContext)
  const localToolMetas = listUAgentToolMetas(baseToolContext)
  activeUAgentRuns.set(input.id, { runId, controller })
  let mcpTools: Awaited<ReturnType<typeof resolveEnabledMcpTools>>
  try {
    mcpTools = await resolveEnabledMcpTools(controller.signal)
    controller.signal.throwIfAborted()
  } catch (error) {
    clearActiveUAgentRun(input.id, runId)
    throw error
  }
  const tools = mergeToolSets(localTools, mcpTools.tools)

  createUAgentRun({
    id: runId,
    sessionId: session.id,
    status: 'running',
    userPrompt,
    featureKey: runtime.featureKey,
    templateId: runtime.templateId,
    model: runtime.model,
    startedAt: now,
    createdAt: now,
    updatedAt: now,
  })

  appendRunEvent(runId, session.id, 'run-created', {
    featureKey: runtime.featureKey,
    templateId: runtime.templateId,
    model: runtime.model,
  })
  for (const diagnostic of mcpTools.diagnostics) {
    appendRunEvent(runId, session.id, diagnostic.status === 'attached' ? 'mcp-attached' : 'mcp-failed', {
      serverId: diagnostic.serverId,
      serverName: diagnostic.serverName,
      toolCount: diagnostic.toolCount,
      message: diagnostic.message,
    })
  }
  if (hasUAgentHistoryCleanupChanges(cleanupReport)) {
    appendRunEvent(runId, session.id, 'history-normalized', cleanupReport)
  }
  appendRunEvent(runId, session.id, 'user-message', {
    message: input.message,
  })

  updateUAgentSession(session.id, {
    ...(typeof nextTitle === 'string' ? { title: nextTitle } : {}),
    templateId: runtime.templateId,
    model: runtime.model,
    lastRunId: runId,
    lastRunStatus: 'running',
    lastMessageAt: now,
    updatedAt: now,
  })

  try {
    const agent = createUAgentMainAgent({
      template,
      model: runtime.model,
      tools,
      tavilyApiKey: tavilyBinding?.apiKey ?? '',
      memoryEnabled: settings.memoryEnabled,
      runtimeToolSnapshot: {
        localTools: localToolMetas,
        mcp: {
          servers: mcpTools.serverMetas,
          tools: mcpTools.toolMetas,
          prompts: mcpTools.promptMetas,
          resources: mcpTools.resourceMetas,
          unavailableServers: mcpTools.diagnostics.filter((diagnostic) => diagnostic.status === 'failed'),
        },
      },
      ...(modelCapability?.contextWindowTokens === undefined ? {} : { contextWindowTokens: modelCapability.contextWindowTokens }),
      ...(modelCapability?.maxOutputTokens === undefined ? {} : { maxOutputTokens: modelCapability.maxOutputTokens }),
      reasoningPreference: {
        ...(input.reasoning.enabled === null ? {} : { enabled: input.reasoning.enabled }),
        ...(input.reasoning.effort === null ? {} : { effort: input.reasoning.effort }),
      },
      onStepStart: async ({ stepNumber, messageCount, estimatedInputTokens }) => {
        stepEstimatedInputTokens.set(stepNumber, estimatedInputTokens)
        appendRunEvent(runId, session.id, 'step-start', {
          stepNumber,
          messageCount,
          estimatedInputTokens,
        }, stepNumber)
      },
    })

    const result = await agent.stream({
      messages: modelMessages,
      abortSignal: controller.signal,
      onStepFinish: async ({ stepNumber, finishReason, usage, toolCalls, toolResults }) => {
        updateUAgentRun(runId, {
          stepCount: stepNumber + 1,
          updatedAt: new Date().toISOString(),
        })

        for (const toolCall of toolCalls ?? []) {
          appendRunEvent(runId, session.id, 'tool-use', {
            toolName: toolCall.toolName,
            toolCallId: toolCall.toolCallId,
            input: toolCall.input,
          }, stepNumber)
        }

        for (const toolResult of toolResults ?? []) {
          appendRunEvent(runId, session.id, 'tool-result', {
            toolName: toolResult.toolName,
            toolCallId: toolResult.toolCallId,
            output: toolResult.output,
          }, stepNumber)
        }

        appendRunEvent(runId, session.id, 'step-finish', {
          finishReason: String(finishReason ?? 'other'),
          usage: readUsage(usage, stepEstimatedInputTokens.get(stepNumber)),
          toolCallCount: toolCalls?.length ?? 0,
          toolResultCount: toolResults?.length ?? 0,
        }, stepNumber)
      },
    })

    return {
      runId,
      originalMessages,
      result,
      onFinish: ({ responseMessage }: { responseMessage: UIMessage }) => {
        if (getUAgentRunById(runId)?.status === 'cancelled') {
          clearActiveUAgentRun(session.id, runId)
          void mcpTools.close()
          return
        }

        const finishedAt = new Date().toISOString()
        const persistedMessage = sanitizeAssistantMessageForHistory(responseMessage)

        appendRunEvent(runId, session.id, 'assistant-output', {
          message: persistedMessage,
        })
        appendRunEvent(runId, session.id, 'run-completed', {
          status: 'completed',
        })

        updateUAgentRun(runId, {
          status: 'completed',
          finishedAt,
          updatedAt: finishedAt,
        })

        updateSessionForCurrentRun(session.id, runId, {
          templateId: runtime.templateId,
          model: runtime.model,
          lastRunStatus: 'completed',
          lastMessageAt: finishedAt,
          updatedAt: finishedAt,
        })

        clearActiveUAgentRun(session.id, runId)
        void mcpTools.close()
      },
      onError: (error: unknown) => {
        if (controller.signal.aborted) {
          markUAgentRunCancelled(session.id, runId)
          clearActiveUAgentRun(session.id, runId)
          void mcpTools.close()
          return 'UAgent 运行已停止。'
        }

        const finishedAt = new Date().toISOString()
        const errorMessage = error instanceof Error ? error.message : 'UAgent 响应失败。'

        appendRunEvent(runId, session.id, 'run-failed', {
          errorMessage,
        })

        updateUAgentRun(runId, {
          status: 'failed',
          errorMessage,
          finishedAt,
          updatedAt: finishedAt,
        })

        updateSessionForCurrentRun(session.id, runId, {
          templateId: runtime.templateId,
          model: runtime.model,
          lastRunStatus: 'failed',
          lastMessageAt: finishedAt,
          updatedAt: finishedAt,
        })

        clearActiveUAgentRun(session.id, runId)
        void mcpTools.close()

        return errorMessage
      },
    }
  } catch (error) {
    if (controller.signal.aborted) {
      markUAgentRunCancelled(session.id, runId)
      clearActiveUAgentRun(session.id, runId)
      await mcpTools.close()
      throw error
    }

    const finishedAt = new Date().toISOString()
    const errorMessage = error instanceof Error ? error.message : 'UAgent 响应失败。'

    appendRunEvent(runId, session.id, 'run-failed', {
      errorMessage,
    })

    updateUAgentRun(runId, {
      status: 'failed',
      errorMessage,
      finishedAt,
      updatedAt: finishedAt,
    })

    updateSessionForCurrentRun(session.id, runId, {
      templateId: runtime.templateId,
      model: runtime.model,
      lastRunStatus: 'failed',
      lastMessageAt: finishedAt,
      updatedAt: finishedAt,
    })

    clearActiveUAgentRun(session.id, runId)
    await mcpTools.close()
    throw error
  }
}

export function cancelActiveUAgentRun(sessionId: string) {
  const activeRun = activeUAgentRuns.get(sessionId)

  if (!activeRun) {
    return false
  }

  activeRun.controller.abort(new Error('UAgent 运行已停止。'))
  markUAgentRunCancelled(sessionId, activeRun.runId)
  clearActiveUAgentRun(sessionId, activeRun.runId)
  return true
}

export function cancelAllActiveUAgentRuns() {
  for (const sessionId of [...activeUAgentRuns.keys()]) {
    cancelActiveUAgentRun(sessionId)
  }
}

function markUAgentRunCancelled(sessionId: string, runId: string) {
  const run = getUAgentRunById(runId)

  if (!run || run.status === 'cancelled' || run.status === 'completed' || run.status === 'failed') {
    return
  }

  const finishedAt = new Date().toISOString()
  appendRunEvent(runId, sessionId, 'run-cancelled', { status: 'cancelled' })
  updateUAgentRun(runId, {
    status: 'cancelled',
    finishedAt,
    updatedAt: finishedAt,
  })
  updateSessionForCurrentRun(sessionId, runId, {
    lastRunStatus: 'cancelled',
    lastMessageAt: finishedAt,
    updatedAt: finishedAt,
  })
}

function updateSessionForCurrentRun(
  sessionId: string,
  runId: string,
  input: Omit<Parameters<typeof updateUAgentSession>[1], 'lastRunId'>,
) {
  if (getUAgentSessionById(sessionId)?.lastRunId !== runId) {
    return null
  }

  return updateUAgentSession(sessionId, {
    ...input,
    lastRunId: runId,
  })
}

function clearActiveUAgentRun(sessionId: string, runId: string) {
  if (activeUAgentRuns.get(sessionId)?.runId === runId) {
    activeUAgentRuns.delete(sessionId)
  }
}

function mergeToolSets(...toolSets: ToolSet[]) {
  return Object.assign({}, ...toolSets) as ToolSet
}

function listUAgentSessionMessages(sessionId: string) {
  const runs = listUAgentRunsBySessionId(sessionId).slice().reverse()
  const messages: UIMessage[] = []

  for (const run of runs) {
    const events = listUAgentRunEvents(run.id)

    for (const event of events) {
      if (event.type !== 'user-message' && event.type !== 'assistant-output') {
        continue
      }

      const message = readEventMessage(event)

      if (message) {
        messages.push(message)
      }
    }
  }

  return messages
}

function readLatestContextUsage(sessionId: string) {
  const runs = listUAgentRunsBySessionId(sessionId)

  for (const run of runs) {
    const events = listUAgentRunEvents(run.id)

    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]

      if (!event || event.type !== 'step-finish') {
        continue
      }

      const usage = event.payload.usage

      if (typeof usage !== 'object' || usage === null) {
        continue
      }

      const inputTokens = (usage as { inputTokens?: unknown }).inputTokens

      if (typeof inputTokens === 'number' && Number.isFinite(inputTokens) && inputTokens >= 0) {
        return {
          inputTokens,
        }
      }
    }
  }

  return {
    inputTokens: null,
  }
}

function appendRunEvent(
  runId: string,
  sessionId: string,
  type: UAgentRunEventRecord['type'],
  payload: Record<string, unknown>,
  stepNumber?: number | null,
) {
  return createUAgentRunEvent({
    id: randomUUID(),
    runId,
    sessionId,
    type,
    seq: getNextUAgentRunEventSeq(runId),
    ...(stepNumber === undefined ? {} : { stepNumber }),
    payload,
    createdAt: new Date().toISOString(),
  })
}

function readEventMessage(event: UAgentRunEventRecord) {
  const message = event.payload.message

  if (typeof message !== 'object' || message === null) {
    return null
  }

  const record = message as Record<string, unknown>

  if (typeof record.id !== 'string' || typeof record.role !== 'string' || !Array.isArray(record.parts)) {
    return null
  }

  return {
    id: record.id,
    role: record.role as UIMessage['role'],
    parts: record.parts as UIMessage['parts'],
  } satisfies UIMessage
}

function sanitizeAssistantMessageForHistory(message: UIMessage) {
  return message
}

function readUserPrompt(message: UIMessage) {
  return message.parts
    .filter((part): part is Extract<UIMessage['parts'][number], { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join('\n')
}

function buildSessionTitleFromPrompt(prompt: string) {
  const text = prompt.trim()

  if (!text) {
    return undefined
  }

  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

function removeUAgentSessionUploadedFiles(sessionId: string) {
  const runtimePaths = getRuntimePaths()
  const uploadedFiles = new Set<string>()

  for (const message of listUAgentSessionMessages(sessionId)) {
    for (const part of message.parts) {
      if (part.type !== 'file' || typeof part.url !== 'string' || !part.url.startsWith(UAGENT_UPLOAD_PUBLIC_PREFIX)) {
        continue
      }

      const storedName = normalizeUAgentUploadedAssetPath(part.url)
      const absolutePath = resolveFlatUploadFilePath(runtimePaths.uagentUploadsDir, storedName)

      if (absolutePath) {
        uploadedFiles.add(absolutePath)
      }
    }
  }

  for (const filePath of uploadedFiles) {
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true })
    }
  }
}

async function convertUAgentMessagesToModelMessages(messages: UIMessage[]) {
  const modelMessages: ModelMessage[] = []
  const allowedAttachmentUrls = selectAttachmentUrlsForModel(messages)

  for (const message of messages) {
    if (requiresLocalAttachmentResolution(message)) {
      modelMessages.push(await convertUAgentUserMessageToModelMessage(message, allowedAttachmentUrls))
      continue
    }

    const converted = await convertToModelMessages([message], {
      ignoreIncompleteToolCalls: true,
    })

    modelMessages.push(...converted)
  }

  return modelMessages
}

function requiresLocalAttachmentResolution(message: UIMessage) {
  return message.role === 'user' && message.parts.some((part) => part.type === 'file')
}

async function convertUAgentUserMessageToModelMessage(message: UIMessage, allowedAttachmentUrls: Set<string>): Promise<ModelMessage> {
  const content: Array<TextPart | FilePart | ImagePart> = []

  for (const part of message.parts) {
    if (part.type === 'text') {
      content.push({
        type: 'text',
        text: part.text,
      })
      continue
    }

    if (part.type === 'file') {
      if (!allowedAttachmentUrls.has(part.url)) {
        content.push({
          type: 'text',
          text: `[附件 ${part.filename || '未命名文件'} 超出本轮历史附件数量或总大小限制，未载入模型。]`,
        })
        continue
      }
      content.push(...await readUserAttachmentParts(part))
    }
  }

  return {
    role: 'user',
    content,
  } satisfies ModelMessage
}

async function readUserAttachmentParts(part: Extract<UIMessage['parts'][number], { type: 'file' }>) {
  const relativePath = normalizeUAgentUploadedAssetPath(part.url)

  if (!relativePath) {
    throw new Error('当前仅支持使用 UAgent 本地上传的附件继续对话。')
  }

  const absolutePath = resolveFlatUploadFilePath(getRuntimePaths().uagentUploadsDir, relativePath)

  if (!absolutePath || !fs.existsSync(absolutePath)) {
    throw new Error('附件不存在，无法继续对话。')
  }

  const buffer = await fs.promises.readFile(absolutePath)
  const filename = part.filename || path.basename(relativePath)

  if (part.mediaType.startsWith('image/')) {
    return [{
      type: 'image',
      image: buffer,
      mediaType: part.mediaType,
    } satisfies ImagePart]
  }

  if (part.mediaType === 'application/pdf') {
    return [{
      type: 'file',
      data: buffer,
      mediaType: part.mediaType,
      filename,
    } satisfies FilePart]
  }

  if (part.mediaType.startsWith('text/') || part.mediaType === 'application/json') {
    return [{
      type: 'text',
      text: buildTextAttachmentPrompt(filename, buffer),
    } satisfies TextPart]
  }

  throw new Error('UAgent 当前支持图片、PDF、txt、md、csv、json 附件；暂不支持 Office 文档。')
}

function selectAttachmentUrlsForModel(messages: UIMessage[]) {
  const allowedUrls = new Set<string>()
  let totalBytes = 0

  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex -= 1) {
    const message = messages[messageIndex]!
    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex]!
      if (part.type !== 'file' || allowedUrls.has(part.url) || allowedUrls.size >= UAGENT_MAX_ATTACHMENT_FILES) {
        continue
      }

      const relativePath = normalizeUAgentUploadedAssetPath(part.url)
      const absolutePath = relativePath
        ? resolveFlatUploadFilePath(getRuntimePaths().uagentUploadsDir, relativePath)
        : null
      if (!absolutePath || !fs.existsSync(absolutePath)) {
        continue
      }

      const fileBytes = fs.statSync(absolutePath).size
      if (totalBytes + fileBytes > UAGENT_MAX_ATTACHMENT_TOTAL_BYTES) {
        continue
      }

      allowedUrls.add(part.url)
      totalBytes += fileBytes
    }
  }

  return allowedUrls
}

function normalizeUAgentUploadedAssetPath(url: string) {
  if (url.startsWith(UAGENT_UPLOAD_PUBLIC_PREFIX)) {
    return url.slice(UAGENT_UPLOAD_PUBLIC_PREFIX.length)
  }

  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)

      if (
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
        && parsed.pathname.startsWith(UAGENT_UPLOAD_PUBLIC_PREFIX)
      ) {
        return parsed.pathname.slice(UAGENT_UPLOAD_PUBLIC_PREFIX.length)
      }
    } catch {
      // 忽略 URL 解析失败，后续按非本地上传路径处理。
    }
  }

  return ''
}

function buildTextAttachmentPrompt(filename: string, buffer: Buffer) {
  const content = buffer.toString('utf8').trim()

  if (!content) {
    throw new Error(`附件「${filename}」为空，无法继续对话。`)
  }

  return `[附件 ${filename}]\n${content}`
}

function readUsage(value: unknown, estimatedInputTokens?: number) {
  if (!value || typeof value !== 'object') {
    return {
      ...(typeof estimatedInputTokens === 'number' && estimatedInputTokens > 0
        ? { inputTokens: estimatedInputTokens }
        : {}),
    }
  }

  const usage = value as {
    inputTokens?: unknown
    outputTokens?: unknown
    totalTokens?: unknown
  }

  return {
    inputTokens: typeof usage.inputTokens === 'number' && usage.inputTokens > 0
      ? usage.inputTokens
      : (typeof estimatedInputTokens === 'number' && estimatedInputTokens > 0 ? estimatedInputTokens : undefined),
    outputTokens: typeof usage.outputTokens === 'number' ? usage.outputTokens : undefined,
    totalTokens: typeof usage.totalTokens === 'number' ? usage.totalTokens : undefined,
  }
}
