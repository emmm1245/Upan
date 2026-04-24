<!-- 这个文件负责按当前标签渲染 AI 管理模块的页面内容。 -->
<template>
  <component :is="currentView" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import AiApiBindingsView from './AiApiBindingsView.vue'
import AiFeaturesView from './AiFeaturesView.vue'
import AiMcpView from './AiMcpView.vue'
import AiTemplatesView from './AiTemplatesView.vue'

const route = useRoute()
const aiModule = studyModules.find((module) => module.key === 'ai')!

const currentView = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : aiModule.tabs[0]?.key

  if (tabKey === 'features') {
    return AiFeaturesView
  }

  if (tabKey === 'api-bindings') {
    return AiApiBindingsView
  }

  if (tabKey === 'mcp') {
    return AiMcpView
  }

  return AiTemplatesView
})
</script>
