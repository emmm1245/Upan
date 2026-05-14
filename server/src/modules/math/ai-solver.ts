// 这个文件用于封装数学解题助手的会话持久化、图片落盘与流式对话逻辑。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import type { FilePart, ImagePart, ModelMessage, TextPart, UIMessage } from 'ai'

import { getRuntimePaths } from '../../config/paths'
import { streamAiConversation } from '../ai/generate'
import { resolveAiFeatureConfig } from '../ai/provider'
import { resolveAiReasoningControl, type AiReasoningControl } from '../ai/reasoning-controls'
import {
  createMathSolverAttachment,
  createMathSolverMessage,
  createMathSolverSession,
  deleteMathSolverSession,
  getMathSolverSessionById,
  listMathSolverAttachmentsBySessionId,
  listMathSolverMessages,
  listMathSolverSessions,
  updateMathSolverSession,
  type MathSolverAttachmentRecord,
  type MathSolverSessionRecord,
} from './solver-repository'
import { MATH_SOLVER_SYSTEM_PROMPT } from './solver-prompt'
import type { MathSolverChatInput, MathSolverSessionCreateInput } from './solver-validation'

const MATH_SOLVER_FEATURE_KEY = 'math.problem-solver'
const MATH_SOLVER_PUBLIC_PREFIX = '/assets/math-solver/uploads/'
const DEFAULT_SESSION_TITLE = '新会话'

type SolverRuntimeConfig = {
  featureKey: string
  templateId: string
  model: string
}

export type MathSolverRuntimeInfo = {
  featureKey: string
  templateId: string
  templateName: string
  model: string
  contextWindowTokens: number
  providerType: string
  reasoningControl: AiReasoningControl
  tools: []
}

export type MathSolverSessionDetail = {
  session: MathSolverSessionRecord
  messages: UIMessage[]
}

export function listMathSolverSessionSummaries() {
  return listMathSolverSessions()
}

export function getMathSolverSessionDetail(sessionId: string): MathSolverSessionDetail | null {
  const session = getMathSolverSessionById(sessionId)

  if (!session) {
    return null
  }

  return {
    session,
    messages: listStoredUiMessages(sessionId),
  }
}

export function getMathSolverRuntimeInfo(): MathSolverRuntimeInfo {
  const { binding, template } = resolveAiFeatureConfig(MATH_SOLVER_FEATURE_KEY)
  const modelCapability = template.models.find((model) => model.id === binding.model) ?? null

  return {
    featureKey: MATH_SOLVER_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    contextWindowTokens: modelCapability?.contextWindowTokens ?? 128_000,
    providerType: template.providerType,
    reasoningControl: resolveAiReasoningControl(template.providerType, binding.model),
    tools: [],
  }
}

export function createMathSolverSessionRecord(input: MathSolverSessionCreateInput) {
  const runtime = getMathSolverRuntimeInfo()
  const now = new Date().toISOString()

  return createMathSolverSession({
    id: randomUUID(),
    title: input.title || DEFAULT_SESSION_TITLE,
    featureKey: runtime.featureKey,
    templateId: runtime.templateId,
    model: runtime.model,
    createdAt: now,
  })
}

export function deleteMathSolverSessionWithFiles(sessionId: string) {
  const runtimePaths = getRuntimePaths()
  const attachments = listMathSolverAttachmentsBySessionId(sessionId)

  for (const attachment of attachments) {
    const absolutePath = path.resolve(runtimePaths.mathSolverUploadsDir, attachment.filePath)

    if (fs.existsSync(absolutePath)) {
      fs.rmSync(absolutePath, { force: true })
    }
  }

  return deleteMathSolverSession(sessionId)
}

export async function prepareMathSolverChat(input: MathSolverChatInput) {
  const session = getMathSolverSessionById(input.id)

  if (!session) {
    throw new Error('解题会话不存在。')
  }

  const runtime = readSessionRuntime(session)
  const previousStoredMessages = listStoredUiMessages(session.id)
  const previousModelMessages = listModelReadyUiMessages(session.id)
  const nextTitle = session.title && session.title !== DEFAULT_SESSION_TITLE
    ? undefined
    : buildSessionTitleFromMessage(input.message.parts)
  const persistedUserMessage = persistIncomingUserMessage(session.id, input.message)
  const now = new Date().toISOString()

  updateMathSolverSession(session.id, {
    ...(typeof nextTitle === 'string' ? { title: nextTitle } : {}),
    templateId: runtime.templateId,
    model: runtime.model,
    lastMessageAt: now,
    updatedAt: now,
  })

  const originalMessages = [...previousStoredMessages, persistedUserMessage.storedMessage]
  const modelMessages = [...previousModelMessages, persistedUserMessage.modelMessage]
  const result = streamAiConversation(MATH_SOLVER_FEATURE_KEY, {
    system: MATH_SOLVER_SYSTEM_PROMPT,
    messages: modelMessages,
    reasoningPreference: {
      ...(input.reasoning.enabled === null ? {} : { enabled: input.reasoning.enabled }),
      ...(input.reasoning.effort === null ? {} : { effort: input.reasoning.effort }),
    },
  })

  return {
    originalMessages,
    result,
    onFinish: ({ responseMessage }: { responseMessage: UIMessage }) => {
      const finishedAt = new Date().toISOString()

      createMathSolverMessage({
        id: responseMessage.id,
        sessionId: session.id,
        role: responseMessage.role as 'assistant',
        parts: responseMessage.parts,
        status: 'done',
        createdAt: finishedAt,
        updatedAt: finishedAt,
      })

      updateMathSolverSession(session.id, {
        templateId: runtime.templateId,
        model: runtime.model,
        lastMessageAt: finishedAt,
        updatedAt: finishedAt,
      })
    },
  }
}

function readSessionRuntime(session: MathSolverSessionRecord): SolverRuntimeConfig {
  const current = getMathSolverRuntimeInfo()

  return {
    featureKey: current.featureKey,
    templateId: current.templateId,
    model: current.model,
  }
}

function listStoredUiMessages(sessionId: string): UIMessage[] {
  return listMathSolverMessages(sessionId).map((message) => ({
    id: message.id,
    role: message.role,
    parts: message.parts as UIMessage['parts'],
  }))
}

function listModelReadyUiMessages(sessionId: string): ModelMessage[] {
  const attachments = listMathSolverAttachmentsBySessionId(sessionId)
  const attachmentMap = new Map<string, MathSolverAttachmentRecord[]>()

  for (const attachment of attachments) {
    const current = attachmentMap.get(attachment.messageId) ?? []
    current.push(attachment)
    attachmentMap.set(attachment.messageId, current)
  }

  return listMathSolverMessages(sessionId)
    .map((message) => toModelMessage(message, attachmentMap))
    .filter((message): message is ModelMessage => Boolean(message))
}

function persistIncomingUserMessage(
  sessionId: string,
  message: MathSolverChatInput['message'],
) {
  const createdAt = new Date().toISOString()
  const storedParts: Array<Record<string, unknown>> = []
  const modelParts: (TextPart | ImagePart | FilePart)[] = []
  const pendingAttachments: Array<{
    id: string
    fileName: string
    mimeType: string
    filePath: string
    fileSize: number
  }> = []

  message.parts.forEach((part, index) => {
    if (!part) {
      return
    }

    if (part.type === 'text') {
      storedParts.push({
        type: 'text',
        text: part.text,
      })
      modelParts.push({
        type: 'text',
        text: part.text,
      })
      return
    }

    if (!part.mediaType.startsWith('image/')) {
      throw new Error('解题助手当前只支持图片附件。')
    }

    const persistedAttachment = persistImageAttachment(part)
    pendingAttachments.push({
      id: `${message.id}-${index + 1}`,
      fileName: persistedAttachment.fileName,
      mimeType: part.mediaType,
      filePath: persistedAttachment.filePath,
      fileSize: persistedAttachment.fileSize,
    })
    storedParts.push({
      type: 'file',
      mediaType: part.mediaType,
      filename: persistedAttachment.fileName,
      url: buildPublicAttachmentUrl(persistedAttachment.filePath),
    })
    modelParts.push({
      type: 'image',
      image: fs.readFileSync(path.resolve(getRuntimePaths().mathSolverUploadsDir, persistedAttachment.filePath)),
      mediaType: part.mediaType,
    })
  })

  createMathSolverMessage({
    id: message.id,
    sessionId,
    role: 'user',
    parts: storedParts,
    status: 'done',
    createdAt,
    updatedAt: createdAt,
  })

  pendingAttachments.forEach((attachment) => {
    createMathSolverAttachment({
      id: attachment.id,
      sessionId,
      messageId: message.id,
      type: 'image',
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      filePath: attachment.filePath,
      fileSize: attachment.fileSize,
      createdAt,
    })
  })

  return {
    storedMessage: {
      id: message.id,
      role: 'user',
      parts: storedParts as UIMessage['parts'],
    } satisfies UIMessage,
    modelMessage: {
      role: 'user',
      content: modelParts,
    } satisfies ModelMessage,
  }
}

function persistImageAttachment(part: Extract<MathSolverChatInput['message']['parts'][number], { type: 'file' }>) {
  const runtimePaths = getRuntimePaths()
  const relativeFilePath = normalizeUploadedAssetPath(part.url)
  const absoluteFilePath = path.resolve(runtimePaths.mathSolverUploadsDir, relativeFilePath)

  if (!fs.existsSync(absoluteFilePath)) {
    throw new Error('图片附件不存在，无法继续提问。')
  }

  const stat = fs.statSync(absoluteFilePath)
  const fileName = part.filename || path.basename(relativeFilePath)

  return {
    fileName,
    filePath: relativeFilePath,
    fileSize: stat.size,
  }
}

function buildSessionTitleFromMessage(parts: MathSolverChatInput['message']['parts']) {
  const text = parts
    .filter((part): part is Extract<typeof part, { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .find(Boolean)

  if (!text) {
    return undefined
  }

  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

function buildPublicAttachmentUrl(relativePath: string) {
  return `${MATH_SOLVER_PUBLIC_PREFIX}${relativePath.replace(/^\/+/, '')}`
}

function toModelMessage(
  message: ReturnType<typeof listMathSolverMessages>[number],
  attachmentMap: Map<string, MathSolverAttachmentRecord[]>,
): ModelMessage | null {
  if (message.role === 'assistant') {
    const text = (message.parts as Array<Record<string, unknown>>)
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => String(part.text))
      .join('\n')
      .trim()

    return text
      ? {
          role: 'assistant',
          content: text,
        }
      : null
  }

  if (message.role === 'user') {
    const currentAttachments = [...(attachmentMap.get(message.id) ?? [])]
    const content: (TextPart | ImagePart)[] = []

    for (const part of message.parts as Array<Record<string, unknown>>) {
      if (part.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
        content.push({
          type: 'text',
          text: part.text,
        })
      }

      if (part.type === 'file') {
        const attachment = currentAttachments.shift()

        if (!attachment) {
          continue
        }

        const absolutePath = path.resolve(getRuntimePaths().mathSolverUploadsDir, attachment.filePath)

        if (!fs.existsSync(absolutePath)) {
          continue
        }

        content.push({
          type: 'image',
          image: fs.readFileSync(absolutePath),
          mediaType: attachment.mimeType,
        })
      }
    }

    return content.length > 0
      ? {
          role: 'user',
          content,
        }
      : null
  }

  return null
}

function normalizeUploadedAssetPath(url: string) {
  if (url.startsWith(MATH_SOLVER_PUBLIC_PREFIX)) {
    return url.slice(MATH_SOLVER_PUBLIC_PREFIX.length)
  }

  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)

      if (
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
        && parsed.pathname.startsWith(MATH_SOLVER_PUBLIC_PREFIX)
      ) {
        return parsed.pathname.slice(MATH_SOLVER_PUBLIC_PREFIX.length)
      }
    } catch {
      // 忽略 URL 解析失败，后续按非本地上传路径处理。
    }
  }

  return ''
}
