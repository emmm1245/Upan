<!-- 这个文件用于渲染英语模块的生词默写页面。 -->
<template>
  <section class="english-page">
    <header class="page-header">
      <div class="page-heading">
        <p class="eyebrow">English Dictation</p>
        <h2 class="page-title">生词默写</h2>
        <p class="page-note">按日期抽取生词，盯着中文释义，把英文拼出来。</p>
      </div>

      <n-button v-if="store.status !== 'form'" secondary @click="clearWorkflow">{{ headerActionText }}</n-button>
    </header>

    <section v-if="store.status === 'form'" class="panel control-panel">
      <div class="intro-grid">
        <div class="intro-copy">
          <p class="section-label">准备页</p>
          <h3 class="section-title">先定范围，再开始默写。</h3>
          <p class="section-note">保留最少的设置：日期范围、提示、顺序。确认后直接进入作答。</p>
        </div>

        <div class="stats-strip">
          <div class="stats-item">
            <span class="stats-label">日期</span>
            <strong>{{ selectedDates.length }}</strong>
          </div>
          <div class="stats-item">
            <span class="stats-label">词数</span>
            <strong>{{ selectedWords.length }}</strong>
          </div>
        </div>
      </div>

      <n-alert v-if="loadError" type="error" :show-icon="false" class="top-alert">
        {{ loadError }}
      </n-alert>

      <div class="field-list">
        <div class="field">
          <label class="field-label">选择日期</label>
          <n-select
            v-model:value="selectedDates"
            multiple
            placeholder="选择要参与默写的生词日期"
            :options="dateOptions"
          />
        </div>

        <div class="control-row">
          <div class="control-chip">
            <div>
              <p class="control-chip__title">单词提示</p>
              <p class="control-chip__note">显示首尾字母</p>
            </div>
            <n-switch v-model:value="hintEnabled" />
          </div>

          <div class="control-chip">
            <div>
              <p class="control-chip__title">乱序顺序</p>
              <p class="control-chip__note">{{ orderMode === 'shuffle' ? '随机打散后再默写' : '按原始顺序默写' }}</p>
            </div>
            <n-switch v-model:value="shuffleEnabled" />
          </div>

          <div class="control-chip">
            <div>
              <p class="control-chip__title">自动下个单词</p>
              <p class="control-chip__note">{{ autoAdvanceEnabled ? '拼对后自动进入下一个' : '关闭后按回车进入下一个' }}</p>
            </div>
            <n-switch v-model:value="autoAdvanceEnabled" />
          </div>
        </div>

        <div v-if="selectedWords.length > 0" class="word-bank">
          <div class="word-bank__head">
            <span class="field-label">本轮单词</span>
            <span class="field-note">{{ wordPreviewText }}</span>
          </div>
          <div class="selected-words">
            <span v-for="word in selectedWords" :key="word" class="word-chip">{{ word }}</span>
          </div>
        </div>

        <div class="action-row">
          <n-button type="primary" size="large" :disabled="selectedDates.length === 0" :loading="loading" @click="handleStart">
            开始默写
          </n-button>
        </div>
      </div>
    </section>

    <section v-else-if="store.status === 'ready' && currentItem" class="panel workspace-panel">
      <div class="workspace-head">
        <div class="workspace-copy">
          <p class="section-label">作答中</p>
          <div class="progress-copy">
            <span class="progress-text">进度 {{ progressText }}</span>
            <span class="progress-text">剩余 {{ store.queue.length }} 个</span>
            <span class="progress-text">{{ orderMode === 'shuffle' ? '乱序' : '顺序' }}</span>
          </div>
        </div>

        <div class="control-chip control-chip--compact">
          <span class="toolbar-switch__label">单词提示</span>
          <n-switch v-model:value="hintEnabled" />
        </div>

        <div class="control-chip control-chip--compact">
          <span class="toolbar-switch__label">自动下个单词</span>
          <n-switch v-model:value="autoAdvanceEnabled" />
        </div>
      </div>

      <div class="translate-shell">
        <p class="translate-label">中文释义</p>
        <p class="translate-text">{{ currentItem.translate }}</p>
      </div>

      <div class="input-section">
        <div v-if="hintEnabled" class="hint-line">
          提示：{{ currentHint }}
        </div>

        <n-input-otp
          ref="inputOtpRef"
          :key="currentOtpKey"
          class="dictation-otp"
          :value="store.inputValue.split('')"
          :length="currentItem.word.length"
          :allow-input="allowOtpInput"
          :gap="10"
          :disabled="isTransitioning"
          size="large"
          @update:value="handleOtpUpdate"
          @keydown.enter.prevent="handleEnterPress"
          @finish="handleOtpFinish"
        />

        <n-alert
          v-if="store.showAnswer"
          type="warning"
          :show-icon="false"
          class="feedback-alert"
        >
          答案：{{ currentItem.word }}。请再拼对一次后进入下一个词。
        </n-alert>

        <p v-else-if="showManualAdvanceTip" class="manual-advance-tip">已拼对，按回车进入下一个单词。</p>

      </div>

    </section>

    <section v-else class="panel completion-panel">
      <div class="intro-copy">
        <p class="section-label">完成页</p>
        <h3 class="section-title">这一轮结束了。</h3>
      </div>

      <div class="summary-grid">
        <div class="summary-item">
          <span class="summary-label">总轮次</span>
          <strong>{{ store.completedWords.length }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">不熟练单词</span>
          <strong>{{ store.incorrectWords.length }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">跳过单词</span>
          <strong>{{ store.skippedWords.length }}</strong>
        </div>
      </div>

      <div class="summary-block">
        <p class="summary-block__title">不熟练单词</p>
        <div v-if="store.incorrectWords.length > 0" class="chip-list">
          <n-tag v-for="word in store.incorrectWords" :key="word" round>{{ word }}</n-tag>
        </div>
        <p v-else class="summary-empty">这一轮没有答错的单词。</p>
      </div>

      <div class="summary-block">
        <p class="summary-block__title">跳过的单词</p>
        <div v-if="store.skippedWords.length > 0" class="chip-list">
          <n-tag v-for="word in store.skippedWords" :key="word" round type="warning">{{ word }}</n-tag>
        </div>
        <p v-else class="summary-empty">没有跳过的单词。</p>
      </div>

    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInputOtp, NSelect, NSwitch, NTag, useMessage } from 'naive-ui'

import { fetchEnglishDictationSession } from '../../app/api/english'
import { fetchEnglishWordDateGroups, type EnglishWordDateGroup } from '../../app/api/english-article'
import { useEnglishDictationStore } from '../../app/store/english-dictation'
import { getErrorMessage } from '../../app/utils/error'

const message = useMessage()
const store = useEnglishDictationStore()
const inputOtpRef = ref<{ focusOnChar: (charIndex: number) => void } | null>(null)
const loading = ref(false)
const loadError = ref('')
const wordDateGroups = ref<EnglishWordDateGroup[]>([])
const selectedDates = ref<string[]>([])
const hintEnabled = ref(false)
const orderMode = ref<'sequential' | 'shuffle'>('sequential')
const autoAdvanceEnabled = ref(true)
const isTransitioning = ref(false)
let advanceTimer: ReturnType<typeof setTimeout> | null = null
const CORRECT_ADVANCE_DELAY = 260

const currentItem = computed(() => store.currentItem ?? null)
const dateOptions = computed(() =>
  wordDateGroups.value.map((item) => ({
    label: `${item.date} (${item.count} 个词)`,
    value: item.date,
  })),
)
const shuffleEnabled = computed({
  get: () => orderMode.value === 'shuffle',
  set: (value: boolean) => {
    orderMode.value = value ? 'shuffle' : 'sequential'
  },
})
const selectedWords = computed(() => {
  const words: string[] = []

  for (const group of wordDateGroups.value) {
    if (!selectedDates.value.includes(group.date)) {
      continue
    }

    for (const word of group.words) {
      if (!words.includes(word)) {
        words.push(word)
      }
    }
  }

  return words
})
const progressText = computed(() => `${store.currentIndex + 1} / ${store.totalCount}`)
const currentOtpKey = computed(() => {
  const item = currentItem.value

  if (!item) {
    return 'empty'
  }

  return `${item.word}-${store.currentIndex}`
})
const wordPreviewText = computed(() => {
  if (selectedWords.value.length === 0) {
    return '未选择'
  }

  return `共 ${selectedWords.value.length} 个`
})
const headerActionText = computed(() => (store.status === 'ready' ? '立即结算' : '清空本轮'))
const currentHint = computed(() => {
  const word = currentItem.value?.word ?? ''

  if (word.length <= 1) {
    return word
  }

  return `${word[0]} ${Array.from({ length: Math.max(word.length - 2, 0) }, () => '_').join(' ')} ${word[word.length - 1]}`
})
const showManualAdvanceTip = computed(() => {
  const item = currentItem.value

  if (!item || autoAdvanceEnabled.value || store.showAnswer) {
    return false
  }

  return normalizeWord(store.inputValue) === normalizeWord(item.word)
})

onMounted(() => {
  const form = store.hydrateForm()
  selectedDates.value = form.selectedDates
  hintEnabled.value = form.hintEnabled
  orderMode.value = form.orderMode
  autoAdvanceEnabled.value = form.autoAdvanceEnabled
  void loadDateGroups()

  if (store.status === 'ready') {
    void nextTick(() => {
      focusInput()
    })
  }
})

onBeforeUnmount(() => {
  clearAdvanceTimer()
})

watch(selectedDates, (value) => {
  store.updateForm({ selectedDates: value })
})

watch(hintEnabled, (value) => {
  store.updateForm({ hintEnabled: value })
})

watch(orderMode, (value) => {
  store.updateForm({ orderMode: value })
})

watch(autoAdvanceEnabled, (value) => {
  store.updateForm({ autoAdvanceEnabled: value })
})

watch(() => store.status, (value) => {
  if (value === 'ready') {
    void nextTick(() => {
      focusInput()
    })
  }
})

async function loadDateGroups() {
  loadError.value = ''

  try {
    wordDateGroups.value = await fetchEnglishWordDateGroups()
  } catch (error) {
    loadError.value = getErrorMessage(error, '读取日期生词失败。')
  }
}

async function handleStart() {
  loading.value = true
  loadError.value = ''

  try {
    const result = await fetchEnglishDictationSession({
      selectedDates: selectedDates.value,
    })
    const items = orderMode.value === 'shuffle' ? shuffleItems(result.items) : result.items

    store.startSession({
      selectedDates: selectedDates.value,
      hintEnabled: hintEnabled.value,
      orderMode: orderMode.value,
      items,
      skippedWords: result.skippedWords,
    })

    if (items.length === 0) {
      message.info('所选日期下没有可默写词，已直接展示结果。')
      return
    }

    await nextTick()
    focusInput()
  } catch (error) {
    loadError.value = getErrorMessage(error, '读取默写任务失败。')
  } finally {
    loading.value = false
  }
}

function handleOtpUpdate(value: string[]) {
  const targetLength = currentItem.value?.word.length ?? 0

  store.setInputValue(value.join('').slice(0, targetLength))
}

function handleOtpFinish(value: string[]) {
  const answer = value.join('')
  const targetWord = currentItem.value?.word ?? ''

  if (!targetWord) {
    return
  }

  store.setInputValue(answer)

  if (normalizeWord(answer) === normalizeWord(targetWord)) {
    if (!autoAdvanceEnabled.value) {
      return
    }

    isTransitioning.value = true
    clearAdvanceTimer()
    advanceTimer = setTimeout(() => {
      store.submitAnswer()
      isTransitioning.value = false
      void nextTick(() => {
        focusInput()
      })
    }, CORRECT_ADVANCE_DELAY)
    return
  }

  store.submitAnswer()
  void nextTick(() => {
    focusInput()
  })
}

function handleEnterPress() {
  const item = currentItem.value

  if (!item || isTransitioning.value || autoAdvanceEnabled.value) {
    return
  }

  if (normalizeWord(store.inputValue) !== normalizeWord(item.word)) {
    return
  }

  store.submitAnswer()
  void nextTick(() => {
    focusInput()
  })
}

function allowOtpInput(char: string) {
  return /^[a-zA-Z'-]$/.test(char)
}

function clearWorkflow() {
  clearAdvanceTimer()
  isTransitioning.value = false

  if (store.status === 'ready') {
    store.settleSession()
    return
  }

  store.clearWorkflow()
  selectedDates.value = []
}

function focusInput() {
  const item = currentItem.value

  if (!item) {
    return
  }

  const nextIndex = Math.min(store.inputValue.length, item.word.length - 1)
  inputOtpRef.value?.focusOnChar(Math.max(nextIndex, 0))
}

function clearAdvanceTimer() {
  if (advanceTimer) {
    clearTimeout(advanceTimer)
    advanceTimer = null
  }
}

function shuffleItems(items: { word: string; translate: string }[]) {
  const nextItems = [...items]

  for (let index = nextItems.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    const current = nextItems[index]
    nextItems[index] = nextItems[randomIndex]
    nextItems[randomIndex] = current
  }

  return nextItems
}

function normalizeWord(value: string) {
  return value.trim().toLowerCase()
}
</script>

<style scoped>
.english-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 980px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.page-heading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.eyebrow,
.section-label {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--upan-muted-text);
}

.page-title,
.section-title {
  margin: 0;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.page-title {
  font-size: 30px;
}

.section-title {
  font-size: 24px;
}

.page-note,
.section-note,
.field-note,
.progress-text,
.summary-empty,
.control-chip__note {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 28px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 28px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--upan-panel-bg) 92%, white 8%), var(--upan-panel-bg));
  box-shadow: var(--upan-panel-shadow);
}

.control-panel {
  gap: 28px;
}

.intro-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(220px, 0.7fr);
  gap: 24px;
  align-items: end;
}

.intro-copy,
.workspace-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stats-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.stats-item,
.summary-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 18px;
  background: color-mix(in srgb, var(--upan-surface-bg) 88%, white 12%);
}

.stats-label,
.summary-label {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.stats-item strong,
.summary-item strong {
  font-size: 26px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.top-alert {
  margin: 0;
}

.field-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.control-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.control-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 18px;
  background: color-mix(in srgb, var(--upan-surface-bg) 92%, white 8%);
}

.control-chip__title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.control-chip--compact {
  min-width: 160px;
  padding: 10px 14px;
  border-radius: 999px;
}

.toolbar-switch__label {
  font-size: 13px;
  color: var(--upan-muted-text);
}

.word-bank {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 4px;
}

.word-bank__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.selected-words,
.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.word-chip {
  padding: 7px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--upan-code-bg) 90%, white 10%);
  font-size: 13px;
  color: var(--upan-muted-text);
}

.action-row {
  display: flex;
  justify-content: flex-start;
}

.workspace-panel,
.completion-panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.workspace-head,
.progress-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.progress-copy {
  justify-content: flex-start;
  flex-wrap: wrap;
}

.translate-shell {
  padding: 32px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 24px;
  background: color-mix(in srgb, var(--upan-surface-bg) 90%, white 10%);
}

.translate-label {
  margin: 0 0 10px;
  font-size: 13px;
  color: var(--upan-soft-text);
}

.translate-text {
  margin: 0;
  font-size: 28px;
  font-weight: 600;
  line-height: 1.7;
  color: var(--upan-strong-text);
}

.input-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hint-line {
  color: var(--upan-muted-text);
  font-size: 14px;
}

.dictation-otp {
  align-self: flex-start;
}

.dictation-otp :deep(input) {
  caret-color: transparent;
}

.feedback-alert {
  max-width: 620px;
}

.manual-advance-tip {
  margin: 0;
  color: var(--upan-soft-text);
  font-size: 14px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.summary-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.summary-block__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.summary-actions {
  display: flex;
  justify-content: flex-start;
}
</style>
