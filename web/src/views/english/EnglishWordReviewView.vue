<!-- 这个文件用于渲染英语模块的单词背诵页面。 -->
<template>
  <section class="english-page">
    <section class="panel settings-panel">
      <div class="settings-grid">
        <div class="setting-item">
          <span class="setting-label">每日新词量</span>
          <n-input-number
            v-model:value="dailyNewCount"
            :min="1"
            :max="100"
            :disabled="loading || saving"
          />
        </div>

        <div class="setting-item switch-item">
          <div>
            <span class="setting-label">忘记自动加入生词</span>
            <p class="setting-tip">开启后，点击“忘记”的词会同步进入生词记录</p>
          </div>
          <n-switch v-model:value="autoAddToNotebook" :disabled="loading || saving" />
        </div>

        <div class="setting-item switch-item">
          <div>
            <span class="setting-label">AI例句</span>
            <p class="setting-tip">开启后附带例句</p>
          </div>
          <n-switch v-model:value="aiExampleEnabled" :disabled="loading" />
        </div>

        <div class="setting-actions">
          <n-button type="primary" :loading="loading" :disabled="saving" @click="startSession">
            开始背单词
          </n-button>
        </div>
      </div>
    </section>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <section v-if="session" class="session-meta">
      <n-tag round type="info">新词 {{ session.newCount }}</n-tag>
      <n-tag round type="warning">到期复习 {{ session.dueCount }}</n-tag>
      <n-tag round type="success">今日总量 {{ session.totalCount }}</n-tag>
    </section>

    <section v-if="loading" class="panel status-panel">
      <n-spin size="small" />
    </section>

    <section v-else-if="session && session.totalCount === 0" class="panel empty-panel">
      <h3 class="empty-title">今天没有背诵任务</h3>
      <p class="empty-description">当前既没有到期复习词，也没有可抽取的新词。</p>
    </section>

    <section v-else-if="currentItem" class="card-layout">
      <section class="panel progress-panel">
        <div class="progress-row">
          <span class="progress-text">进度 {{ currentIndex + 1 }} / {{ session?.totalCount ?? 0 }}</span>
          <span class="progress-text">{{ currentItem.isNew ? '新词' : '复习词' }}</span>
        </div>

        <div class="review-card" @click="handleReveal">
          <p class="word-text">{{ currentItem.word }}</p>
          <p v-if="revealed" class="translate-text">{{ currentItem.translate || '暂无中文释义' }}</p>
          <p v-else class="translate-placeholder">点击卡片后显示中文释义</p>

          <section v-if="revealed" class="example-inline">
            <div class="example-header">
              <span class="example-title">AI 极简例句</span>
              <span class="example-status">{{ currentExampleStatusText }}</span>
            </div>

            <div v-if="!aiExampleEnabled" class="example-empty">
              已关闭 AI 极简例句。
            </div>

            <div v-else-if="currentExampleState.status === 'loading'" class="example-loading">
              <n-spin size="small" />
              <span>{{ currentExampleDisplay.chinese || currentExampleDisplay.english || '正在生成例句...' }}</span>
            </div>

            <div v-else-if="currentExampleState.status === 'error'" class="example-error">
              {{ currentExampleState.errorMessage || '例句生成失败，可继续背诵。' }}
            </div>

            <div v-else-if="currentExampleDisplay.chinese || currentExampleDisplay.english" class="example-content">
              <p class="example-line example-line--zh">{{ currentExampleDisplay.chinese || '...' }}</p>
              <p class="example-line example-line--en">{{ currentExampleDisplay.english || '...' }}</p>
            </div>

            <div v-else class="example-empty">
              当前单词出现后，这里会显示两行极简例句。
            </div>
          </section>
        </div>

        <div class="rating-actions">
          <n-button type="success" :disabled="!revealed || saving" :loading="saving && pendingRating === 'recognized'" @click="submitRating('recognized')">
            认识
          </n-button>
          <n-button type="warning" :disabled="!revealed || saving" :loading="saving && pendingRating === 'vague'" @click="submitRating('vague')">
            模糊
          </n-button>
          <n-button type="error" :disabled="!revealed || saving" :loading="saving && pendingRating === 'forgot'" @click="submitRating('forgot')">
            忘记
          </n-button>
        </div>
      </section>

      <section class="panel summary-panel">
        <h3 class="summary-title">当前统计</h3>
        <div class="summary-grid">
          <div class="summary-item">
            <span class="summary-label">认识</span>
            <strong>{{ resultSummary.recognized }}</strong>
          </div>
          <div class="summary-item">
            <span class="summary-label">模糊</span>
            <strong>{{ resultSummary.vague }}</strong>
          </div>
          <div class="summary-item">
            <span class="summary-label">忘记</span>
            <strong>{{ resultSummary.forgot }}</strong>
          </div>
        </div>
      </section>
    </section>

    <section v-else-if="session" class="panel completion-panel">
      <h3 class="summary-title">今日完成</h3>
      <div class="summary-grid">
        <div class="summary-item">
          <span class="summary-label">总数</span>
          <strong>{{ session.totalCount }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">认识</span>
          <strong>{{ resultSummary.recognized }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">模糊</span>
          <strong>{{ resultSummary.vague }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">忘记</span>
          <strong>{{ resultSummary.forgot }}</strong>
        </div>
      </div>
      <n-button type="primary" secondary :disabled="loading || saving" @click="startSession">
        再来一轮
      </n-button>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInputNumber, NSpin, NSwitch, NTag, useMessage } from 'naive-ui'

import {
  fetchEnglishReviewSession,
  generateEnglishReviewExampleStream,
  type EnglishReviewSessionItem,
  submitEnglishReviewFeedback,
  type EnglishReviewSession,
} from '../../app/api/english'
import { getErrorMessage } from '../../app/utils/error'
import {
  readBooleanPreference,
  readStorageValue,
  removeStorageValue,
  writeStorageValue,
} from '../../app/utils/storage'

type ReviewRating = 'recognized' | 'vague' | 'forgot'
type ReviewDraft = {
  session: EnglishReviewSession
  currentIndex: number
  resultSummary: {
    recognized: number
    vague: number
    forgot: number
  }
  autoAddToNotebook: boolean
  dailyNewCount: number
  savedAt: string
  sessionDate: string
}

const STORAGE_KEY = 'upan.english.review.daily-new-count'
const DRAFT_STORAGE_KEY = 'upan.english.review.session-draft'
const AUTO_ADD_STORAGE_KEY = 'upan.english.review.auto-add-to-notebook'
const AI_EXAMPLE_STORAGE_KEY = 'upan.english.review.ai-example-enabled'
const message = useMessage()

const dailyNewCount = ref(readDailyNewCount())
const autoAddToNotebook = ref(readBooleanPreference(AUTO_ADD_STORAGE_KEY, false))
const aiExampleEnabled = ref(readBooleanPreference(AI_EXAMPLE_STORAGE_KEY, false))
const loading = ref(false)
const saving = ref(false)
const pendingRating = ref<ReviewRating | ''>('')
const errorMessage = ref('')
const session = ref<EnglishReviewSession | null>(null)
const currentIndex = ref(0)
const revealed = ref(false)
const resultSummary = ref({
  recognized: 0,
  vague: 0,
  forgot: 0,
})
const exampleStates = ref<Record<string, ReviewExampleState>>({})
let exampleAbortController: AbortController | null = null

const currentItem = computed(() => session.value?.items[currentIndex.value] ?? null)
const currentExampleState = computed<ReviewExampleState>(() => {
  if (!currentItem.value) {
    return createEmptyExampleState()
  }

  return exampleStates.value[currentItem.value.word] ?? createEmptyExampleState()
})
const currentExampleDisplay = computed(() => parseExampleText(currentExampleState.value.content))
const currentExampleStatusText = computed(() => {
  if (!aiExampleEnabled.value) {
    return '已关闭'
  }

  if (currentExampleState.value.status === 'loading') {
    return '生成中'
  }

  if (currentExampleState.value.status === 'done') {
    return '已生成'
  }

  if (currentExampleState.value.status === 'error') {
    return '生成失败'
  }

  return '待生成'
})

watch(dailyNewCount, (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    writeStorageValue(STORAGE_KEY, String(value))
  }
})

watch(autoAddToNotebook, (value) => {
  writeStorageValue(AUTO_ADD_STORAGE_KEY, String(value))
})

watch(aiExampleEnabled, (value) => {
  writeStorageValue(AI_EXAMPLE_STORAGE_KEY, String(value))

  if (!value) {
    stopExampleStream()
    return
  }

  void ensureCurrentExample()
})

watch(currentItem, () => {
  void ensureCurrentExample()
})

onMounted(() => {
  restoreDraft()
})

onBeforeUnmount(() => {
  stopExampleStream()
})

async function startSession() {
  loading.value = true
  errorMessage.value = ''
  stopExampleStream()

  try {
    session.value = await fetchEnglishReviewSession(dailyNewCount.value ?? 20)
    currentIndex.value = 0
    revealed.value = false
    pendingRating.value = ''
    resultSummary.value = {
      recognized: 0,
      vague: 0,
      forgot: 0,
    }
    saveDraft()
  } catch (error) {
    session.value = null
    errorMessage.value = getErrorMessage(error, '读取背诵任务失败。')
  } finally {
    loading.value = false
  }
}

function handleReveal() {
  if (!currentItem.value) {
    return
  }

  revealed.value = true
}

async function submitRating(rating: ReviewRating) {
  if (!currentItem.value) {
    return
  }

  saving.value = true
  pendingRating.value = rating
  errorMessage.value = ''

  try {
    const result = await submitEnglishReviewFeedback({
      word: currentItem.value.word,
      rating,
      autoAddToNotebook: autoAddToNotebook.value,
    })

    resultSummary.value = {
      ...resultSummary.value,
      [rating]: resultSummary.value[rating] + 1,
    }

    if (result.addedToNotebook) {
      message.info('已同步加入生词记录。')
    }

    currentIndex.value += 1
    revealed.value = false

    if (session.value && currentIndex.value < session.value.totalCount) {
      saveDraft()
    } else {
      clearDraft()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '保存背诵反馈失败。')
  } finally {
    saving.value = false
    pendingRating.value = ''
  }
}

function readDailyNewCount() {
  const rawValue = readStorageValue(STORAGE_KEY)
  const parsed = Number(rawValue)

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return 20
  }

  return Math.min(parsed, 100)
}

function saveDraft() {
  if (!session.value) {
    return
  }

  const draft: ReviewDraft = {
    session: session.value,
    currentIndex: currentIndex.value,
    resultSummary: resultSummary.value,
    autoAddToNotebook: autoAddToNotebook.value,
    dailyNewCount: dailyNewCount.value ?? 20,
    savedAt: new Date().toISOString(),
    sessionDate: getTodayDateString(),
  }

  writeStorageValue(DRAFT_STORAGE_KEY, JSON.stringify(draft))
}

function restoreDraft() {
  const rawValue = readStorageValue(DRAFT_STORAGE_KEY)

  if (!rawValue) {
    return
  }

  try {
    const draft = JSON.parse(rawValue) as unknown

    if (!isValidDraft(draft)) {
      clearDraft()
      return
    }

    if (draft.sessionDate !== getTodayDateString()) {
      clearDraft()
      return
    }

    if (draft.currentIndex >= draft.session.totalCount) {
      clearDraft()
      return
    }

    session.value = draft.session
    currentIndex.value = draft.currentIndex
    resultSummary.value = draft.resultSummary
    autoAddToNotebook.value = draft.autoAddToNotebook
    dailyNewCount.value = draft.dailyNewCount
    revealed.value = false
  } catch {
    clearDraft()
  }
}

function clearDraft() {
  removeStorageValue(DRAFT_STORAGE_KEY)
}

async function ensureCurrentExample() {
  if (!aiExampleEnabled.value || !currentItem.value) {
    stopExampleStream()
    return
  }

  const word = currentItem.value.word
  const existing = exampleStates.value[word]

  if (existing?.status === 'loading' || existing?.status === 'done') {
    return
  }

  stopExampleStream()

  const controller = new AbortController()
  exampleAbortController = controller
  updateExampleState(word, {
    status: 'loading',
    content: '',
    errorMessage: '',
  })

  try {
    const result = await generateEnglishReviewExampleStream(
      { word },
      {
        signal: controller.signal,
        onDelta: (text) => {
          updateExampleState(word, {
            status: 'loading',
            content: `${exampleStates.value[word]?.content ?? ''}${text}`,
            errorMessage: '',
          })
        },
      },
    )

    if (controller.signal.aborted) {
      return
    }

    updateExampleState(word, {
      status: 'done',
      content: result.text,
      errorMessage: '',
    })
  } catch (error) {
    if (controller.signal.aborted) {
      return
    }

    updateExampleState(word, {
      status: 'error',
      content: '',
      errorMessage: getErrorMessage(error, '例句生成失败，可继续背诵。'),
    })
  } finally {
    if (exampleAbortController === controller) {
      exampleAbortController = null
    }
  }
}

function stopExampleStream() {
  exampleAbortController?.abort()
  exampleAbortController = null
}

function updateExampleState(word: string, state: ReviewExampleState) {
  exampleStates.value = {
    ...exampleStates.value,
    [word]: state,
  }
}

function parseExampleText(content: string) {
  const lines = content
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)

  return {
    chinese: lines[0] ?? '',
    english: lines.slice(1).join(' '),
  }
}

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10)
}

function createEmptyExampleState(): ReviewExampleState {
  return {
    status: 'idle',
    content: '',
    errorMessage: '',
  }
}

function isValidDraft(value: unknown): value is ReviewDraft {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const draft = value as Partial<ReviewDraft>

  if (!draft.session || !isValidSession(draft.session)) {
    return false
  }

  if (!Number.isInteger(draft.currentIndex) || draft.currentIndex! < 0) {
    return false
  }

  if (!isValidSummary(draft.resultSummary)) {
    return false
  }

  return (
    typeof draft.autoAddToNotebook === 'boolean' &&
    Number.isInteger(draft.dailyNewCount) &&
    draft.dailyNewCount! > 0 &&
    typeof draft.savedAt === 'string' &&
    typeof draft.sessionDate === 'string'
  )
}

function isValidSession(value: unknown): value is EnglishReviewSession {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const sessionValue = value as Partial<EnglishReviewSession>

  return (
    Number.isInteger(sessionValue.newCount) &&
    Number.isInteger(sessionValue.dueCount) &&
    Number.isInteger(sessionValue.totalCount) &&
    Array.isArray(sessionValue.items) &&
    sessionValue.items.every(isValidSessionItem)
  )
}

function isValidSessionItem(value: unknown): value is EnglishReviewSessionItem {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const item = value as Partial<EnglishReviewSessionItem>

  return (
    typeof item.word === 'string' &&
    typeof item.translate === 'string' &&
    typeof item.isNew === 'boolean' &&
    (item.level === null || Number.isInteger(item.level)) &&
    typeof item.nextReviewAt === 'string'
  )
}

function isValidSummary(value: unknown): value is ReviewDraft['resultSummary'] {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const summary = value as Partial<ReviewDraft['resultSummary']>

  return (
    Number.isInteger(summary.recognized) &&
    Number.isInteger(summary.vague) &&
    Number.isInteger(summary.forgot)
  )
}

type ReviewExampleState = {
  status: 'idle' | 'loading' | 'done' | 'error'
  content: string
  errorMessage: string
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

.settings-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
  align-items: center;
}

.setting-item {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.switch-item {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.setting-label {
  font-size: 14px;
  font-weight: 600;
}

.setting-tip {
  margin: 6px 0 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.setting-actions {
  display: flex;
  justify-content: flex-end;
}

.session-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.status-panel,
.empty-panel,
.completion-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}

.empty-title,
.summary-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.empty-description {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.card-layout {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
  gap: 18px;
}

.progress-panel,
.summary-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.progress-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.progress-text {
  font-size: 14px;
  color: var(--upan-muted-text);
}

.review-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
  min-height: 320px;
  padding: 28px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 18px;
  background: var(--upan-surface-bg);
  cursor: pointer;
}

.example-inline {
  margin-top: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--upan-divider);
}

.word-text {
  margin: 0;
  font-size: 36px;
  font-weight: 700;
  text-align: center;
  color: var(--upan-strong-text);
  word-break: break-word;
}

.translate-text,
.translate-placeholder {
  margin: 0;
  text-align: center;
  line-height: 1.7;
  color: var(--upan-muted-text);
}

.rating-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.example-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.example-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.example-status,
.example-empty {
  color: var(--upan-soft-text);
  font-size: 13px;
}

.example-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--upan-muted-text);
  line-height: 1.6;
}

.example-error {
  color: #c05252;
  line-height: 1.6;
}

.example-content {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.example-line {
  margin: 0;
  line-height: 1.7;
  color: var(--upan-muted-text);
}

.example-line--zh {
  font-weight: 600;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.summary-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
}

.summary-label {
  color: var(--upan-soft-text);
  font-size: 13px;
}

.summary-item strong {
  font-size: 24px;
  font-weight: 700;
  color: var(--upan-strong-text);
}

@media (max-width: 960px) {
  .settings-grid,
  .card-layout,
  .rating-actions,
  .summary-grid {
    grid-template-columns: 1fr;
  }

  .setting-actions {
    justify-content: flex-start;
  }

  .switch-item {
    flex-direction: column;
    align-items: flex-start;
  }

  .review-card {
    min-height: 240px;
  }

  .word-text {
    font-size: 28px;
  }
}
</style>
