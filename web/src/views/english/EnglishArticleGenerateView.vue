<!-- 这个文件用于渲染英语文章生成的统一工作页。 -->
<template>
  <section class="english-page">
    <div v-if="isWorkspace" class="toolbar-actions">
        <n-tag size="small" type="default">{{ stageLabel }}</n-tag>
        <div class="toolbar-switch">
          <span class="toolbar-switch__label">加粗文中生词</span>
          <n-switch v-model:value="highlightWords" :disabled="!workspaceArticle" />
        </div>
        <n-button
          v-if="articleStore.status === 'error'"
          secondary
          :disabled="retrying"
          :loading="retrying"
          @click="handleRetry"
        >
          重新生成
        </n-button>
        <n-button secondary :disabled="!workspaceArticle && !articleStore.errorMessage" @click="handleClear">
          清空结果
        </n-button>
        <n-button
          type="primary"
          :disabled="!workspaceArticle || articleStore.status !== 'ready' || articleStore.saved"
          :loading="saving"
          @click="handleSave"
        >
          {{ articleStore.saved ? '已收藏' : '收藏文章' }}
        </n-button>
        <n-button secondary :disabled="!workspaceArticle" @click="showSettlement = true">
          查看结算
        </n-button>
    </div>

    <section v-if="!isWorkspace" class="panel control-panel">
      <header class="panel-header">生成条件</header>

      <n-alert v-if="loadError" type="error" :show-icon="false" class="top-alert">
        {{ loadError }}
      </n-alert>

      <div class="field-list">
        <div class="field">
          <label class="field-label">主题</label>
          <n-input
            v-model:value="topic"
            type="textarea"
            :autosize="{ minRows: 4, maxRows: 6 }"
            :disabled="!!selectedPreset"
            placeholder="输入文章主题、观点方向或你想练习的场景，留空为默认主题"
          />
          <div class="topic-presets">
            <n-tag
              v-for="preset in topicPresets"
              :key="preset"
              :type="selectedPreset === preset ? 'primary' : 'default'"
              :bordered="false"
              round
              class="preset-tag"
              @click="handlePresetClick(preset)"
            >
              {{ preset }}
            </n-tag>
          </div>
        </div>

        <div class="field">
          <div class="field-label-row">
            <label class="field-label">选择日期</label>
            <span class="field-label-meta">(共{{ selectedWordCount }}个词汇)</span>
          </div>
          <n-select
            v-model:value="selectedDates"
            multiple
            placeholder="选择要带入文章的生词日期"
            :options="dateOptions"
          />
          <div class="date-presets">
            <n-tag
              v-for="day in datePresets"
              :key="day.days"
              :bordered="false"
              round
              class="preset-tag"
              @click="handleDatePresetClick(day.days)"
            >
              {{ day.label }}
            </n-tag>
          </div>
        </div>

        <div class="field">
          <label class="field-label">将使用的生词</label>
          <div class="selected-words">
            <span v-for="word in selectedWords" :key="word" class="word-chip">{{ word }}</span>
            <span v-if="selectedWords.length === 0" class="empty-inline">先选择日期</span>
          </div>
        </div>

        <div class="field-grid">
          <div class="field">
            <label class="field-label">文章篇幅</label>
            <n-radio-group v-model:value="length" name="article-length">
              <n-radio-button value="short">短篇</n-radio-button>
              <n-radio-button value="medium">中篇</n-radio-button>
              <n-radio-button value="long">长篇</n-radio-button>
            </n-radio-group>
            <p class="field-note">tips: 短篇约250词，中篇约350词，长篇约450词</p>
          </div>

          <div class="field">
            <label class="field-label">用词偏好</label>
            <div class="preference-list">
              <div class="preference-item">
                <span>熟词生义</span>
                <n-switch v-model:value="preferShiftedMeaning" />
              </div>
              <div class="preference-item">
                <span>一词多义</span>
                <n-switch v-model:value="preferPolysemy" />
              </div>
            </div>
          </div>
        </div>

        <n-button type="primary" size="large" @click="handleGenerate">
          生成文章
        </n-button>
      </div>
    </section>

    <section v-else class="panel article-shell">
      <n-alert v-if="articleStore.errorMessage" type="error" :show-icon="false" class="top-alert">
        {{ articleStore.errorMessage }}
      </n-alert>

      <template v-if="workspaceArticle">
        <div class="article-meta">
          <div>
            <h3 class="article-title">{{ getArticleTitle(workspaceArticle.topic) }}</h3>
            <p class="article-summary">
              已选 {{ workspaceArticle.selectedDates.length }} 个日期 · 预计使用 {{ expectedUsedWordCount }} 个生词 · 实际使用 {{ actualUsedWordCount }} 个生词 · {{ getLengthLabel(workspaceArticle.length) }} ·
              {{ getPreferenceSummary(workspaceArticle) }} · 预计 {{ workspaceArticle.wordCount || splitWords(workspaceArticle.englishContent) }} 词
            </p>
          </div>
        </div>

        <div v-if="articleStore.status === 'generating'" class="streaming-banner">
          <n-spin size="small" />
          <span>{{ stageBanner }}</span>
        </div>

        <div class="reading-layout">
          <div class="reading-head">
          <div class="column-header article-cell">
            <h4 class="column-title">English</h4>
          </div>

          <div class="column-header article-cell article-cell--muted">
            <h4 class="column-title">中文</h4>
          </div>
        </div>

          <div v-if="pairedParagraphs.length > 0" class="article-rows">
            <div
              v-for="(pair, index) in pairedParagraphs"
              :key="`${index}-${pair.english}-${pair.chinese}`"
              class="article-row"
            >
              <section class="article-cell">
                <p
                  v-if="pair.english"
                  class="article-paragraph"
                  v-html="renderEnglishParagraph(pair.english)"
                ></p>
                <div v-else class="article-paragraph article-paragraph--placeholder"></div>
              </section>

              <section class="article-cell article-cell--muted">
                <p v-if="pair.chinese" class="article-paragraph">
                  {{ pair.chinese }}
                </p>
                <div v-else class="article-paragraph article-paragraph--placeholder"></div>
              </section>
            </div>
          </div>

          <div v-else class="column-empty">
            {{ articleStore.generatingStage === 'english' ? '英文正文生成中...' : '中文翻译生成中...' }}
          </div>
        </div>
      </template>

      <div v-else class="empty-state">
        当前没有可阅读的生成结果，请清空后重新开始。
      </div>
    </section>

    <n-modal
      v-model:show="showSettlement"
      preset="card"
      title="使用结算"
      :style="{ width: '560px', maxWidth: 'calc(100vw - 32px)' }"
      segmented
    >
      <div class="settlement-list">
        <div class="settlement-item">
          <span class="settlement-label">跳过生词数</span>
          <span class="settlement-value">{{ skippedWordCount }}</span>
        </div>

        <div class="settlement-section">
          <div class="settlement-label">使用超过 2 次及以上的生词</div>
          <div v-if="reusedWords.length > 0" class="settlement-chips">
            <span v-for="item in reusedWords" :key="item.word" class="word-chip">
              {{ item.word }} · {{ item.count }} 次
            </span>
          </div>
          <div v-else class="empty-inline">
            当前没有使用 2 次及以上的生词
          </div>
        </div>
      </div>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInput, NModal, NRadioButton, NRadioGroup, NSelect, NSpin, NSwitch, NTag, useMessage } from 'naive-ui'

import {
  fetchEnglishWordDateGroups,
  saveEnglishArticle,
  type EnglishArticleLength,
  type GeneratedEnglishArticle,
  type EnglishWordDateGroup,
} from '../../app/api/english-article'
import { useEnglishArticleStore } from '../../app/store/english-article'
import {
  readEnglishArticleHighlightPreference,
  renderEnglishArticleParagraph,
  writeEnglishArticleHighlightPreference,
} from '../../app/utils/english-article-highlight'
import { getErrorMessage } from '../../app/utils/error'

const message = useMessage()
const articleStore = useEnglishArticleStore()

const topic = ref('')
const selectedPreset = ref('')
const topicPresets = ['教育', '科技', '环境', '文化', '社会发展', '个人成长']
const datePresets = [
  { days: 3, label: '3天' },
  { days: 5, label: '5天' },
  { days: 7, label: '7天' },
]
const selectedDates = ref<string[]>([])
const length = ref<EnglishArticleLength>('medium')
const preferShiftedMeaning = ref(false)
const preferPolysemy = ref(false)
const wordDateGroups = ref<EnglishWordDateGroup[]>([])
const loadError = ref('')
const saving = ref(false)
const retrying = ref(false)
const highlightWords = ref(readEnglishArticleHighlightPreference())
const showSettlement = ref(false)

const isWorkspace = computed(() => articleStore.viewMode === 'workspace')
const workspaceArticle = computed(() => articleStore.article)
const dateOptions = computed(() =>
  wordDateGroups.value.map((item) => ({
    label: `${item.date} (${item.count} 个词)`,
    value: item.date,
  })),
)
const selectedWords = computed(() => {
  const words = new Set<string>()

  for (const group of wordDateGroups.value) {
    if (!selectedDates.value.includes(group.date)) {
      continue
    }

    for (const word of group.words) {
      words.add(word)
    }
  }

  return Array.from(words)
})
const selectedWordCount = computed(() => selectedWords.value.length)
const expectedUsedWordCount = computed(() => getUniqueWords(workspaceArticle.value?.selectedWords ?? []).length)
const actualUsedWordCount = computed(() => countUsedSelectedWords(
  workspaceArticle.value?.englishContent ?? '',
  workspaceArticle.value?.selectedWords ?? [],
))
const skippedWordCount = computed(() => Math.max(expectedUsedWordCount.value - actualUsedWordCount.value, 0))
const reusedWords = computed(() => getRepeatedSelectedWords(
  workspaceArticle.value?.englishContent ?? '',
  workspaceArticle.value?.selectedWords ?? [],
))
const pairedParagraphs = computed(() => {
  const englishParagraphs = splitParagraphsByLine(workspaceArticle.value?.englishContent ?? '')
  const chineseParagraphs = splitParagraphsByLine(workspaceArticle.value?.chineseContent ?? '')
  const count = Math.max(englishParagraphs.length, chineseParagraphs.length)

  return Array.from({ length: count }, (_, index) => ({
    english: englishParagraphs[index] ?? '',
    chinese: chineseParagraphs[index] ?? '',
  }))
})
const stageLabel = computed(() => {
  if (articleStore.saved) {
    return '已收藏'
  }

  if (articleStore.status === 'error') {
    return '生成失败'
  }

  if (articleStore.generatingStage === 'english') {
    return '英文生成中'
  }

  if (articleStore.generatingStage === 'chinese') {
    return '中文翻译中'
  }

  if (articleStore.status === 'ready') {
    return '阅读完成'
  }

  return '等待开始'
})
const stageBanner = computed(() => {
  if (articleStore.generatingStage === 'english') {
    return '正在生成英文正文...'
  }

  if (articleStore.generatingStage === 'chinese') {
    return '正在生成中文翻译...'
  }

  return '正在生成内容...'
})

onMounted(() => {
  const form = articleStore.hydrateForm()
  topic.value = form.topic
  selectedDates.value = form.selectedDates
  length.value = form.length
  preferShiftedMeaning.value = form.preferShiftedMeaning
  preferPolysemy.value = form.preferPolysemy

  void loadDateGroups()

  if (articleStore.viewMode === 'workspace' && articleStore.status === 'generating') {
    void articleStore.ensureGenerationRunning()
  }
})

watch(highlightWords, (value) => {
  writeEnglishArticleHighlightPreference(value)
})

async function loadDateGroups() {
  loadError.value = ''

  try {
    wordDateGroups.value = await fetchEnglishWordDateGroups()
  } catch (error) {
    loadError.value = getErrorMessage(error, '读取日期生词失败。')
  }
}

function handlePresetClick(preset: string) {
  if (selectedPreset.value === preset) {
    selectedPreset.value = ''
    topic.value = ''
  } else {
    selectedPreset.value = preset
    topic.value = preset
  }
}

function handleDatePresetClick(days: number) {
  const allDates = wordDateGroups.value.map((group) => group.date).sort().reverse()
  selectedDates.value = allDates.slice(0, days)
}

async function handleGenerate() {
  if (selectedDates.value.length === 0) {
    message.error('至少选择一个日期。')
    return
  }

  articleStore.startGenerationSession({
    topic: topic.value,
    selectedDates: selectedDates.value,
    selectedWords: selectedWords.value,
    length: length.value,
    preferShiftedMeaning: preferShiftedMeaning.value,
    preferPolysemy: preferPolysemy.value,
  })

  void articleStore.ensureGenerationRunning()
}

async function handleRetry() {
  retrying.value = true

  try {
    await articleStore.retryGeneration()
  } finally {
    retrying.value = false
  }
}

async function handleSave() {
  if (!workspaceArticle.value || articleStore.status !== 'ready') {
    return
  }

  saving.value = true

  try {
    await saveEnglishArticle(workspaceArticle.value)
    articleStore.markSaved()
    message.success('文章已收藏。')
    clearLocalForm()
    articleStore.clearWorkflow()
  } catch (error) {
    message.error(getErrorMessage(error, '收藏文章失败。'))
  } finally {
    saving.value = false
  }
}

function handleClear() {
  clearLocalForm()
  articleStore.clearWorkflow()
}

function splitParagraphsByLine(content: string) {
  return content
    .split(/\r?\n+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function splitWords(content: string) {
  return content.trim() ? content.trim().split(/\s+/).length : 0
}

function countUsedSelectedWords(content: string, words: string[]) {
  if (!content.trim() || words.length === 0) {
    return 0
  }

  const uniqueWords = getUniqueWords(words)

  return uniqueWords.filter((word) => {
    const escapedWord = escapeRegExp(word)
    return new RegExp(`\\b${escapedWord}\\b`, 'i').test(content)
  }).length
}

function getRepeatedSelectedWords(content: string, words: string[]) {
  if (!content.trim() || words.length === 0) {
    return []
  }

  const uniqueWords = getUniqueWords(words)

  return uniqueWords
    .map((word) => ({
      word,
      count: countWordOccurrences(content, word),
    }))
    .filter((item) => item.count >= 2)
    .sort((left, right) => right.count - left.count || left.word.localeCompare(right.word))
}

function getUniqueWords(words: string[]) {
  return Array.from(new Set(
    words
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  ))
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function countWordOccurrences(content: string, word: string) {
  const escapedWord = escapeRegExp(word)
  const matches = content.match(new RegExp(`\\b${escapedWord}\\b`, 'gi'))

  return matches ? matches.length : 0
}

function renderEnglishParagraph(paragraph: string) {
  return renderEnglishArticleParagraph(
    paragraph,
    workspaceArticle.value?.selectedWords ?? [],
    highlightWords.value,
  )
}

function getArticleTitle(topicValue: string) {
  return topicValue.trim() || '默认主题文章'
}

function clearLocalForm() {
  selectedPreset.value = ''
  topic.value = ''
  selectedDates.value = []
  length.value = 'medium'
  preferShiftedMeaning.value = false
  preferPolysemy.value = false
}

function getLengthLabel(value: EnglishArticleLength) {
  if (value === 'short') {
    return '短篇'
  }

  if (value === 'long') {
    return '长篇'
  }

  return '中篇'
}

function getPreferenceSummary(articleValue: Pick<GeneratedEnglishArticle, 'preferShiftedMeaning' | 'preferPolysemy'>) {
  const preferences: string[] = []

  if (articleValue.preferShiftedMeaning) {
    preferences.push('熟词生义')
  }

  if (articleValue.preferPolysemy) {
    preferences.push('一词多义')
  }

  return preferences.length > 0 ? preferences.join(' + ') : '自然用词'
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

.control-panel {
  max-width: 820px;
}

.panel-header {
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
}

.top-alert {
  margin-bottom: 14px;
}

.field-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-label-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.field-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.field-label-meta {
  font-size: 13px;
  color: var(--upan-soft-text);
}

.field-note {
  margin: 0;
  font-size: 12px;
  color: var(--upan-soft-text);
}

.selected-words {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  min-height: 48px;
  padding: 12px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.word-chip {
  padding: 7px 12px;
  border-radius: 999px;
  background: var(--upan-code-bg);
  font-size: 13px;
  color: var(--upan-muted-text);
}

.empty-inline {
  color: var(--upan-soft-text);
}

.topic-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.preference-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 48px;
  padding: 12px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.preference-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--upan-muted-text);
}

.preset-tag {
  cursor: pointer;
  transition: all 0.2s ease;
}

.preset-tag:hover {
  opacity: 0.85;
}

.article-meta {
  padding-bottom: 18px;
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

.streaming-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
  padding: 12px 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
  color: var(--upan-muted-text);
}

.reading-layout {
  display: flex;
  flex-direction: column;
  margin-top: 18px;
}

.reading-head,
.article-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 18px;
}

.reading-head {
  margin-bottom: 18px;
}

.article-rows {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.column-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.article-cell {
  min-height: 120px;
  padding: 20px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-panel-bg);
}

.article-cell--muted {
  background: var(--upan-surface-bg);
}

.column-header {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.article-paragraph {
  margin: 0;
  color: var(--upan-strong-text);
  line-height: 1.9;
}

.article-paragraph--placeholder {
  min-height: 1.9em;
}

.column-empty,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  color: var(--upan-soft-text);
}

.settlement-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.settlement-item,
.settlement-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.settlement-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.settlement-value {
  font-size: 24px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.settlement-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
