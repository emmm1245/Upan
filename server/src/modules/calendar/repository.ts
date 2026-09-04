// 这个文件用于封装日历模块的日程规则、完成状态和提醒记录读写逻辑。
import { getDatabase } from '../../db/database'
import type {
  CalendarEventInput,
  CalendarReminderType,
  CalendarRepeatEndType,
  CalendarRepeatType,
} from './validation'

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

const MAX_REMINDER_ADVANCE_MINUTES = 72 * 60 + 59
const REMINDER_CATCH_UP_WINDOW_MS = 24 * 60 * 60 * 1000

type CalendarEventRow = {
  id: string
  title: string
  tag: string
  date: string
  is_all_day: number
  start_time: string
  end_time: string
  repeat_type: CalendarRepeatType
  repeat_end_type: CalendarRepeatEndType
  repeat_end_date: string
  repeat_count: number
  reminder_enabled: number
  reminder_type: CalendarReminderType
  reminder_custom_hours: number
  reminder_custom_minutes: number
  note: string
  created_at: string
  updated_at: string
}

type CompletionRow = {
  event_id: string
  occurrence_date: string
  completed_at: string
}

type NotificationRow = {
  event_id: string
  occurrence_date: string
  reminder_at: string
}

export function listCalendarOccurrences(from: string, to: string) {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT *
      FROM calendar_events
      WHERE date <= @to
      ORDER BY date ASC, start_time ASC, created_at ASC, id ASC
    `).all({ to }) as CalendarEventRow[]

  return hydrateOccurrences(rows.map(mapCalendarEventRow), from, to)
}

export function searchCalendarEvents(keyword: string) {
  if (!keyword) {
    return []
  }

  const db = getDatabase()
  const rows = db.prepare(`
      SELECT *
      FROM calendar_events
      WHERE lower(title) LIKE lower(@keyword)
        OR lower(note) LIKE lower(@keyword)
      ORDER BY date ASC, start_time ASC, created_at ASC, id ASC
    `).all({ keyword: `%${keyword}%` }) as CalendarEventRow[]

  return hydrateOccurrences(rows.map(mapCalendarEventRow), '', '', { startOnly: true })
    .sort(compareSearchOccurrences)
}

export function getCalendarEventById(id: string) {
  const row = getDatabase().prepare(`
      SELECT *
      FROM calendar_events
      WHERE id = ?
    `).get(id) as CalendarEventRow | undefined

  return row ? mapCalendarEventRow(row) : null
}

export function createCalendarEvent(id: string, input: CalendarEventInput, createdAt: string) {
  getDatabase().prepare(`
      INSERT INTO calendar_events (
        id,
        title,
        tag,
        date,
        is_all_day,
        start_time,
        end_time,
        repeat_type,
        repeat_end_type,
        repeat_end_date,
        repeat_count,
        reminder_enabled,
        reminder_type,
        reminder_custom_hours,
        reminder_custom_minutes,
        note,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @title,
        @tag,
        @date,
        @is_all_day,
        @start_time,
        @end_time,
        @repeat_type,
        @repeat_end_type,
        @repeat_end_date,
        @repeat_count,
        @reminder_enabled,
        @reminder_type,
        @reminder_custom_hours,
        @reminder_custom_minutes,
        @note,
        @created_at,
        @updated_at
      )
    `).run(toCalendarEventParams(id, input, createdAt, createdAt))

  return getCalendarEventById(id)
}

export function updateCalendarEvent(id: string, input: CalendarEventInput, updatedAt: string) {
  const result = getDatabase().prepare(`
      UPDATE calendar_events
      SET
        title = @title,
        tag = @tag,
        date = @date,
        is_all_day = @is_all_day,
        start_time = @start_time,
        end_time = @end_time,
        repeat_type = @repeat_type,
        repeat_end_type = @repeat_end_type,
        repeat_end_date = @repeat_end_date,
        repeat_count = @repeat_count,
        reminder_enabled = @reminder_enabled,
        reminder_type = @reminder_type,
        reminder_custom_hours = @reminder_custom_hours,
        reminder_custom_minutes = @reminder_custom_minutes,
        note = @note,
        updated_at = @updated_at
      WHERE id = @id
    `).run(toCalendarEventParams(id, input, updatedAt, updatedAt))

  return result.changes > 0 ? getCalendarEventById(id) : null
}

export function deleteCalendarEvent(id: string) {
  const result = getDatabase().prepare('DELETE FROM calendar_events WHERE id = ?').run(id)

  return result.changes > 0
}

export function setCalendarOccurrenceCompleted(eventId: string, occurrenceDate: string, completed: boolean, completedAt: string) {
  const db = getDatabase()

  if (!completed) {
    db.prepare(`
        DELETE FROM calendar_event_completions
        WHERE event_id = @eventId AND occurrence_date = @occurrenceDate
      `).run({ eventId, occurrenceDate })
    return
  }

  db.prepare(`
      INSERT INTO calendar_event_completions (event_id, occurrence_date, completed_at)
      VALUES (@eventId, @occurrenceDate, @completedAt)
      ON CONFLICT(event_id, occurrence_date)
      DO UPDATE SET completed_at = excluded.completed_at
    `).run({ eventId, occurrenceDate, completedAt })
}

export function listDueCalendarReminders(now = new Date()) {
  const nowTime = now.getTime()
  const rangeFrom = formatDateOnly(new Date(nowTime - REMINDER_CATCH_UP_WINDOW_MS))
  const rangeTo = formatDateOnly(new Date(nowTime + MAX_REMINDER_ADVANCE_MINUTES * 60 * 1000))
  const occurrences = listCalendarOccurrences(rangeFrom, rangeTo)
  const oldestReminderTime = nowTime - REMINDER_CATCH_UP_WINDOW_MS

  return occurrences.filter((item) =>
    item.reminderEnabled
    && !item.completed
    && item.reminderAt
    && !item.notified
    && new Date(item.reminderAt).getTime() <= nowTime
    && new Date(item.reminderAt).getTime() >= oldestReminderTime,
  )
}

export function markCalendarReminderNotified(eventId: string, occurrenceDate: string, reminderAt: string, notifiedAt: string) {
  getDatabase().prepare(`
      INSERT INTO calendar_event_notifications (event_id, occurrence_date, reminder_at, notified_at)
      VALUES (@eventId, @occurrenceDate, @reminderAt, @notifiedAt)
      ON CONFLICT(event_id, occurrence_date, reminder_at)
      DO UPDATE SET notified_at = excluded.notified_at
    `).run({ eventId, occurrenceDate, reminderAt, notifiedAt })
}

function hydrateOccurrences(events: CalendarEventRecord[], from: string, to: string, options: { startOnly?: boolean } = {}) {
  const occurrences = events.flatMap((event) => {
    if (options.startOnly) {
      return [toOccurrence(event, event.date)]
    }

    return listEventDatesInRange(event, from, to).map((date) => toOccurrence(event, date))
  })
  const completions = readCompletions(occurrences)
  const notifications = readNotifications(occurrences)

  return occurrences
    .map((item) => {
      const completionKey = `${item.id}:${item.occurrenceDate}`
      const notificationKey = `${item.id}:${item.occurrenceDate}:${item.reminderAt}`
      const completedAt = completions.get(completionKey) ?? ''

      return {
        ...item,
        completed: Boolean(completedAt),
        completedAt,
        notified: notifications.has(notificationKey),
      }
    })
    .sort(compareCalendarOccurrences)
}

function listEventDatesInRange(event: CalendarEventRecord, from: string, to: string) {
  if (to < event.date) {
    return []
  }

  const rangeFrom = from > event.date ? from : event.date

  if (event.repeatType === 'none') {
    return event.date >= rangeFrom && event.date <= to ? [event.date] : []
  }

  const result: string[] = []
  let cursor = parseDateOnly(event.date)
  let occurrenceIndex = 1

  while (formatDateOnly(cursor) <= to) {
    const date = formatDateOnly(cursor)

    if (isPastRepeatEnd(event, date, occurrenceIndex)) {
      break
    }

    if (date >= rangeFrom) {
      result.push(date)
    }

    occurrenceIndex += 1
    cursor = getNextOccurrenceDate(event, cursor)
  }

  return result
}

function isPastRepeatEnd(event: CalendarEventRecord, date: string, occurrenceIndex: number) {
  if (event.repeatEndType === 'date') {
    return Boolean(event.repeatEndDate) && date > event.repeatEndDate
  }

  if (event.repeatEndType === 'count') {
    return event.repeatCount > 0 && occurrenceIndex > event.repeatCount
  }

  return false
}

function getNextOccurrenceDate(event: CalendarEventRecord, current: Date) {
  const next = new Date(current)

  if (event.repeatType === 'daily') {
    next.setDate(next.getDate() + 1)
    return next
  }

  if (event.repeatType === 'weekly') {
    next.setDate(next.getDate() + 7)
    return next
  }

  const startDay = Number(event.date.slice(8, 10))
  next.setMonth(next.getMonth() + 1, 1)

  while (true) {
    const daysInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()

    if (startDay <= daysInMonth) {
      next.setDate(startDay)
      return next
    }

    next.setMonth(next.getMonth() + 1, 1)
  }
}

function toOccurrence(event: CalendarEventRecord, occurrenceDate: string): CalendarEventOccurrence {
  return {
    ...event,
    occurrenceDate,
    completed: false,
    completedAt: '',
    reminderAt: buildReminderAt(event, occurrenceDate),
    notified: false,
  }
}

function buildReminderAt(event: CalendarEventRecord, occurrenceDate: string) {
  if (!event.reminderEnabled) {
    return ''
  }

  const baseTime = event.isAllDay ? '06:00' : event.startTime

  if (!baseTime) {
    return ''
  }

  const base = parseDateTime(occurrenceDate, baseTime)
  base.setMinutes(base.getMinutes() - getReminderOffsetMinutes(event))

  return base.toISOString()
}

function getReminderOffsetMinutes(event: CalendarEventRecord) {
  if (event.reminderType === 'before_5m') {
    return 5
  }

  if (event.reminderType === 'before_10m') {
    return 10
  }

  if (event.reminderType === 'before_30m') {
    return 30
  }

  if (event.reminderType === 'before_1h') {
    return 60
  }

  if (event.reminderType === 'custom') {
    return event.reminderCustomHours * 60 + event.reminderCustomMinutes
  }

  return 0
}

function readCompletions(occurrences: CalendarEventOccurrence[]) {
  if (occurrences.length === 0) {
    return new Map<string, string>()
  }

  const db = getDatabase()
  const conditions = occurrences.map(() => '(event_id = ? AND occurrence_date = ?)').join(' OR ')
  const params = occurrences.flatMap((item) => [item.id, item.occurrenceDate])
  const rows = db.prepare(`
      SELECT event_id, occurrence_date, completed_at
      FROM calendar_event_completions
      WHERE ${conditions}
    `).all(...params) as CompletionRow[]

  return new Map(rows.map((row) => [`${row.event_id}:${row.occurrence_date}`, row.completed_at]))
}

function readNotifications(occurrences: CalendarEventOccurrence[]) {
  const targets = occurrences.filter((item) => item.reminderAt)

  if (targets.length === 0) {
    return new Set<string>()
  }

  const db = getDatabase()
  const conditions = targets.map(() => '(event_id = ? AND occurrence_date = ? AND reminder_at = ?)').join(' OR ')
  const params = targets.flatMap((item) => [item.id, item.occurrenceDate, item.reminderAt])
  const rows = db.prepare(`
      SELECT event_id, occurrence_date, reminder_at
      FROM calendar_event_notifications
      WHERE ${conditions}
    `).all(...params) as NotificationRow[]

  return new Set(rows.map((row) => `${row.event_id}:${row.occurrence_date}:${row.reminder_at}`))
}

function toCalendarEventParams(id: string, input: CalendarEventInput, createdAt: string, updatedAt: string) {
  return {
    id,
    title: input.title,
    tag: input.tag,
    date: input.date,
    is_all_day: input.isAllDay ? 1 : 0,
    start_time: input.startTime,
    end_time: input.endTime,
    repeat_type: input.repeatType,
    repeat_end_type: input.repeatEndType,
    repeat_end_date: input.repeatEndDate,
    repeat_count: input.repeatCount,
    reminder_enabled: input.reminderEnabled ? 1 : 0,
    reminder_type: input.reminderType,
    reminder_custom_hours: input.reminderCustomHours,
    reminder_custom_minutes: input.reminderCustomMinutes,
    note: input.note,
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

function mapCalendarEventRow(row: CalendarEventRow): CalendarEventRecord {
  return {
    id: row.id,
    title: row.title,
    tag: row.tag,
    date: row.date,
    isAllDay: row.is_all_day === 1,
    startTime: row.start_time,
    endTime: row.end_time,
    repeatType: row.repeat_type,
    repeatEndType: row.repeat_end_type,
    repeatEndDate: row.repeat_end_date,
    repeatCount: row.repeat_count,
    reminderEnabled: row.reminder_enabled === 1,
    reminderType: row.reminder_type,
    reminderCustomHours: row.reminder_custom_hours,
    reminderCustomMinutes: row.reminder_custom_minutes,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function compareCalendarOccurrences(a: CalendarEventOccurrence, b: CalendarEventOccurrence) {
  if (a.occurrenceDate !== b.occurrenceDate) {
    return a.occurrenceDate.localeCompare(b.occurrenceDate)
  }

  if (a.isAllDay !== b.isAllDay) {
    return a.isAllDay ? -1 : 1
  }

  if (a.completed !== b.completed) {
    return a.completed ? 1 : -1
  }

  return (a.startTime || '99:99').localeCompare(b.startTime || '99:99') || a.createdAt.localeCompare(b.createdAt)
}

function compareSearchOccurrences(a: CalendarEventOccurrence, b: CalendarEventOccurrence) {
  const today = formatDateOnly(new Date())
  const distanceA = Math.abs(parseDateOnly(a.occurrenceDate).getTime() - parseDateOnly(today).getTime())
  const distanceB = Math.abs(parseDateOnly(b.occurrenceDate).getTime() - parseDateOnly(today).getTime())

  return distanceA - distanceB || compareCalendarOccurrences(a, b)
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map(Number)

  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1)
}

function parseDateTime(date: string, time: string) {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)

  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0, 0, 0)
}

function formatDateOnly(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}
