<!-- 这个文件用于渲染数学模块总览页并提供各种入口。 -->
<template>
  <section class="math-page">

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <div v-if="loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <div v-else class="entry-grid">
      <article v-for="entry in entries" :key="entry.title" class="entry-card">
        <div class="entry-copy">
          <h3 class="entry-title">{{ entry.title }}</h3>
          <p class="entry-description">{{ entry.description }}</p>
        </div>

        <n-grid cols="2" :x-gap="14" class="entry-meta">
          <n-gi>
            <div class="meta-item">
              <n-statistic label="总数" :value="entry.count" />
            </div>
          </n-gi>
          <n-gi>
            <div class="meta-item">
              <n-statistic label="最近更新" :value="entry.updatedAt" />
            </div>
          </n-gi>
        </n-grid>

        <n-button type="primary" secondary @click="handleEnter(entry.path)">
          进入{{ entry.title }}
        </n-button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NGi, NGrid, NSpin, NStatistic } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchMathOverviewStats, type MathOverviewStats } from '../../app/api/math'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'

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

.entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.entry-card {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 24px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.entry-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.entry-description {
  margin: 12px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.meta-item {
  padding: 14px 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.entry-meta :deep(.n-statistic) {
  --n-label-font-size: 12px;
  --n-value-font-size: 16px;
}

@media (max-width: 960px) {
  .entry-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .entry-grid {
    grid-template-columns: 1fr;
  }
}
</style>
