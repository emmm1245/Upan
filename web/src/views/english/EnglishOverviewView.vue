<!-- 这个文件用于渲染英语模块总览页和真实统计入口。 -->
<template>
  <section class="english-page">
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

        <div class="entry-meta">
          <div class="meta-item">
            <span class="meta-label">总数</span>
            <strong class="meta-value">{{ entry.count }}</strong>
          </div>
          <div class="meta-item">
            <span class="meta-label">最近更新</span>
            <strong class="meta-value">{{ entry.updatedAt }}</strong>
          </div>
        </div>

        <n-button type="primary" secondary @click="handleEnter(entry.path)">
          进入{{ entry.title }}
        </n-button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NSpin } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchEnglishOverviewStats, type EnglishOverviewStats } from '../../app/api/english'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'

const router = useRouter()
const loading = ref(false)
const errorMessage = ref('')
const stats = ref<EnglishOverviewStats>({
  wordCount: 0,
  wordUpdatedAt: '',
  articleCount: 0,
  articleUpdatedAt: '',
})

const entries = computed(() => [
  {
    title: '生词本',
    description: '按日期查看你记录下来的所有生词。',
    count: String(stats.value.wordCount),
    updatedAt: formatDateTime(stats.value.wordUpdatedAt),
    path: '/english/notebook?tab=overview',
  },
  {
    title: '文章集',
    description: '集中查看你手动收藏的 AI 双语文章。',
    count: String(stats.value.articleCount),
    updatedAt: formatDateTime(stats.value.articleUpdatedAt),
    path: '/english/articles?tab=overview',
  },
])

onMounted(() => {
  void loadStats()
})

async function loadStats() {
  loading.value = true
  errorMessage.value = ''

  try {
    stats.value = await fetchEnglishOverviewStats()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取总览统计失败。')
  } finally {
    loading.value = false
  }
}

function handleEnter(path: string) {
  void router.push(path)
}

</script>

<style scoped>
.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}

.entry-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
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

.entry-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.meta-item {
  padding: 14px 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.meta-label {
  display: block;
  font-size: 12px;
  color: var(--upan-soft-text);
}

.meta-value {
  display: block;
  margin-top: 6px;
  font-size: 16px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

@media (max-width: 960px) {
  .entry-grid {
    grid-template-columns: 1fr;
  }
}
</style>
