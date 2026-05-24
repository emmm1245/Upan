<!-- 这个文件负责按当前通用模块路由和标签渲染对应页面。 -->
<template>
  <section class="generic-route-host">
    <component :is="currentView" v-bind="currentProps" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'

import { useGenericModulesStore } from '../../app/store/generic-modules'
import GenericBatchRecordView from './GenericBatchRecordView.vue'
import GenericOverviewView from './GenericOverviewView.vue'
import GenericPointSensitivityView from './GenericPointSensitivityView.vue'
import GenericRecordView from './GenericRecordView.vue'
import GenericSummaryView from './GenericSummaryView.vue'
import GenericTagManageView from './GenericTagManageView.vue'

const route = useRoute()
const genericModulesStore = useGenericModulesStore()

onMounted(() => {
  if (!genericModulesStore.loaded) {
    void genericModulesStore.loadModules()
  }
})

const currentView = computed(() => {
  if (route.path.endsWith('/mistakes-book') || route.path.endsWith('/points-book')) {
    return GenericSummaryView
  }

  if (route.path.endsWith('/tags-manage')) {
    return GenericTagManageView
  }

  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : 'overview'

  if (tabKey === 'mistakes' || tabKey === 'points') {
    return GenericRecordView
  }

  if (tabKey === 'batch') {
    return GenericBatchRecordView
  }

  if (tabKey === 'sensitivity') {
    return GenericPointSensitivityView
  }

  return GenericOverviewView
})

const currentProps = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : ''

  if (tabKey === 'mistakes') {
    return { mode: 'mistake' }
  }

  if (tabKey === 'points') {
    return { mode: 'point' }
  }

  return {}
})
</script>

<style scoped>
.generic-route-host {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.generic-route-host :deep(> *) {
  flex: 1;
  min-height: 0;
}
</style>
