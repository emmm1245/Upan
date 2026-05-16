// 这个文件用于注册日历模块的日程、完成状态和提醒接口。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEventById,
  listCalendarOccurrences,
  listDueCalendarReminders,
  markCalendarReminderNotified,
  searchCalendarEvents,
  setCalendarOccurrenceCompleted,
  updateCalendarEvent,
} from '../modules/calendar/repository'
import {
  normalizeCalendarCompletionInput,
  normalizeCalendarEventInput,
  normalizeCalendarNotificationInput,
  normalizeCalendarRangeQuery,
  normalizeCalendarSearchQuery,
  readDateParam,
} from '../modules/calendar/validation'

const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

const eventSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    tag: { type: 'string' },
    date: { type: 'string' },
    isAllDay: { type: 'boolean' },
    startTime: { type: 'string' },
    endTime: { type: 'string' },
    repeatType: { type: 'string' },
    repeatEndType: { type: 'string' },
    repeatEndDate: { type: 'string' },
    repeatCount: { type: 'number' },
    reminderEnabled: { type: 'boolean' },
    reminderType: { type: 'string' },
    reminderCustomHours: { type: 'number' },
    reminderCustomMinutes: { type: 'number' },
    note: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: [
    'id',
    'title',
    'tag',
    'date',
    'isAllDay',
    'startTime',
    'endTime',
    'repeatType',
    'repeatEndType',
    'repeatEndDate',
    'repeatCount',
    'reminderEnabled',
    'reminderType',
    'reminderCustomHours',
    'reminderCustomMinutes',
    'note',
    'createdAt',
    'updatedAt',
  ],
} as const

const occurrenceSchema = {
  ...eventSchema,
  properties: {
    ...eventSchema.properties,
    occurrenceDate: { type: 'string' },
    completed: { type: 'boolean' },
    completedAt: { type: 'string' },
    reminderAt: { type: 'string' },
    notified: { type: 'boolean' },
  },
  required: [
    ...eventSchema.required,
    'occurrenceDate',
    'completed',
    'completedAt',
    'reminderAt',
    'notified',
  ],
} as const

export const calendarRoutes: FastifyPluginAsync = async (app) => {
  app.get('/events', {
    schema: {
      tags: ['Calendar'],
      summary: '按日期范围读取日程实例',
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: occurrenceSchema },
          },
          required: ['items'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const query = normalizeCalendarRangeQuery(request.query)
      return { items: listCalendarOccurrences(query.from, query.to) }
    } catch (error) {
      reply.code(400)
      return toErrorResponse(error, '读取日程失败。')
    }
  })

  app.get('/events/search', {
    schema: {
      tags: ['Calendar'],
      summary: '搜索日程规则',
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: occurrenceSchema },
          },
          required: ['items'],
        },
      },
    },
  }, async (request) => {
    const query = normalizeCalendarSearchQuery(request.query)

    return { items: searchCalendarEvents(query.keyword) }
  })

  app.post('/events', {
    schema: {
      tags: ['Calendar'],
      summary: '创建日程',
      response: {
        201: {
          type: 'object',
          properties: { item: eventSchema },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeCalendarEventInput(request.body)
      const item = createCalendarEvent(randomUUID(), input, new Date().toISOString())

      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return toErrorResponse(error, '创建日程失败。')
    }
  })

  app.put('/events/:id', {
    schema: {
      tags: ['Calendar'],
      summary: '编辑整条日程规则',
      response: {
        200: {
          type: 'object',
          properties: { item: eventSchema },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    try {
      const input = normalizeCalendarEventInput(request.body)
      const item = updateCalendarEvent(id, input, new Date().toISOString())

      if (!item) {
        reply.code(404)
        return { message: '日程不存在。' }
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return toErrorResponse(error, '编辑日程失败。')
    }
  })

  app.delete('/events/:id', {
    schema: {
      tags: ['Calendar'],
      summary: '删除整条日程规则',
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    if (!deleteCalendarEvent(id)) {
      reply.code(404)
      return { message: '日程不存在。' }
    }

    return { ok: true }
  })

  app.patch('/events/:id/completions/:date', {
    schema: {
      tags: ['Calendar'],
      summary: '切换某天日程完成状态',
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const params = request.params as { id?: string; date?: string }
    const eventId = String(params.id ?? '')

    if (!getCalendarEventById(eventId)) {
      reply.code(404)
      return { message: '日程不存在。' }
    }

    try {
      const occurrenceDate = readDateParam(params.date, '完成日期不能为空。')
      const input = normalizeCalendarCompletionInput(request.body)
      setCalendarOccurrenceCompleted(eventId, occurrenceDate, input.completed, new Date().toISOString())

      return { ok: true }
    } catch (error) {
      reply.code(400)
      return toErrorResponse(error, '保存完成状态失败。')
    }
  })

  app.get('/reminders/due', {
    schema: {
      tags: ['Calendar'],
      summary: '读取今天已到点且未提醒的日程',
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: occurrenceSchema },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listDueCalendarReminders(),
  }))

  app.post('/reminders/mark-notified', {
    schema: {
      tags: ['Calendar'],
      summary: '标记日程实例已提醒',
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeCalendarNotificationInput(request.body)
      markCalendarReminderNotified(input.eventId, input.occurrenceDate, input.reminderAt, new Date().toISOString())

      return { ok: true }
    } catch (error) {
      reply.code(400)
      return toErrorResponse(error, '标记提醒失败。')
    }
  })
}

function toErrorResponse(error: unknown, fallback: string) {
  return {
    message: error instanceof Error ? error.message : fallback,
  }
}
