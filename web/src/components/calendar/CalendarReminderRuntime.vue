<!-- 这个文件用于在应用级持续扫描日历提醒并触发 Windows 通知。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useMessage } from 'naive-ui'

import {
  fetchDueCalendarReminders,
  markCalendarReminderNotified,
  type CalendarEventOccurrence,
} from '../../app/api/calendar'
import { getDesktopBridge } from '../../app/config/desktop'

const message = useMessage()
let timerId: number | undefined
let checking = false

onMounted(() => {
  void checkReminders()
  timerId = window.setInterval(() => {
    void checkReminders()
  }, 30_000)
})

onBeforeUnmount(() => {
  if (timerId) {
    window.clearInterval(timerId)
  }
})

async function checkReminders() {
  if (checking) {
    return
  }

  checking = true

  try {
    const items = await fetchDueCalendarReminders()

    for (const item of items) {
      await notifyCalendarEvent(item)
    }
  } catch {
    // 提醒运行时保持静默，避免网络或后端临时不可用时反复打扰。
  } finally {
    checking = false
  }
}

async function notifyCalendarEvent(item: CalendarEventOccurrence) {
  const body = buildNotificationBody(item)
  const result = await getDesktopBridge().showNotification({
    title: item.title,
    body,
    silent: false,
  })

  await markCalendarReminderNotified({
    eventId: item.id,
    occurrenceDate: item.occurrenceDate,
    reminderAt: item.reminderAt,
  })

  if (!result.ok) {
    message.info(result.message || body)
  }
}

function buildNotificationBody(item: CalendarEventOccurrence) {
  const parts = [
    formatDate(item.occurrenceDate),
    item.isAllDay ? '全天日程' : formatTimeRange(item),
    summarizeNote(item.note),
  ].filter(Boolean)

  return parts.join(' · ')
}

function formatDate(date: string) {
  const parsed = parseDateOnly(date)

  return `${parsed.getMonth() + 1}月${parsed.getDate()}日`
}

function formatTimeRange(item: CalendarEventOccurrence) {
  if (item.endTime) {
    return `${item.startTime} - ${item.endTime}`
  }

  return item.startTime
}

function summarizeNote(note: string) {
  const trimmed = note.trim()

  if (!trimmed) {
    return ''
  }

  return trimmed.length > 36 ? `${trimmed.slice(0, 36)}...` : trimmed
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map(Number)

  return new Date(year, month - 1, day)
}
</script>
