<!-- 这个文件用于渲染收藏文章详情页并接入真实数据。 -->
<template>
  <section class="english-page">
    <div class="toolbar-actions">
        <n-button secondary @click="handleBack">返回文章集</n-button>
        <div class="toolbar-switch">
          <span class="toolbar-switch__label">加粗文中生词</span>
          <n-switch v-model:value="highlightWords" :disabled="!article" />
        </div>
        <n-button :disabled="!article" @click="showChinese = !showChinese">
          {{ showChinese ? '隐藏中文' : '显示中文' }}
        </n-button>
        <n-button type="error" secondary :disabled="!article" :loading="deleting" @click="handleDelete">
          取消收藏
        </n-button>
    </div>

    <section class="panel article-shell">
      <div v-if="loading" class="loading-state">
        <n-spin size="small" />
      </div>

      <n-alert v-else-if="errorMessage" type="error" :show-icon="false">
        {{ errorMessage }}
      </n-alert>

      <template v-else-if="article">
        <div class="article-meta">
          <div>
            <h3 class="article-title">{{ getArticleTitle(article.topic) }}</h3>
            <p class="article-summary">
              收藏时间：{{ formatDateTime(article.createdAt) }} · {{ article.wordCount }} 词 · 使用 {{ article.selectedWords.length }} 个生词
            </p>
          </div>
        </div>

        <div class="reading-layout" :class="{ 'reading-layout--single': !showChinese }">
          <article class="article-column">
            <h4 class="column-title">English</h4>
            <p
              v-for="(paragraph, index) in splitParagraphs(article.englishContent)"
              :key="`${index}-${paragraph}`"
              class="article-paragraph"
              v-html="renderEnglishParagraph(paragraph)"
            ></p>
          </article>

          <article v-if="showChinese" class="article-column article-column--muted">
            <h4 class="column-title">中文</h4>
            <p v-for="paragraph in splitParagraphs(article.chineseContent)" :key="paragraph" class="article-paragraph">
              {{ paragraph }}
            </p>
          </article>
        </div>
      </template>
    </section>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NSpin, NSwitch } from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'

import {
  deleteEnglishArticle,
  fetchEnglishArticleDetail,
  type SavedEnglishArticle,
} from '../../app/api/english-article'
import { formatDateTime } from '../../app/utils/date'
import {
  readEnglishArticleHighlightPreference,
  renderEnglishArticleParagraph,
  writeEnglishArticleHighlightPreference,
} from '../../app/utils/english-article-highlight'
import { getErrorMessage } from '../../app/utils/error'

const route = useRoute()
const router = useRouter()
const showChinese = ref(false)
const highlightWords = ref(readEnglishArticleHighlightPreference())
const article = ref<SavedEnglishArticle | null>(null)
const loading = ref(false)
const deleting = ref(false)
const errorMessage = ref('')

onMounted(() => {
  void loadArticle()
})

watch(highlightWords, (value) => {
  writeEnglishArticleHighlightPreference(value)
})

async function loadArticle() {
  const articleId = typeof route.params.articleId === 'string' ? route.params.articleId : ''

  if (!articleId) {
    errorMessage.value = '文章 id 无效。'
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    article.value = await fetchEnglishArticleDetail(articleId)
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取文章详情失败。')
  } finally {
    loading.value = false
  }
}

function handleBack() {
  void router.push('/english/articles?tab=overview')
}

async function handleDelete() {
  if (!article.value) {
    return
  }

  deleting.value = true

  try {
    await deleteEnglishArticle(article.value.id)
    void router.push('/english/articles?tab=overview')
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '取消收藏失败。')
  } finally {
    deleting.value = false
  }
}

function splitParagraphs(content: string) {
  return content.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean)
}

function renderEnglishParagraph(paragraph: string) {
  return renderEnglishArticleParagraph(
    paragraph,
    article.value?.selectedWords ?? [],
    highlightWords.value,
  )
}

function getArticleTitle(topic: string) {
  return topic.trim() || '默认主题文章'
}
</script>

<style scoped>
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.toolbar-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 999px;
  background: var(--upan-surface-bg);
}

.toolbar-switch__label {
  font-size: 13px;
  color: var(--upan-muted-text);
}

.panel {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
}

.article-meta {
  padding-bottom: 20px;
  border-bottom: 1px solid var(--upan-surface-border);
}

.article-title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
}

.article-summary {
  margin: 10px 0 0;
  color: var(--upan-soft-text);
}

.reading-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 18px;
  margin-top: 20px;
}

.reading-layout--single {
  grid-template-columns: minmax(0, 1fr);
}

.article-column {
  padding: 20px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-panel-bg);
}

.article-column--muted {
  background: var(--upan-surface-bg);
}

.column-title {
  margin: 0 0 16px;
  font-size: 16px;
  font-weight: 600;
}

.article-paragraph {
  margin: 0 0 16px;
  color: var(--upan-strong-text);
  line-height: 1.9;
}

.article-paragraph:last-child {
  margin-bottom: 0;
}

@media (max-width: 1120px) {
  .toolbar-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .reading-layout {
    grid-template-columns: 1fr;
  }
}
</style>
