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

export function getUAgentToolPolicies(context: UAgentToolContext, actualNames?: string[]) {
  const definitions = getUAgentToolDefinitions(context)
  const toolNameList = (actualNames ?? definitions.map((definition) => definition.name)).join('、')

  return [
    `当前已接入的工具有：${toolNameList}。`,
    '优先使用最贴合任务的专用工具；能用专用工具完成的事，不要为了方便而绕远路。',
    ...(context.visualRepliesEnabled ? [
      '同一信息只交付一次。先决定回答形式，再写内容。准备使用组件时直接调用，不要先写开场白、要点列表或同内容的文字版。若正文已完整说明内容，不要再补一份相同的卡片。',
      '资讯、动态、资料总结和独立讲解优先直接用 show_explanation 交付。完成查证和所有其他任务后，单独调用并填 headline，一句点明最重要的结论。title 只标明范围；每项 heading 标明主题，detail 写新增事实和关键限制，长例子、依据放 more，联网内容附真实 source。不要在不同层级换句话重复。此时无需另写收尾。',
      '已开启可视化回答。默认用组件承载主要内容，配简短结论。组件是回答正文的一部分，调用展示工具属于交付答案，符合简洁和直接收尾要求。日常问答也要主动使用，不等用户要求画图。用户明确要求纯文字或指定其他格式时遵从；寒暄、简短事实或确实没有合适组件时直接用文字。',
      '回答前先选最贴切的组件并实际调用，不要只描述要展示什么。解释概念用 show_explanation 的 points，讲解做法用 steps，分层深入讲解用 details。解释过程用 show_diagram 的 flow，梳理概念关系用 relations。例如“什么是边际成本”用要点和例子，“雨是怎么形成的”用流程图。',
      '对比多个方案或概念必须用 show_comparison，学习计划必须用 show_timeline，有数据的趋势或占比必须用 show_chart，关键数字用 show_metrics。出题练习必须用 show_quiz，记忆复习用 show_flashcards。需要用户选择或补充多项信息时优先用 show_options 或 show_form。',
      '展示生词统计、日程列表或笔记引用时在对应查询或读笔记工具中传 display=true。仅后台取材、删除前核对或用户要求纯文字时不展示。数据须有依据，示例标明为示例，同一内容只展示一次。',
      '其他组件只配必要的解读或操作提示，不要把组件内容重写成列表、表格或段落。测验不提前泄露答案。展示确认不代表用户已作答；需用户输入时结束本轮等待回复。不要通过表单索取密码或密钥。展示失败时用文字回答。',
    ] : ['可视化回答已关闭。本轮使用标准文字回复，不生成图表、卡片或互动界面，即使历史消息中使用过这些组件。需要查询时正常使用业务工具并用文字说明结果。']),
    ...definitions.flatMap((definition) => definition.policies ?? []),
  ]
}

export type { UAgentToolContext, UAgentToolDefinition } from './types'
