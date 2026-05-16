// 这个文件用于创建数学解题助手的 ToolLoopAgent 实例。
import { ToolLoopAgent, stepCountIs, type ToolSet } from 'ai'

import { createAiChatModel } from '../../ai/provider'
import type { AiReasoningPreferenceInput } from '../../ai/reasoning-controls'
import type { AiTemplateRecord } from '../../ai/repository'

export type CreateMathAgentInput = {
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>
  model: string
  instructions: string
  tools: ToolSet
  reasoningPreference?: AiReasoningPreferenceInput | null
}

export function createMathAgent(input: CreateMathAgentInput) {
  return new ToolLoopAgent({
    model: createAiChatModel(input.template, input.model, {
      ...(input.reasoningPreference === undefined ? {} : { reasoningPreference: input.reasoningPreference }),
    }),
    instructions: input.instructions,
    tools: input.tools,
    stopWhen: stepCountIs(10),
  })
}
