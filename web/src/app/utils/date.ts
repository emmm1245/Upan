// 这个文件用于统一处理页面里常见的日期时间格式化与转换。
const EMPTY_DATE = '--'

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function formatDate(date: Date, includeTime: boolean) {
  const year = date.getFullYear()
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())

  if (includeTime) {
    const hours = pad(date.getHours())
    const minutes = pad(date.getMinutes())
    return `${year}-${month}-${day} ${hours}:${minutes}`
  }

  return `${year}-${month}-${day}`
}

export function formatDateTime(value: string | number | Date | null | undefined) {
  if (!value) {
    return EMPTY_DATE
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return EMPTY_DATE
  }

  return formatDate(date, true)
}

export function formatDateOnly(value: string | number | Date | null | undefined) {
  if (!value) {
    return EMPTY_DATE
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return EMPTY_DATE
  }

  return formatDate(date, false)
}

export function toIsoDateTime(value: number | null) {
  const nextValue = typeof value === 'number' ? value : Date.now()

  return new Date(nextValue).toISOString()
}

export function formatDisplayDateTime(value: number | null) {
  return formatDateTime(toIsoDateTime(value))
}
