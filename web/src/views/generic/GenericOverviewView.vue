<!-- 这个文件用于渲染用户自定义通用模块总览页。 -->
<template>
  <section class="generic-page">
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
import { computed, onMounted, ref, watch } from 'vue'
import { NAlert, NSpin } from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'

import { fetchGenericOverviewStats, type GenericOverviewStats } from '../../app/api/generic-modules'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import ModuleOverviewEntries from '../../components/ModuleOverviewEntries.vue'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const errorMessage = ref('')
const stats = ref<GenericOverviewStats>({
  mistakeCount: 0,
  mistakeUpdatedAt: '',
  pointCount: 0,
  pointUpdatedAt: '',
  tagCount: 0,
  tagUpdatedAt: '',
})

const moduleId = computed(() => String(route.params.moduleId ?? ''))

const entries = computed(() => [
  {
    title: '错题本',
    description: '集中查看你已经录入的错题，支持筛选、查看解析和删除。',
    count: String(stats.value.mistakeCount),
    updatedAt: formatDateTime(stats.value.mistakeUpdatedAt),
    path: `/generic/${moduleId.value}/mistakes-book`,
  },
  {
    title: '知识点',
    description: '集中查看你已经整理的知识点，支持筛选、查看和删除。',
    count: String(stats.value.pointCount),
    updatedAt: formatDateTime(stats.value.pointUpdatedAt),
    path: `/generic/${moduleId.value}/points-book`,
  },
  {
    title: '标签管理',
    description: '新增、删除和整理当前模块的标签。',
    count: String(stats.value.tagCount),
    updatedAt: formatDateTime(stats.value.tagUpdatedAt),
    path: `/generic/${moduleId.value}/tags-manage?tab=overview`,
  },
])

onMounted(() => {
  void loadStats()
})

watch(moduleId, () => {
  void loadStats()
})

async function loadStats() {
  if (!moduleId.value) {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    stats.value = await fetchGenericOverviewStats(moduleId.value)
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取通用模块总览失败。')
  } finally {
    loading.value = false
  }
}

function handleEnter(path: string) {
  void router.push(path)
}
</script>

<style scoped>
.generic-page {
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
