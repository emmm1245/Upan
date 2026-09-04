<!-- 这个文件用于在应用运行期间定时触发墨墨生词自动同步。 -->
<template>
  <span hidden />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

import { useEnglishMaimemoSyncStore } from '../../app/store/english-maimemo-sync'

const CHECK_INTERVAL_MS = 10 * 60 * 1000
const syncStore = useEnglishMaimemoSyncStore()
let timerId: number | undefined

onMounted(() => {
  void initialize()
  timerId = window.setInterval(() => {
    void runIfDue()
  }, CHECK_INTERVAL_MS)
})

onBeforeUnmount(() => {
  if (timerId) {
    window.clearInterval(timerId)
  }
})

async function initialize() {
  try {
    await syncStore.refreshStatus()
    await syncStore.checkAndRunAutoSync()
  } catch {
    // 自动同步保持静默，并在下个检查周期重试。
  }
}

async function runIfDue() {
  try {
    await syncStore.checkAndRunAutoSync()
  } catch {
    // 自动同步保持静默，并在下个检查周期重试。
  }
}
</script>
