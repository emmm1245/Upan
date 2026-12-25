// 【重要】这个文件用于集中维护 UAgent 工具注册与展示元信息。
import type { ToolSet } from 'ai'

import { getCurrentTimeToolDefinition } from './get-current-time'
import { getEnglishWordsToolDefinition } from './get-english-words'
import {
  advancedAddCalendarEventToolDefinition,
  deleteCalendarEventToolDefinition,
  quickAddCalendarEventToolDefinition,
  searchCalendarEventsToolDefinition,
} from './calendar-tool'
import {
  listReadableBookshelfNotesToolDefinition,
  readBookshelfNoteLinesToolDefinition,
} from './bookshelf-notes-tool'
import { webFetchToolDefinition } from './web-fetch-tool'
import { memoryPatchToolDefinition, memoryReadToolDefinition } from './memory-tool'
import { subagentBatchToolDefinition, subagentToolDefinition } from './subagent-tool'
import { todoToolDefinition } from './todo-tool'
import { uiToolDefinitions } from './ui-tools'
import { webSearchToolDefinition } from './web-search-tool'
import type { UAgentToolContext, UAgentToolDefinition } from './types'

function getUAgentToolDefinitions(context: UAgentToolContext): UAgentToolDefinition[] {
  return [
    todoToolDefinition,
    subagentBatchToolDefinition,
    subagentToolDefinition,
    getEnglishWordsToolDefinition,
    listReadableBookshelfNotesToolDefinition,
    readBookshelfNoteLinesToolDefinition,
    getCurrentTimeToolDefinition,
    quickAddCalendarEventToolDefinition,
    advancedAddCalendarEventToolDefinition,
    searchCalendarEventsToolDefinition,
    deleteCalendarEventToolDefinition,
    ...(context.visualRepliesEnabled ? uiToolDefinitions : []),
    ...(context.memoryEnabled ? [memoryReadToolDefinition, memoryPatchToolDefinition] : []),
    ...(context.tavilyApiKey ? [webSearchToolDefinition, webFetchToolDefinition] : []),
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
  const definitions = getUAgentToolDefinitions(context)
  const toolNameList = definitions.map((definition) => definition.name).join('、')

  return [
    `当前已接入的工具有：${toolNameList}。`,
    '优先使用最贴合任务的专用工具；能用专用工具完成的事，不要为了方便而绕远路。',
    ...(context.visualRepliesEnabled ? [
      '已开启可视化回答。每轮都主动考虑如何用组件帮助理解或操作，包括日常问答。只要有合适组件就优先调用，无需用户点名；用户明确要求纯文字或只需简短事实时直接回答。',
      '对比概念或方案用 show_comparison，过程与计划用 show_timeline，数值趋势或占比用 show_chart，关键数字用 show_metrics。学习讲解尽可能配 show_flashcards 或 show_quiz；需要用户选择或补充多项信息时用 show_options 或 show_form。',
      '展示生词统计、日程列表或笔记引用时在对应查询或读笔记工具中传 display=true。仅后台取材、删除前核对或用户要求纯文字时不展示。数据须有依据，示例标明为示例，同一内容只展示一次。',
      '卡片显示在最终文字下方。展示成功后用简短文字给出结论或操作提示，不复述整张卡片、不提前泄露答案。展示确认不代表用户已作答；需用户输入时结束本轮等待回复。不要通过表单索取密码或密钥。展示失败时用文字回答。',
    ] : ['可视化回答已关闭。本轮使用标准文字回复，不生成图表、卡片或互动界面，即使历史消息中使用过这些组件。需要查询时正常使用业务工具并用文字说明结果。']),
    ...definitions.flatMap((definition) => definition.policies ?? []),
  ]
}

export type { UAgentToolContext, UAgentToolDefinition } from './types'
