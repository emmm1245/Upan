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
    ...definitions.flatMap((definition) => definition.policies ?? []),
  ]
}

export type { UAgentToolContext, UAgentToolDefinition } from './types'
