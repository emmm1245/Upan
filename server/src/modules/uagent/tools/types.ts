// 这个文件用于定义 UAgent 工具注册共享类型。
import type { ToolSet } from 'ai'

import type { UAgentRunEventType, UAgentTodoRecord } from '../repository'

export type UAgentToolContext = {
  subagentTools?: ToolSet
  getTodos: () => UAgentTodoRecord[]
  setTodos: (todos: UAgentTodoRecord[]) => void
  tavilyApiKey: string
  memoryEnabled?: boolean
  visualRepliesEnabled: boolean
  appendRunEvent?: (type: UAgentRunEventType, payload: Record<string, unknown>) => void
  tryStartSubagent?: () => boolean
}

export type UAgentToolDefinition = {
  name: string
  displayName: string
  description: string
  policies?: string[]
  createTool: (context: UAgentToolContext) => ToolSet[string]
}
