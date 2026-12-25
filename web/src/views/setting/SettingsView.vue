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
import SettingsGlobalView from './SettingsGlobalView.vue'
import SettingsDeveloperView from './SettingsDeveloperView.vue'

const route = useRoute()
const settingModule = studyModules.find((module) => module.key === 'setting')!

const currentView = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : settingModule.tabs[0]?.key

  if (tabKey === 'features') {
    return SettingsAiFeaturesView
  }

  if (tabKey === 'api-bindings') {
    return SettingsAiApiBindingsView
  }

  if (tabKey === 'mcp') {
    return SettingsAiMcpView
  }

  if (tabKey === 'global') {
    return SettingsGlobalView
  }

  if (tabKey === 'developer' && window.upanDesktop?.isDevelopment) {
    return SettingsDeveloperView
  }

  return SettingsAiTemplatesView
})
</script>
