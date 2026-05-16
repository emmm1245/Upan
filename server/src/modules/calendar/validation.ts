// 这个文件用于清洗和校验日历模块的日程输入。
export type CalendarRepeatType = 'none' | 'daily' | 'weekly' | 'monthly'
export type CalendarRepeatEndType = 'never' | 'date' | 'count'
export type CalendarReminderType = 'at_start' | 'before_5m' | 'before_10m' | 'before_30m' | 'before_1h' | 'custom'

export type CalendarEventInput = {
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

export type CalendarRangeQuery = {
  from: string
  to: string
}

export type CalendarSearchQuery = {
  keyword: string
}

export type CalendarCompletionInput = {
  completed: boolean
}

export type CalendarNotificationInput = {
  eventId: string
  occurrenceDate: string
  reminderAt: string
}

export function normalizeCalendarEventInput(input: unknown): CalendarEventInput {
  if (!isRecord(input)) {
    throw new Error('日程数据格式不正确。')
  }

  const isAllDay = Boolean(input.isAllDay)
  const startTime = isAllDay ? '' : readRequiredTime(input.startTime, '开始时间不能为空。')
  const endTime = isAllDay ? '' : readOptionalTime(input.endTime)
  const repeatType = normalizeRepeatType(input.repeatType)
  const repeatEndType = repeatType === 'none' ? 'never' : normalizeRepeatEndType(input.repeatEndType)
  const repeatEndDate = repeatEndType === 'date' ? readRequiredDate(input.repeatEndDate, '结束重复日期不能为空。') : ''
  const repeatCount = repeatEndType === 'count' ? readPositiveInteger(input.repeatCount, '重复次数必须大于 0。') : 0
  const reminderType = normalizeReminderType(input.reminderType)
  const reminderCustomHours = reminderType === 'custom' ? readNonNegativeInteger(input.reminderCustomHours, '自定义提前小时不能小于 0。') : 0
  const reminderCustomMinutes = reminderType === 'custom' ? readNonNegativeInteger(input.reminderCustomMinutes, '自定义提前分钟不能小于 0。') : 0

  if (endTime && startTime && endTime < startTime) {
    throw new Error('结束时间不能早于开始时间。')
  }

  if (repeatEndType === 'date' && repeatEndDate < readRequiredDate(input.date, '日期不能为空。')) {
    throw new Error('结束重复日期不能早于开始日期。')
  }

  if (reminderType === 'custom' && reminderCustomHours === 0 && reminderCustomMinutes === 0) {
    throw new Error('自定义提醒至少填写小时或分钟。')
  }

  return {
    title: readRequiredString(input.title, '日程标题不能为空。'),
    tag: normalizeCalendarTag(input.tag),
    date: readRequiredDate(input.date, '日期不能为空。'),
    isAllDay,
    startTime,
    endTime,
    repeatType,
    repeatEndType,
    repeatEndDate,
    repeatCount,
    reminderEnabled: Boolean(input.reminderEnabled),
    reminderType,
    reminderCustomHours,
    reminderCustomMinutes,
    note: readOptionalString(input.note),
  }
}

export function normalizeCalendarRangeQuery(input: unknown): CalendarRangeQuery {
  const record = isRecord(input) ? input : {}

  return {
    from: readRequiredDate(record.from, '开始日期不能为空。'),
    to: readRequiredDate(record.to, '结束日期不能为空。'),
  }
}

export function normalizeCalendarSearchQuery(input: unknown): CalendarSearchQuery {
  const record = isRecord(input) ? input : {}

  return {
    keyword: readOptionalString(record.q ?? record.keyword).trim(),
  }
}

export function normalizeCalendarCompletionInput(input: unknown): CalendarCompletionInput {
  if (!isRecord(input)) {
    throw new Error('完成状态数据格式不正确。')
  }

  return {
    completed: Boolean(input.completed),
  }
}

export function normalizeCalendarNotificationInput(input: unknown): CalendarNotificationInput {
  if (!isRecord(input)) {
    throw new Error('提醒标记数据格式不正确。')
  }

  return {
    eventId: readRequiredString(input.eventId, '日程 id 不能为空。'),
    occurrenceDate: readRequiredDate(input.occurrenceDate, '提醒日期不能为空。'),
    reminderAt: readRequiredDateTime(input.reminderAt, '提醒时间不能为空。'),
  }
}

export function readDateParam(value: unknown, message: string) {
  return readRequiredDate(value, message)
}

function normalizeCalendarTag(value: unknown) {
  const tag = readOptionalString(value)

  return tag || '日程'
}

function normalizeRepeatType(value: unknown): CalendarRepeatType {
  return value === 'daily' || value === 'weekly' || value === 'monthly' ? value : 'none'
}

function normalizeRepeatEndType(value: unknown): CalendarRepeatEndType {
  return value === 'date' || value === 'count' ? value : 'never'
}

function normalizeReminderType(value: unknown): CalendarReminderType {
  if (value === 'before_5m' || value === 'before_10m' || value === 'before_30m' || value === 'before_1h' || value === 'custom') {
    return value
  }

  return 'at_start'
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(message)
  }

  return value.trim()
}

function readOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function readRequiredDate(value: unknown, message: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(`${value}T00:00:00`).getTime())) {
    throw new Error(message)
  }

  return value
}

function readRequiredDateTime(value: unknown, message: string) {
  if (typeof value !== 'string' || Number.isNaN(new Date(value).getTime())) {
    throw new Error(message)
  }

  return value
}

function readRequiredTime(value: unknown, message: string) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error(message)
  }

  return value
}

function readOptionalTime(value: unknown) {
  if (value === '' || value === null || value === undefined) {
    return ''
  }

  return readRequiredTime(value, '时间格式不正确。')
}

function readPositiveInteger(value: unknown, message: string) {
  const parsed = Number(value)

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(message)
  }

  return parsed
}

function readNonNegativeInteger(value: unknown, message: string) {
  const parsed = Number(value ?? 0)

  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(message)
  }

  return parsed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
