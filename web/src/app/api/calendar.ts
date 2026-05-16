// 这个文件用于封装日历模块的前端接口请求。
import { apiClient } from './client'

export type CalendarRepeatType = 'none' | 'daily' | 'weekly' | 'monthly'
export type CalendarRepeatEndType = 'never' | 'date' | 'count'
export type CalendarReminderType = 'at_start' | 'before_5m' | 'before_10m' | 'before_30m' | 'before_1h' | 'custom'

export type CalendarEventRecord = {
  id: string
  title: string
  tag: string
  date: string
  isAllDay: boolean
  startTime: string
  endTime: string
  repeatType: CalendarRepeatType
  repeatEndType: CalendarRepeatEndType
  repeatEndDate: string
  repeatCount: number
  reminderEnabled: boolean
  reminderType: CalendarReminderType
  reminderCustomHours: number
  reminderCustomMinutes: number
  note: string
  createdAt: string
  updatedAt: string
}

export type CalendarEventOccurrence = CalendarEventRecord & {
  occurrenceDate: string
  completed: boolean
  completedAt: string
  reminderAt: string
  notified: boolean
}

export type CalendarEventPayload = {
  title: string
  tag: string
  date: string
  isAllDay: boolean
  startTime: string
  endTime: string
  repeatType: CalendarRepeatType
  repeatEndType: CalendarRepeatEndType
  repeatEndDate: string
  repeatCount: number
  reminderEnabled: boolean
  reminderType: CalendarReminderType
  reminderCustomHours: number
  reminderCustomMinutes: number
  note: string
}

export async function fetchCalendarOccurrences(params: { from: string; to: string }) {
  const response = await apiClient.get<{ items: CalendarEventOccurrence[] }>('/calendar/events', { params })

  return response.data.items
}

export async function searchCalendarEvents(keyword: string) {
  const response = await apiClient.get<{ items: CalendarEventOccurrence[] }>('/calendar/events/search', {
    params: { q: keyword },
  })

  return response.data.items
}

export async function createCalendarEvent(input: CalendarEventPayload) {
  const response = await apiClient.post<{ item: CalendarEventRecord }>('/calendar/events', input)

  return response.data.item
}

export async function updateCalendarEvent(id: string, input: CalendarEventPayload) {
  const response = await apiClient.put<{ item: CalendarEventRecord }>(`/calendar/events/${id}`, input)

  return response.data.item
}

export async function deleteCalendarEvent(id: string) {
  await apiClient.delete(`/calendar/events/${id}`)
}

export async function setCalendarOccurrenceCompleted(id: string, occurrenceDate: string, completed: boolean) {
  await apiClient.patch(`/calendar/events/${id}/completions/${occurrenceDate}`, { completed })
}

export async function fetchDueCalendarReminders() {
  const response = await apiClient.get<{ items: CalendarEventOccurrence[] }>('/calendar/reminders/due')

  return response.data.items
}

export async function markCalendarReminderNotified(input: {
  eventId: string
  occurrenceDate: string
  reminderAt: string
}) {
  await apiClient.post('/calendar/reminders/mark-notified', input)
}
