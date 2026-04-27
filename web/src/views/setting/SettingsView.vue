<!-- 这个文件负责按当前标签渲染 AI 管理模块的页面内容。 -->
<template>
  <component :is="currentView" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import SettingsAiApiBindingsView from './SettingsApiBindingsView.vue'
import SettingsAiFeaturesView from './SettingsAiFeaturesView.vue'
import SettingsAiMcpView from './SettingsMcpView.vue'
import SettingsAiTemplatesView from './SettingsAiTemplatesView.vue'

const route = useRoute()
const aiModule = studyModules.find((module) => module.key === 'settings')!

const currentView = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : aiModule.tabs[0]?.key

  if (tabKey === 'features') {
    return SettingsAiFeaturesView
  }

  if (tabKey === 'api-bindings') {
    return SettingsAiApiBindingsView
  }

  if (tabKey === 'mcp') {
    return SettingsAiMcpView
  }

  return SettingsAiTemplatesView
})
</script>
