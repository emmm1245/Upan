<!-- 这个文件用于统一渲染模块页面的占位内容。 -->
<template>
  <section class="module-view">
    <div class="placeholder-panel">
      <n-space vertical :size="12">
        <n-h1>{{ moduleLabel }}</n-h1>
        <n-text depth="3">当前标签：{{ currentTabLabel }}</n-text>
        <n-text depth="3">{{ description }}</n-text>
      </n-space>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { NH1, NSpace, NText } from 'naive-ui'

import { findTabByKey, getDefaultTabKey, type StudyModule } from '../../app/config/modules'

const props = defineProps<{
  description: string
  module: StudyModule
}>()

const route = useRoute()

const currentTabLabel = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : getDefaultTabKey(props.module)
  const currentTab = findTabByKey(props.module, tabKey)

  return currentTab?.label ?? '未选择'
})

const moduleLabel = computed(() => props.module.label)
</script>

<style scoped>
.module-view {
  display: flex;
  flex-direction: column;
}

.placeholder-panel {
  max-width: 960px;
  padding: 28px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

@media (max-width: 768px) {
  .placeholder-panel {
    padding: 20px;
    border-radius: 16px;
  }
}
</style>
