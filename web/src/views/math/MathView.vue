<!-- 这个文件负责按当前数学模块路由和标签渲染对应页面。 -->
<template>
  <section class="math-route-host">
    <KeepAlive>
      <component :is="currentView" />
    </KeepAlive>
  </section>
</template>

<script setup lang="ts">
import { computed, KeepAlive } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import MathMistakeRecordView from './MathMistakeRecordView.vue'
import MathBatchRecordView from './MathBatchRecordView.vue'
import MathOverviewView from './MathOverviewView.vue'
import MathPointRecordView from './MathPointRecordView.vue'
import MathPointSensitivityView from './MathPointSensitivityView.vue'
import MathPracticeView from './MathPracticeView.vue'
import MathSolverView from './MathSolverView.vue'
import MathSummaryView from './MathSummaryView.vue'
import MathTagManageView from './MathTagManageView.vue'

const route = useRoute()
const mathModule = studyModules.find((module) => module.key === 'math')!

const currentView = computed(() => {
  if (
    route.path === '/math/mistakes-book'
    || route.path === '/math/points-book'
  ) {
    return MathSummaryView
  }

  if (route.path === '/math/tags-manage') {
    return MathTagManageView
  }

  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : mathModule.tabs[0]?.key

  if (tabKey === 'mistakes') {
    return MathMistakeRecordView
  }

  if (tabKey === 'points') {
    return MathPointRecordView
  }

  if (tabKey === 'batch') {
    return MathBatchRecordView
  }

  if (tabKey === 'practice') {
    return MathPracticeView
  }

  if (tabKey === 'sensitivity') {
    return MathPointSensitivityView
  }

  if (tabKey === 'solver') {
    return MathSolverView
  }

  return MathOverviewView
})
</script>

<style scoped>
.math-route-host {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.math-route-host :deep(> *) {
  flex: 1;
  min-height: 0;
}
</style>
