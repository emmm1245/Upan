// 这个文件用于定义 UAgent 工具注册共享类型。
import type { ToolSet } from 'ai'

import type { UAgentTodoRecord } from '../repository'

export type UAgentToolContext = {
  getTodos: () => UAgentTodoRecord[]
  setTodos: (todos: UAgentTodoRecord[]) => void
  tavilyApiKey: string
  memoryEnabled?: boolean
}

export type UAgentToolDefinition = {
  name: string
  displayName: string
  description: string
  policies?: string[]
  createTool: (context: UAgentToolContext) => ToolSet[string]
}
