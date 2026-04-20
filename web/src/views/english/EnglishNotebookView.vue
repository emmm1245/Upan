<!-- 这个文件用于渲染生词本页的前端骨架。 -->
<template>
  <section class="english-page">
    <n-button secondary @click="handleBack">返回总览</n-button>

    <section class="panel filter-panel">
      <div class="filter-grid">
        <n-input v-model:value="keyword" placeholder="搜索生词" clearable @keyup.enter="handleSearch" />
        <n-input v-model:value="date" placeholder="按 YYYY-MM-DD 筛选" clearable @keyup.enter="handleSearch" />
      </div>
      <div class="filter-actions">
        <n-button secondary @click="handleReset">重置</n-button>
        <n-button type="primary" @click="handleSearch">查询</n-button>
      </div>
    </section>

    <section class="panel">
      <header class="panel-header">历史生词</header>
      <div v-if="loading" class="loading-state">
        <n-spin size="small" />
      </div>

      <n-alert v-else-if="errorMessage" type="error" :show-icon="false">
        {{ errorMessage }}
      </n-alert>

      <div v-else class="record-list">
        <article v-for="group in groups" :key="group.date" class="record-group">
          <div class="group-header">
            <h3 class="group-title">{{ group.date }}</h3>
            <span class="group-count">{{ group.items.length }} 条记录</span>
          </div>

          <div class="record-items">
            <div v-for="item in group.items" :key="item.id" class="record-item">
              <div>
                <strong class="record-word">{{ item.word }}</strong>
                <p class="record-translate">{{ item.translate || '暂无词典释义' }}</p>
              </div>
              <span class="record-time">{{ formatTime(item.createdAt) }}</span>
            </div>
          </div>
        </article>

        <div v-if="groups.length === 0" class="empty-state">
          当前筛选条件下没有生词记录。
        </div>
      </div>

      <div class="pagination-wrap">
        <n-pagination
          :page="page"
          :page-size="pageSize"
          :item-count="total"
          show-size-picker
          :page-sizes="[10, 20, 30]"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { NAlert, NButton, NInput, NPagination, NSpin } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchEnglishWords, type EnglishWordGroup } from '../../app/api/english'
import { getErrorMessage } from '../../app/utils/error'

const router = useRouter()
const keyword = ref('')
const date = ref('')
const groups = ref<EnglishWordGroup[]>([])
const loading = ref(false)
const errorMessage = ref('')
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)

onMounted(() => {
  void loadWords()
})

function handleBack() {
  void router.push('/english?tab=overview')
}

function handleSearch() {
  page.value = 1
  void loadWords()
}

function handleReset() {
  keyword.value = ''
  date.value = ''
  page.value = 1
  void loadWords()
}

function handlePageChange(value: number) {
  page.value = value
  void loadWords()
}

function handlePageSizeChange(value: number) {
  pageSize.value = value
  page.value = 1
  void loadWords()
}

async function loadWords() {
  loading.value = true
  errorMessage.value = ''

  try {
    const data = await fetchEnglishWords({
      keyword: keyword.value,
      date: date.value,
      page: page.value,
      pageSize: pageSize.value,
    })

    groups.value = data.groups
    total.value = data.total
    page.value = data.page
    pageSize.value = data.pageSize
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取生词本失败。')
  } finally {
    loading.value = false
  }
}

function formatTime(createdAt: string) {
  return createdAt.slice(11, 16)
}

</script>

<style scoped>
.panel {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.filter-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.filter-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 14px;
}

.panel-header {
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
}

.loading-state,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  color: var(--upan-soft-text);
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.record-group {
  padding: 18px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.group-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.group-count,
.record-time {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.record-items {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
}

.record-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-panel-bg);
}

.record-word {
  font-size: 16px;
  color: var(--upan-strong-text);
}

.record-translate {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.6;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

@media (max-width: 960px) {
  .filter-grid {
    grid-template-columns: 1fr;
  }
}
</style>
