<!-- 这个文件用于在应用级持续驱动番茄钟计时、音效和系统通知。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useMessage } from 'naive-ui'

import { getDesktopBridge } from '../../app/config/desktop'
import { usePomodoroStore, type PomodoroAlert } from '../../app/store/pomodoro'
import { playPomodoroSound } from '../../app/utils/pomodoro-sound'

const pomodoroStore = usePomodoroStore()
const message = useMessage()
let timerId: number | undefined
let completingPhase = false

onMounted(() => {
  tick()
  timerId = window.setInterval(() => {
    tick()
  }, 1000)
})

onBeforeUnmount(() => {
  if (timerId) {
    window.clearInterval(timerId)
  }
})

function tick() {
  pomodoroStore.refresh()

  if (pomodoroStore.status === 'running' && pomodoroStore.remainingMs <= 0 && !completingPhase) {
    completingPhase = true
    let alert: PomodoroAlert | null = null

    try {
      alert = pomodoroStore.completeCurrentPhase()
    } finally {
      completingPhase = false
    }

    if (alert) {
      void handleAlert(alert)
    }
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
