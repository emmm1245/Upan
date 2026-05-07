<!-- 这个文件用于渲染英语模块总览页和真实统计入口。 -->
<template>
  <section class="english-page">
    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <div v-if="loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <module-overview-entries v-else :entries="entries" :columns="2" @enter="handleEnter" />
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue'
import { NAlert, NSpin } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchEnglishOverviewStats, type EnglishOverviewStats } from '../../app/api/english'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import ModuleOverviewEntries from '../../components/ModuleOverviewEntries.vue'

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

onActivated(() => {
  void refreshStats()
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

async function refreshStats() {
  try {
    stats.value = await fetchEnglishOverviewStats()
  } catch {}
}

function handleEnter(path: string) {
  void router.push(path)
}

</script>

<style scoped>
.english-page {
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
