<!-- 这个文件用于渲染文章集页并接入真实数据。 -->
<template>
  <section class="english-page">
    <n-button secondary @click="handleBack">返回总览</n-button>

    <section class="panel filter-panel">
      <div class="filter-grid">
        <n-input v-model:value="keyword" placeholder="搜索主题或关键词" clearable @keyup.enter="handleSearch" />
        <n-input v-model:value="date" placeholder="按 YYYY-MM-DD 筛选" clearable @keyup.enter="handleSearch" />
      </div>
      <div class="filter-settings">
        <div class="setting-copy">
          <label class="setting-label">加粗文中生词</label>
          <p class="setting-tip">这里的设置会同步影响文章详情页和生成后的阅读页。</p>
        </div>
        <n-switch v-model:value="highlightWords" />
      </div>
      <div class="filter-actions">
        <n-button secondary @click="handleReset">重置</n-button>
        <n-button type="primary" @click="handleSearch">查询</n-button>
      </div>
    </section>

    <section class="panel">
      <header class="panel-header">已收藏文章</header>

      <div v-if="loading" class="loading-state">
        <n-spin size="small" />
      </div>

      <n-alert v-else-if="errorMessage" type="error" class="error-alert">
        {{ errorMessage }}
      </n-alert>

      <div v-else class="collection-list">
        <article v-for="group in groups" :key="group.date" class="collection-group">
          <div class="group-header">
            <h3 class="group-title">{{ group.date }}</h3>
            <span class="group-count">{{ group.items.length }} 篇文章</span>
          </div>

          <div class="card-grid">
            <button
              v-for="article in group.items"
              :key="article.id"
              type="button"
              class="article-card"
              @click="handleOpen(article.id)"
            >
              <div class="card-meta">
                <span>{{ formatTime(article.createdAt) }}</span>
                <span>{{ article.wordCount }} 词</span>
              </div>
              <h4 class="card-title">{{ getArticleTitle(article.topic) }}</h4>
              <p class="card-excerpt">{{ toExcerpt(article.englishContent) }}</p>
            </button>
          </div>
        </article>

        <div v-if="groups.length === 0" class="empty-state">
          当前筛选条件下没有收藏文章。
        </div>
      </div>

      <div class="pagination-wrap">
        <n-pagination
          :page="page"
          :page-size="pageSize"
          :item-count="total"
          show-size-picker
          :page-sizes="[8, 16, 24]"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInput, NPagination, NSpin, NSwitch } from 'naive-ui'
import { useRouter } from 'vue-router'

import { fetchEnglishArticles, type EnglishArticleGroup } from '../../app/api/english-article'
import {
  readEnglishArticleHighlightPreference,
  writeEnglishArticleHighlightPreference,
} from '../../app/utils/english-article-highlight'
import { getErrorMessage } from '../../app/utils/error'

const router = useRouter()
const keyword = ref('')
const date = ref('')
const groups = ref<EnglishArticleGroup[]>([])
const loading = ref(false)
const errorMessage = ref('')
const page = ref(1)
const pageSize = ref(8)
const total = ref(0)
const highlightWords = ref(readEnglishArticleHighlightPreference())

onMounted(() => {
  void loadArticles()
})

watch(highlightWords, (value) => {
  writeEnglishArticleHighlightPreference(value)
})

function handleBack() {
  void router.push('/english?tab=overview')
}

function handleOpen(articleId: string) {
  void router.push(`/english/articles/${articleId}?tab=overview`)
}

function handleSearch() {
  page.value = 1
  void loadArticles()
}

function handleReset() {
  keyword.value = ''
  date.value = ''
  page.value = 1
  void loadArticles()
}

function handlePageChange(value: number) {
  page.value = value
  void loadArticles()
}

function handlePageSizeChange(value: number) {
  pageSize.value = value
  page.value = 1
  void loadArticles()
}

async function loadArticles() {
  loading.value = true
  errorMessage.value = ''

  try {
    const data = await fetchEnglishArticles({
      keyword: keyword.value,
      date: date.value,
      page: page.value,
      pageSize: pageSize.value,
    })

    groups.value = data.groups
    total.value = data.total
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取文章集失败。')
  } finally {
    loading.value = false
  }
}

function formatTime(createdAt: string) {
  return createdAt.slice(11, 16)
}

function toExcerpt(content: string) {
  const singleLine = content.replace(/\s+/g, ' ').trim()

  return singleLine.length > 120 ? `${singleLine.slice(0, 120)}...` : singleLine
}

function getArticleTitle(topic: string) {
  return topic.trim() || '默认主题文章'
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

.filter-settings {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.setting-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.setting-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.setting-tip {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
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
  min-height: 220px;
  color: var(--upan-soft-text);
}

.error-alert {
  margin-bottom: 16px;
}

.collection-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.collection-group {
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

.group-count {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.article-card {
  padding: 18px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-panel-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.18s ease, transform 0.18s ease;
}

.article-card:hover {
  border-color: var(--upan-ai-input-focus-border);
  transform: translateY(-1px);
}

.card-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: var(--upan-soft-text);
}

.card-title {
  margin: 14px 0 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.card-excerpt {
  margin: 12px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

@media (max-width: 960px) {
  .filter-grid,
  .card-grid {
    grid-template-columns: 1fr;
  }
}
</style>
