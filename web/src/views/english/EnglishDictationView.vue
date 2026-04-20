<!-- 这个文件用于渲染英语模块的生词默写页面。 -->
<template>
  <section class="english-page">
    <div v-if="store.status !== 'form'" class="toolbar-actions">
        <n-button secondary @click="clearWorkflow">清空本轮</n-button>
    </div>

    <section v-if="store.status === 'form'" class="panel control-panel">
      <header class="panel-header">默写条件</header>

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

        <div class="field field-inline">
          <div>
            <label class="field-label">将参与默写的词数</label>
            <p class="field-note">{{ selectedWords.length }} 个词</p>
          </div>

          <div class="hint-switch">
            <span class="toolbar-switch__label">单词提示</span>
            <n-switch v-model:value="hintEnabled" />
          </div>
        </div>

        <div v-if="selectedWords.length > 0" class="selected-words">
          <span v-for="word in selectedWords" :key="word" class="word-chip">{{ word }}</span>
        </div>

        <n-button type="primary" size="large" :disabled="selectedDates.length === 0" :loading="loading" @click="handleStart">
          开始默写
        </n-button>
      </div>
    </section>

    <section v-else-if="store.status === 'ready' && currentItem" class="panel workspace-panel">
      <div class="workspace-head">
        <div class="progress-copy">
          <span class="progress-text">进度 {{ progressText }}</span>
          <span class="progress-text">剩余 {{ store.queue.length }} 个</span>
        </div>
        <div class="hint-switch">
          <span class="toolbar-switch__label">单词提示</span>
          <n-switch v-model:value="hintEnabled" />
        </div>
      </div>

      <div class="translate-shell">
        <p class="translate-label">中文释义</p>
        <p class="translate-text">{{ currentItem.translate }}</p>
      </div>

      <div v-if="hintEnabled" class="hint-line">
        提示：{{ currentHint }}
      </div>

      <n-input-otp
        ref="inputOtpRef"
        class="dictation-otp"
        :value="store.inputValue.split('')"
        :length="currentItem.word.length"
        :allow-input="allowOtpInput"
        :gap="10"
        size="large"
        @update:value="handleOtpUpdate"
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

      <n-alert
        v-else-if="store.lastResult === 'correct'"
        type="success"
        :show-icon="false"
        class="feedback-alert"
      >
        正确，下一个。
      </n-alert>
    </section>

    <section v-else class="panel completion-panel">
      <h3 class="summary-title">本轮完成</h3>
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
        <p v-else class="summary-empty">没有因为缺少本地释义而跳过的单词。</p>
      </div>

    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInputOtp, NSelect, NSwitch, useMessage } from 'naive-ui'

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

const currentItem = computed(() => store.currentItem ?? null)
const dateOptions = computed(() =>
  wordDateGroups.value.map((item) => ({
    label: `${item.date} (${item.count} 个词)`,
    value: item.date,
  })),
)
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
const currentHint = computed(() => {
  const word = currentItem.value?.word ?? ''

  if (word.length <= 1) {
    return word
  }

  return `${word[0]} ${Array.from({ length: Math.max(word.length - 2, 0) }, () => '_').join(' ')} ${word[word.length - 1]}`
})

onMounted(() => {
  const form = store.hydrateForm()
  selectedDates.value = form.selectedDates
  hintEnabled.value = form.hintEnabled
  void loadDateGroups()

  if (store.status === 'ready') {
    void nextTick(() => {
      focusInput()
    })
  }
})

watch(selectedDates, (value) => {
  store.updateForm({ selectedDates: value })
})

watch(hintEnabled, (value) => {
  store.updateForm({ hintEnabled: value })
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

    store.startSession({
      selectedDates: selectedDates.value,
      hintEnabled: hintEnabled.value,
      items: result.items,
      skippedWords: result.skippedWords,
    })

    if (result.items.length === 0) {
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
  store.setInputValue(value.join(''))
  store.submitAnswer()
  void nextTick(() => {
    focusInput()
  })
}

function allowOtpInput(char: string) {
  return /^[a-zA-Z'-]$/.test(char)
}

function clearWorkflow() {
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
</script>

<style scoped>
.toolbar-actions {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.panel {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.control-panel {
  max-width: 860px;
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

.field-inline {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.field-note,
.progress-text,
.summary-empty {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.hint-switch {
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

.selected-words,
.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.word-chip {
  padding: 7px 12px;
  border-radius: 999px;
  background: var(--upan-code-bg);
  font-size: 13px;
  color: var(--upan-muted-text);
}

.workspace-panel,
.completion-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.workspace-head,
.progress-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.translate-shell {
  padding: 28px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 18px;
  background: var(--upan-surface-bg);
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
  max-width: 560px;
}

.summary-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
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
