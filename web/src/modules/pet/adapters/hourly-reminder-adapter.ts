// 这个文件把准点提醒设置转换为智能伙伴气泡事件。
import { onBeforeUnmount, watch } from 'vue'

import { emitPetEvent } from '../runtime/pet-event-bus'
import { usePetSettingsStore } from '../settings/pet-settings-store'

const CHECK_INTERVAL_MS = 15_000
const BUBBLE_TTL_MS = 5_000

export function useHourlyReminderAdapter() {
  const settingsStore = usePetSettingsStore()
  let lastTriggeredHourKey = ''

  function emitHourlyReminder(now = new Date()) {
    emitPetEvent({
      source: 'pet',
      kind: 'message',
      bubbleText: `${now.getHours()}点到了~`,
      ttlMs: BUBBLE_TTL_MS,
    })
  }

  function checkHourlyReminder() {
    if (!settingsStore.hourlyReminderEnabled) {
      return
    }

    const now = new Date()

    if (now.getMinutes() !== 0) {
      return
    }

    const hourKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}`

    if (hourKey === lastTriggeredHourKey) {
      return
    }

    lastTriggeredHourKey = hourKey
    emitHourlyReminder(now)
  }

  checkHourlyReminder()
  const timer = window.setInterval(checkHourlyReminder, CHECK_INTERVAL_MS)
  const stopWatch = watch(
    () => settingsStore.hourlyReminderEnabled,
    (enabled, previousEnabled) => {
      if (enabled && previousEnabled === false) {
        emitHourlyReminder()
      }
    },
  )

  onBeforeUnmount(() => {
    window.clearInterval(timer)
    stopWatch()
  })
}
