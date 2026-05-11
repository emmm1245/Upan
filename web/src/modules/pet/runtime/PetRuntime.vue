<!-- 这个文件在主应用中承接宠物事件，并转发给独立宠物窗口。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'

import { useHourlyReminderAdapter } from '../adapters/hourly-reminder-adapter'
import { usePetSettingsStore } from '../settings/pet-settings-store'
import { createPetController } from './pet-controller'
import { onPetEvent } from './pet-event-bus'

const controller = createPetController()
const petSettingsStore = usePetSettingsStore()
const removeListener = onPetEvent(controller.dispatch)
useHourlyReminderAdapter()

onMounted(() => {
  if (petSettingsStore.desktopPetEnabled) {
    void window.upanDesktop?.openPetWindow?.()
  }
})

watch(
  () => [controller.animation.value, controller.bubbleText.value] as const,
  ([animation, bubbleText]) => {
    void window.upanDesktop?.sendPetSnapshot?.({ animation, bubbleText })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  removeListener()
})
</script>
