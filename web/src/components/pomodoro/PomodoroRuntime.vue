<!-- 这个文件用于在应用级持续驱动番茄钟计时、音效和系统通知。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useMessage } from 'naive-ui'

import { getDesktopBridge } from '../../app/config/desktop'
import { usePomodoroStore, type PomodoroAlert } from '../../app/store/pomodoro'
import { playPomodoroSound } from '../../app/utils/pomodoro-sound'

const pomodoroStore = usePomodoroStore()
const message = useMessage()
let timerId: number | undefined
let phaseTimeoutId: number | undefined

onMounted(() => {
  pomodoroStore.refresh()
  timerId = window.setInterval(() => {
    pomodoroStore.refresh()
  }, 1000)
  schedulePhaseEnd()
})

onBeforeUnmount(() => {
  if (timerId) {
    window.clearInterval(timerId)
  }
  clearPhaseTimeout()
})

watch(
  () => [
    pomodoroStore.status,
    pomodoroStore.phase,
    pomodoroStore.currentCycle,
  ] as const,
  () => {
    schedulePhaseEnd()
  },
  { flush: 'sync' },
)

function schedulePhaseEnd() {
  clearPhaseTimeout()

  if (pomodoroStore.status !== 'running') {
    return
  }

  const delay = Math.max(0, pomodoroStore.remainingMs)
  phaseTimeoutId = window.setTimeout(() => {
    const alert = pomodoroStore.completeCurrentPhase()

    if (alert) {
      void handleAlert(alert)
    }
  }, delay)
}

function clearPhaseTimeout() {
  if (phaseTimeoutId !== undefined) {
    window.clearTimeout(phaseTimeoutId)
    phaseTimeoutId = undefined
  }
}

function handleAlert(alert: PomodoroAlert) {
  if (pomodoroStore.settings.soundEnabled) {
    void playPomodoroSound().catch(() => {
      message.info('提示音播放失败。')
    })
  }

  if (pomodoroStore.settings.notificationEnabled) {
    void getDesktopBridge().showNotification({ ...alert, silent: true }).then((result) => {
      if (!result.ok) {
        message.info(result.message || alert.body)
      }
    })
    return
  }

  message.info(alert.body)
}
</script>
