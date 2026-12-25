// 这个文件用于创建 PDF 阅读助手的轻量 ToolLoopAgent 实例。
import { ToolLoopAgent, isStepCount, type ToolSet } from 'ai'

import { createAiChatModel } from '../../ai/provider'
import type { AiReasoningPreferenceInput } from '../../ai/reasoning-controls'
import type { AiTemplateRecord } from '../../ai/repository'

export type CreateReadAgentInput = {
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>
  model: string
  instructions: string
  tools: ToolSet
  reasoningPreference?: AiReasoningPreferenceInput | null
}

export function createReadAgent(input: CreateReadAgentInput) {
  return new ToolLoopAgent({
    model: createAiChatModel(input.template, input.model, {
      ...(input.reasoningPreference === undefined ? {} : { reasoningPreference: input.reasoningPreference }),
    }),
    instructions: input.instructions,
    tools: input.tools,
    stopWhen: isStepCount(10),
  })
}

