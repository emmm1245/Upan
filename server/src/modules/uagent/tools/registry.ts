// 【重要】这个文件用于集中维护 UAgent 工具注册与展示元信息。
import type { ToolSet } from 'ai'

import { createGetCurrentTimeTool } from './get-current-time'
import { createGetEnglishWordsTool } from './get-english-words'
import { createWebFetchTool } from './web-fetch-tool'
import { createTodoTool } from './todo-tool'
import { createWebSearchTool } from './web-search-tool'
import type { UAgentTodoRecord } from '../repository'

export type UAgentToolDefinition = {
  name: string
  displayName: string
  description: string
  createTool: (context: UAgentToolContext) => ToolSet[string]
}

export type UAgentToolContext = {
  getTodos: () => UAgentTodoRecord[]
  setTodos: (todos: UAgentTodoRecord[]) => void
  tavilyApiKey: string
}

function getUAgentToolDefinitions(context: UAgentToolContext): UAgentToolDefinition[] {
  return [
  {
    name: 'todo_tool',
    displayName: '任务清单',
    description: '维护当前会话的轻量任务清单与步骤状态。',
    createTool: (context) => createTodoTool(context),
  },
  {
    name: 'get_english_words',
    displayName: '生词查询',
    description: '查询最近有记录的英语生词，或查询总生词数统计。',
    createTool: () => createGetEnglishWordsTool(),
  },
  {
    name: 'get_current_time',
    displayName: '当前时间',
    description: '获取当前北京时间，仅在需要精确校准时间时使用。',
    createTool: () => createGetCurrentTimeTool(),
  },
  ...(context.tavilyApiKey
    ? [{
        name: 'web_search_tool',
        displayName: '联网搜索',
        description: '搜索公开网页与最新资料。',
        createTool: (context) => createWebSearchTool({
          tavilyApiKey: context.tavilyApiKey,
        }),
      } satisfies UAgentToolDefinition, {
        name: 'web_fetch_tool',
        displayName: '网页正文',
        description: '读取指定网页的正文内容。',
        createTool: (context) => createWebFetchTool({
          tavilyApiKey: context.tavilyApiKey,
        }),
      } satisfies UAgentToolDefinition]
    : []),
]
}

export function getUAgentTools(context: UAgentToolContext) {
  return Object.fromEntries(
    getUAgentToolDefinitions(context).map((definition) => [definition.name, definition.createTool(context)]),
  ) as ToolSet
}

export function listUAgentToolMetas(context: UAgentToolContext) {
  return getUAgentToolDefinitions(context).map((definition) => ({
    name: definition.name,
    displayName: definition.displayName,
    description: definition.description,
  }))
}

export function getUAgentToolPolicies(context: UAgentToolContext) {
  const toolNameList = getUAgentToolDefinitions(context).map((definition) => definition.name).join('、')

  return [
    `当前已接入的工具有：${toolNameList}。`,
    '优先使用最贴合任务的专用工具；能用专用工具完成的事，不要为了方便而绕远路。',
    '只有当任务较长、存在多个明确阶段、或用户需要可见进度时，才使用 todo_tool；单个直接任务、纯解释类请求或收尾阶段通常不需要它。',
    'todo_tool 里的任务状态要随着执行推进及时更新；同一时刻最多只有一个 in_progress。',
    '当用户询问今日、昨日、近几天或总生词数时，优先调用 get_english_words 再回答。',
    'get_english_words 的 recent-record-days 返回的是最近有记录的日期，不是自然连续日期。',
    '如果查询结果对应的真实日期与用户口中的今天、昨天或近几天不完全一致，需要在回答中简要告知实际命中的日期。',
    ...(context.tavilyApiKey
      ? [
          '你具备联网搜索能力。',
          '当问题依赖最新资料、外部事实或公开网页信息时，使用 web_search_tool 获取依据。',
          '当用户给出具体链接，或搜索结果不足以支撑结论时，使用 web_fetch_tool 读取正文。',
          '使用联网结果回答时，应基于检索到的内容组织答案，不要把搜索过程本身当作结果。',
        ]
      : []),
  ]
}
