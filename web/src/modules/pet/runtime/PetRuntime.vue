<!-- 这个文件在主应用中承接智能伙伴事件，并转发给独立智能伙伴窗口。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'

import { useHighFrequencyWordReminderAdapter } from '../adapters/high-frequency-word-reminder-adapter'
import { useHourlyReminderAdapter } from '../adapters/hourly-reminder-adapter'
import { usePetSettingsStore } from '../settings/pet-settings-store'
import { createPetController } from './pet-controller'
import { onPetEvent } from './pet-event-bus'

const controller = createPetController()
const petSettingsStore = usePetSettingsStore()
const removeListener = onPetEvent(controller.dispatch)
useHourlyReminderAdapter()
useHighFrequencyWordReminderAdapter()

onMounted(() => {
  if (petSettingsStore.desktopPetEnabled) {
    void window.upanDesktop?.openPetWindow?.()
  }
})

watch(
  () => [
    controller.animation.value,
    controller.bubbleText.value,
    controller.bubbleTtlMs.value,
  ] as const,
  ([animation, bubbleText, bubbleTtlMs]) => {
    void window.upanDesktop?.sendPetSnapshot?.({ animation, bubbleText, bubbleTtlMs })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  removeListener()
})
</script>
