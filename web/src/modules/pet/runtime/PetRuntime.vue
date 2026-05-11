<!-- 这个文件在主应用中承接宠物事件，并转发给独立宠物窗口。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

import { useHourlyReminderAdapter } from '../adapters/hourly-reminder-adapter'
import { createPetController } from './pet-controller'
import { onPetEvent } from './pet-event-bus'

const controller = createPetController()
const removeListener = onPetEvent(controller.dispatch)
useHourlyReminderAdapter()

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
