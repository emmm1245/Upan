<!-- 这个文件负责按当前番茄钟模块标签渲染对应页面。 -->
<template>
  <KeepAlive>
    <component :is="currentView" />
  </KeepAlive>
</template>

<script setup lang="ts">
import { computed, KeepAlive } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import PomodoroRecordsView from './PomodoroRecordsView.vue'
import PomodoroTimerView from './PomodoroTimerView.vue'

const route = useRoute()
const pomodoroModule = studyModules.find((module) => module.key === 'pomodoro')!

const currentView = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : pomodoroModule.tabs[0]?.key

  if (tabKey === 'records') {
    return PomodoroRecordsView
  }

  return PomodoroTimerView
})
</script>
