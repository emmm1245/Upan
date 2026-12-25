// 这个文件用于提供 UAgent 新增、查询和删除日程的工具。
import { randomUUID } from 'node:crypto'

import { tool } from 'ai'
import { z } from 'zod'

import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEventById,
  listCalendarOccurrences,
} from '../../calendar/repository'
import { normalizeCalendarEventInput } from '../../calendar/validation'
import type { CalendarEventInput } from '../../calendar/validation'
import type { UAgentToolDefinition } from './types'

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const repeatTypeSchema = z.enum(['none', 'daily', 'weekly', 'monthly'])
const reminderTypeSchema = z.enum(['at_start', 'before_5m', 'before_10m', 'before_30m', 'before_1h'])

function createCalendarEventWithInput(input: CalendarEventInput) {
  const item = createCalendarEvent(randomUUID(), input, new Date().toISOString())

  return {
    ok: Boolean(item),
    item,
  }
}

function formatOccurrence(item: ReturnType<typeof listCalendarOccurrences>[number]) {
  return {
    id: item.id,
    title: item.title,
    tag: item.tag,
    date: item.date,
    occurrenceDate: item.occurrenceDate,
    isAllDay: item.isAllDay,
    startTime: item.startTime,
    endTime: item.endTime,
    repeatType: item.repeatType,
    repeatEndType: item.repeatEndType,
    repeatEndDate: item.repeatEndDate,
    reminderEnabled: item.reminderEnabled,
    reminderType: item.reminderType,
    note: item.note,
    completed: item.completed,
  }
}

function matchesKeyword(item: ReturnType<typeof listCalendarOccurrences>[number], keyword: string) {
  const normalizedKeyword = keyword.trim().toLowerCase()

  if (!normalizedKeyword) {
    return true
  }

  return [item.title, item.tag, item.note]
    .some((value) => value.toLowerCase().includes(normalizedKeyword))
}

export function createQuickAddCalendarEventTool() {
  return tool({
    description: [
      '快速新增日程。只用于用户没有明确要求时间段、重复、提醒、标签等细节的普通日程。',
      '默认创建标签为“日程”的全天、一次性、开始时提醒事件。',
      'date 必须是 YYYY-MM-DD；遇到“今天、明天、下周一”等相对日期时，先基于系统提示词里的当前北京时间换算成具体日期。',
    ].join(''),
    inputSchema: z.object({
      title: z.string().trim().min(1).max(80),
      date: dateSchema,
      note: z.string().trim().max(300).optional(),
    }),
    execute: async ({ title, date, note }) => createCalendarEventWithInput(normalizeCalendarEventInput({
      title,
      tag: '日程',
      date,
      isAllDay: true,
      startTime: '',
      endTime: '',
      repeatType: 'none',
      repeatEndType: 'never',
      repeatEndDate: '',
      repeatCount: 0,
      reminderEnabled: true,
      reminderType: 'at_start',
      reminderCustomHours: 0,
      reminderCustomMinutes: 0,
      note: note ?? '',
    })),
  })
}

export function createAdvancedAddCalendarEventTool() {
  return tool({
    description: [
      '增强新增日程。仅当用户明确要求时间段、重复、提醒、标签或备注等细节时使用。',
      '只覆盖常见参数；不要为了补齐参数而向用户索要无关细节。',
      'date 必须是 YYYY-MM-DD，startTime/endTime 必须是 HH:mm。',
      'repeatEndDate 只在重复事件需要截止日期时填写；提醒只支持开始时、提前 5/10/30 分钟或提前 1 小时。',
      '如果用户没有明确说不提醒，默认开启开始时提醒。',
    ].join(''),
    inputSchema: z
      .object({
        title: z.string().trim().min(1).max(80),
        date: dateSchema,
        tag: z.string().trim().min(1).max(20).optional(),
        isAllDay: z.boolean().optional(),
        startTime: timeSchema.optional(),
        endTime: timeSchema.optional(),
        repeatType: repeatTypeSchema.optional(),
        repeatEndDate: dateSchema.optional(),
        reminderEnabled: z.boolean().optional(),
        reminderType: reminderTypeSchema.optional(),
        note: z.string().trim().max(300).optional(),
      })
      .refine((input) => input.isAllDay !== false || Boolean(input.startTime), {
        message: '非全天日程必须提供 startTime。',
        path: ['startTime'],
      }),
    execute: async (input) => {
      const repeatType = input.repeatType ?? 'none'
      const reminderType = input.reminderType ?? 'at_start'

      return createCalendarEventWithInput(normalizeCalendarEventInput({
        title: input.title,
        tag: input.tag ?? '日程',
        date: input.date,
        isAllDay: input.isAllDay ?? !input.startTime,
        startTime: input.startTime ?? '',
        endTime: input.endTime ?? '',
        repeatType,
        repeatEndType: repeatType !== 'none' && input.repeatEndDate ? 'date' : 'never',
        repeatEndDate: input.repeatEndDate ?? '',
        repeatCount: 0,
        reminderEnabled: input.reminderEnabled ?? true,
        reminderType,
        reminderCustomHours: 0,
        reminderCustomMinutes: 0,
        note: input.note ?? '',
      }))
    },
  })
}

export function createSearchCalendarEventsTool(visualRepliesEnabled: boolean) {
  return tool({
    description: [
      '查询日程。可按日期范围查询，也可在范围内按标题、标签或备注关键词过滤。',
      '删除日程前必须先调用本工具确认候选项。',
      'from/to 必须是 YYYY-MM-DD；查询单日时 from 和 to 填同一天。',
    ].join(''),
    inputSchema: z.object({
      from: dateSchema,
      to: dateSchema,
      keyword: z.string().trim().max(80).optional(),
      ...(visualRepliesEnabled && { display: z.boolean().optional().describe('向用户展示日程列表，删除前核对时省略') }),
    }),
    execute: async ({ from, to, keyword, display }) => {
      const matches = listCalendarOccurrences(from, to)
        .filter((item) => matchesKeyword(item, keyword ?? ''))
      const items = matches.slice(0, 30).map(formatOccurrence)

      return {
        ...(visualRepliesEnabled && display === true ? { display: true, total: matches.length } : {}),
        from,
        to,
        keyword: keyword ?? '',
        count: items.length,
        items,
      }
    },
  })
}

export function createDeleteCalendarEventTool() {
  return tool({
    description: [
      '删除整条日程规则。删除前必须已经用 search_calendar_events 查到候选日程。',
      '只有候选项能被可靠确定时才能调用；如果查到多个相似日程且无法判断，先询问用户。',
      '重复日程会删除整条重复规则，而不是只删除某一天。',
    ].join(''),
    inputSchema: z.object({
      eventId: z.string().trim().min(1),
      knownTitle: z.string().trim().min(1).max(80).optional(),
    }),
    execute: async ({ eventId, knownTitle }) => {
      const item = getCalendarEventById(eventId)

      if (!item) {
        return {
          ok: false,
          message: '日程不存在，未删除。',
        }
      }

      if (knownTitle && item.title !== knownTitle) {
        return {
          ok: false,
          message: '日程标题与删除前确认的信息不一致，未删除。',
          item,
        }
      }

      return {
        ok: deleteCalendarEvent(eventId),
        item,
      }
    },
  })
}

export const quickAddCalendarEventToolDefinition = {
  name: 'quick_add_calendar_event',
  displayName: '快速新增日程',
  description: '新增默认全天、一次性、开始时提醒的普通日程。',
  policies: [
    '用户只是要求新增普通日程，且没有明确时间段、重复、提醒或标签时，优先使用 quick_add_calendar_event。',
    'quick_add_calendar_event 的日期必须先换算成 YYYY-MM-DD；不要把“今天、明天、下周一”等相对日期直接传给工具。',
    'quick_add_calendar_event 默认开启开始时提醒，保持和日历新建弹窗一致。',
  ],
  createTool: () => createQuickAddCalendarEventTool(),
} satisfies UAgentToolDefinition

export const advancedAddCalendarEventToolDefinition = {
  name: 'advanced_add_calendar_event',
  displayName: '增强新增日程',
  description: '新增带时间段、重复、提醒、标签或备注的常见日程。',
  policies: [
    '只有用户明确提出时间段、重复、提醒、标签或备注等细节时，才使用 advanced_add_calendar_event。',
    'advanced_add_calendar_event 只处理常见日程参数；用户没有要求的细节不要主动扩展。',
    'advanced_add_calendar_event 默认开启开始时提醒；只有用户明确说不提醒时，才把 reminderEnabled 设为 false。',
  ],
  createTool: () => createAdvancedAddCalendarEventTool(),
} satisfies UAgentToolDefinition

export const searchCalendarEventsToolDefinition = {
  name: 'search_calendar_events',
  displayName: '查询日程',
  description: '按日期范围和可选关键词查询日程实例。',
  policies: [
    '回答用户查询日程的问题时，必须先调用 search_calendar_events 获取真实日程。',
    '删除日程前必须先调用 search_calendar_events；如果返回多个相似候选且无法可靠判断，先问用户。',
  ],
  createTool: ({ visualRepliesEnabled }) => createSearchCalendarEventsTool(visualRepliesEnabled),
} satisfies UAgentToolDefinition

export const deleteCalendarEventToolDefinition = {
  name: 'delete_calendar_event',
  displayName: '删除日程',
  description: '按已确认的日程 id 删除整条日程规则。',
  policies: [
    'delete_calendar_event 是破坏性工具；调用前必须已经用 search_calendar_events 查到候选项。',
    '如果候选项不唯一或信息不足，不要猜测删除，先让用户确认要删除哪一个。',
    '删除重复日程会删除整条重复规则；如果用户只想处理某一天，不要调用该工具。',
  ],
  createTool: () => createDeleteCalendarEventTool(),
} satisfies UAgentToolDefinition
