// 这个文件用于串联数学解题助手的会话、附件、Agent 创建和流式执行。
import { randomUUID } from 'node:crypto'

import type { UIMessage } from 'ai'

import { resolveAiFeatureConfig, resolveTemplateModelCapability } from '../../ai/provider'
import { resolveAiReasoningControl, type AiReasoningControl } from '../../ai/reasoning-controls'
import { createMathAgent } from './agent'
import { removeMathAgentSessionUploadedFiles } from './attachments'
import {
  convertMathAgentMessagesToModelMessages,
  listMathAgentStoredUiMessages,
  persistMathAgentIncomingUserMessage,
} from './messages'
import { MATH_AGENT_SYSTEM_PROMPT } from './prompt'
import { getMathAgentTools, mathAgentToolMetas } from './tools'
import {
  createMathSolverMessage,
  createMathSolverSession,
  deleteMathSolverSession,
  getMathSolverSessionById,
  listMathSolverAttachmentsBySessionId,
  listMathSolverSessions,
  updateMathSolverSession,
  type MathSolverSessionRecord,
} from '../solver-repository'
import type { MathSolverChatInput, MathSolverSessionCreateInput } from '../solver-validation'

const MATH_SOLVER_FEATURE_KEY = 'math.problem-solver'
const DEFAULT_SESSION_TITLE = '新会话'

export type MathSolverRuntimeInfo = {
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
    messages: listMathAgentStoredUiMessages(sessionId),
  }
}

export function getMathSolverRuntimeInfo(): MathSolverRuntimeInfo {
  const { binding, template } = resolveAiFeatureConfig(MATH_SOLVER_FEATURE_KEY)
  const modelCapability = resolveTemplateModelCapability(template, binding.model)

  return {
    featureKey: MATH_SOLVER_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    contextWindowTokens: modelCapability?.contextWindowTokens ?? 128_000,
    providerType: template.providerType,
    reasoningControl: resolveAiReasoningControl(template.providerType, binding.model),
    tools: mathAgentToolMetas,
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
  removeMathAgentSessionUploadedFiles(listMathSolverAttachmentsBySessionId(sessionId))
  return deleteMathSolverSession(sessionId)
}

export async function prepareMathSolverChat(input: MathSolverChatInput) {
  const session = getMathSolverSessionById(input.id)

  if (!session) {
    throw new Error('解题会话不存在。')
  }

  const runtime = getMathSolverRuntimeInfo()
  const previousStoredMessages = listMathAgentStoredUiMessages(session.id)
  const nextTitle = session.title && session.title !== DEFAULT_SESSION_TITLE
    ? undefined
    : buildSessionTitleFromMessage(input.message.parts)
  const persistedUserMessage = persistMathAgentIncomingUserMessage(session.id, input.message)
  const originalMessages = [...previousStoredMessages, persistedUserMessage]
  const modelMessages = await convertMathAgentMessagesToModelMessages(session.id, originalMessages)
  const now = new Date().toISOString()
  const { template } = resolveAiFeatureConfig(MATH_SOLVER_FEATURE_KEY)
  const agent = createMathAgent({
    template,
    model: runtime.model,
    instructions: MATH_AGENT_SYSTEM_PROMPT,
    tools: getMathAgentTools(),
    reasoningPreference: {
      ...(input.reasoning.enabled === null ? {} : { enabled: input.reasoning.enabled }),
      ...(input.reasoning.effort === null ? {} : { effort: input.reasoning.effort }),
    },
  })
  const result = await agent.stream({
    messages: modelMessages,
  })

  updateMathSolverSession(session.id, {
    ...(typeof nextTitle === 'string' ? { title: nextTitle } : {}),
    templateId: runtime.templateId,
    model: runtime.model,
    lastMessageAt: now,
    updatedAt: now,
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
