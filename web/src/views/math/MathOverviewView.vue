<!-- 这个文件用于渲染数学模块总览页并提供各种入口。 -->
<template>
  <section class="math-page">

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <div v-if="loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <module-overview-entries v-else :entries="entries" @enter="handleEnter" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue'
import { NAlert, NSpin } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchMathOverviewStats, type MathOverviewStats } from '../../app/api/math'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import ModuleOverviewEntries from '../../components/ModuleOverviewEntries.vue'

const router = useRouter()
const loading = ref(false)
const errorMessage = ref('')
const stats = ref<MathOverviewStats>({
  mistakeCount: 0,
  mistakeUpdatedAt: '',
  pointCount: 0,
  pointUpdatedAt: '',
  favoriteCount: 0,
  tagCount: 0,
  tagUpdatedAt: '',
})

const entries = computed(() => [
  {
    title: '错题本',
    description: '集中查看你已经录入的数学错题，支持筛选、查看解析和删除。',
    count: String(stats.value.mistakeCount),
    updatedAt: formatDateTime(stats.value.mistakeUpdatedAt),
    path: '/math/mistakes-book',
  },
  {
    title: '知识点',
    description: '集中查看你已经整理的知识点，支持筛选、查看和删除。',
    count: String(stats.value.pointCount),
    updatedAt: formatDateTime(stats.value.pointUpdatedAt),
    path: '/math/points-book',
  },
  {
    title: '标签管理',
    description: '新增、删除和整理数学标签。预设标签也可以直接删除。',
    count: String(stats.value.tagCount),
    updatedAt: formatDateTime(stats.value.tagUpdatedAt),
    path: '/math/tags-manage?tab=overview',
  },
])

onMounted(() => {
  void loadStats()
})

onActivated(() => {
  void refreshStats()
})

async function loadStats() {
  loading.value = true
  errorMessage.value = ''

  try {
    stats.value = await fetchMathOverviewStats()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取数学总览失败。')
  } finally {
    loading.value = false
  }
}

async function refreshStats() {
  try {
    stats.value = await fetchMathOverviewStats()
  } catch {}
}

function handleEnter(path: string) {
  void router.push(path)
}

</script>

<style scoped>
.math-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}

</style>
