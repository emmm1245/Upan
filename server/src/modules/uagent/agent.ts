// 这个文件用于创建 UAgent 的主 ToolLoopAgent 实例。
import { ToolLoopAgent, isStepCount, type ModelMessage, type ToolSet } from 'ai'

import { createAiChatModel } from '../ai/provider'
import type { AiReasoningPreferenceInput } from '../ai/reasoning-controls'
import type { AiTemplateRecord } from '../ai/repository'
import { UAGENT_MAX_STEPS } from './constants'
import { buildUAgentSystemPrompt } from './prompt/build-system-prompt'
import {
  estimateFallbackInputTokens,
  estimateModelMessagesTokens,
  estimateStaticContextTokens,
  resolveUAgentTokenBudget,
} from './token-budget'

type UAgentRuntimeToolSnapshot = {
  localTools: Array<{
    name: string
    displayName: string
    description: string
  }>
  mcp: {
    servers: Array<{
      serverId: string
      serverName: string
      instructions: string
      toolCount: number
      promptCount: number
      resourceCount: number
    }>
    tools: Array<{
      name: string
      displayName: string
      description: string
      serverId: string
      serverName: string
    }>
    prompts: Array<{
      name: string
      description: string
      serverId: string
      serverName: string
    }>
    resources: Array<{
      uri: string
      name: string
      description: string
      mimeType: string
      serverId: string
      serverName: string
    }>
    unavailableServers: Array<{
      serverId: string
      serverName: string
      status: 'attached' | 'failed'
      toolCount: number
      promptCount: number
      resourceCount: number
      attemptCount: number
      message: string
    }>
  }
}

type CreateUAgentMainAgentInput = {
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>
  model: string
  tools: ToolSet
  tavilyApiKey: string
  runtimeToolSnapshot: UAgentRuntimeToolSnapshot
  memoryEnabled?: boolean
  visualRepliesEnabled: boolean
  contextWindowTokens?: number
  maxOutputTokens?: number
  reasoningPreference?: AiReasoningPreferenceInput | null
  onStepStart?: (input: { stepNumber: number; messageCount: number; estimatedInputTokens: number }) => Promise<void> | void
}

export function createUAgentMainAgent(input: CreateUAgentMainAgentInput) {
  const instructions = buildUAgentSystemPrompt({
    tavilyApiKey: input.tavilyApiKey,
    runtimeToolSnapshot: input.runtimeToolSnapshot,
    memoryEnabled: input.memoryEnabled ?? false,
    visualRepliesEnabled: input.visualRepliesEnabled,
  })
  const staticContextTokens = estimateStaticContextTokens({
    system: instructions,
    tools: input.tools,
  })

  return new ToolLoopAgent({
    model: createAiChatModel(input.template, input.model, {
      ...(input.reasoningPreference === undefined ? {} : { reasoningPreference: input.reasoningPreference }),
    }),
    instructions,
    tools: input.tools,
    stopWhen: [
      isStepCount(UAGENT_MAX_STEPS),
      // 仅单独提交且成功生成的完整讲解可以结束本轮，混合调用或失败仍需继续处理。
      ({ steps }) => {
        const last = steps.at(-1)
        if (last?.toolCalls.length !== 1) return false
        const result = last.toolResults[0]
        return result?.toolName === 'show_explanation' && Boolean(result.input?.headline)
      },
    ],
    prepareStep: async ({ stepNumber, messages }) => {
      let nextMessages = messages

      if (messages.length > 24) {
        const tokenBudget = resolveUAgentTokenBudget({
          modelId: input.model,
          ...(input.contextWindowTokens === undefined ? {} : { contextWindowTokens: input.contextWindowTokens }),
          ...(input.maxOutputTokens === undefined ? {} : { maxOutputTokens: input.maxOutputTokens }),
        })
        const estimatedTokens = estimateModelMessagesTokens(messages)

        if (estimatedTokens > tokenBudget.hardHistoryBudgetTokens) {
          nextMessages = trimMessages(messages, tokenBudget.targetHistoryBudgetTokens)
        }
      }

      await input.onStepStart?.({
        stepNumber,
        messageCount: nextMessages.length,
        estimatedInputTokens: staticContextTokens + estimateFallbackInputTokens(nextMessages),
      })

      if (nextMessages === messages) {
        return {}
      }

      return {
        messages: nextMessages,
      }
    },
  })
}

function trimMessages(messages: ModelMessage[], targetHistoryBudgetTokens: number) {
  if (messages.length <= 14 || estimateModelMessagesTokens(messages) <= targetHistoryBudgetTokens) {
    return messages
  }

  const systemMessages = messages.filter((message) => message.role === 'system')
  const conversationMessages = messages.filter((message) => message.role !== 'system')

  if (conversationMessages.length === 0) {
    return systemMessages.slice(0, 1)
  }

  const pinnedIndexes = collectPinnedConversationIndexes(conversationMessages)
  const selectedIndexes = new Set<number>(pinnedIndexes)
  const pinnedMessages = buildTrimmedMessages(systemMessages, conversationMessages, selectedIndexes)

  if (estimateModelMessagesTokens(pinnedMessages) > targetHistoryBudgetTokens) {
    return pinnedMessages
  }

  for (let index = conversationMessages.length - 1; index >= 0; index -= 1) {
    if (selectedIndexes.has(index)) {
      continue
    }

    const candidateIndexes = new Set<number>(selectedIndexes)
    candidateIndexes.add(index)
    expandToolChainWindow(conversationMessages, index, candidateIndexes)

    const candidateMessages = buildTrimmedMessages(systemMessages, conversationMessages, candidateIndexes)

    if (estimateModelMessagesTokens(candidateMessages) > targetHistoryBudgetTokens) {
      continue
    }

    selectedIndexes.clear()

    for (const candidateIndex of candidateIndexes) {
      selectedIndexes.add(candidateIndex)
    }
  }

  return buildTrimmedMessages(systemMessages, conversationMessages, selectedIndexes)
}

function collectPinnedConversationIndexes(messages: ModelMessage[]) {
  const indexes = new Set<number>()
  const lastUserIndex = findLastConversationMessageIndex(messages, (message) => message.role === 'user')
  const lastAssistantIndex = findLastConversationMessageIndex(messages, (message) => message.role === 'assistant')

  if (lastUserIndex >= 0) {
    indexes.add(lastUserIndex)
    expandToolChainWindow(messages, lastUserIndex, indexes)
  }

  if (lastAssistantIndex >= 0) {
    indexes.add(lastAssistantIndex)
    expandToolChainWindow(messages, lastAssistantIndex, indexes)
  }

  if (messages.length > 0) {
    indexes.add(messages.length - 1)
  }

  return indexes
}

function findLastConversationMessageIndex(
  messages: ModelMessage[],
  matcher: (message: ModelMessage) => boolean,
) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (matcher(messages[index]!)) {
      return index
    }
  }

  return -1
}

function expandToolChainWindow(messages: ModelMessage[], index: number, indexes: Set<number>) {
  const current = messages[index]

  if (!current) {
    return
  }

  if (current.role === 'tool') {
    indexes.add(index)

    if (index > 0 && isAssistantToolCallMessage(messages[index - 1]!)) {
      indexes.add(index - 1)
    }

    return
  }

  if (isAssistantToolCallMessage(current)) {
    indexes.add(index)

    if (index + 1 < messages.length && messages[index + 1]?.role === 'tool') {
      indexes.add(index + 1)
    }
  }
}

function buildTrimmedMessages(
  systemMessages: ModelMessage[],
  conversationMessages: ModelMessage[],
  indexes: Set<number>,
) {
  const selectedConversation = Array.from(indexes)
    .sort((left, right) => left - right)
    .map((index) => conversationMessages[index]!)

  return [...systemMessages.slice(0, 1), ...selectedConversation]
}

function isAssistantToolCallMessage(message: ModelMessage) {
  if (message.role !== 'assistant' || !Array.isArray(message.content)) {
    return false
  }

  return message.content.some((part) => typeof part === 'object' && part !== null && part.type === 'tool-call')
}
