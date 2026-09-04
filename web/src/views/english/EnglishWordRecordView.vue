<!-- 这个文件用于渲染生词记录页的前端骨架。 -->
<template>
  <section class="english-page">
    <section class="panel input-panel">
      <header class="panel-header">快速录入</header>
      <n-input
        ref="wordInputRef"
        v-model:value="draftWord"
        placeholder="输入生词后按回车记录"
        size="large"
        clearable
        @keyup.enter="handleSubmit"
      />
      <div class="switch-row">
        <span class="switch-label">录入生词时自动核查并补录 AI 词典</span>
        <n-switch v-model:value="autoCheckAiDictionaryEnabled" />
      </div>
      <div class="switch-row">
        <span class="switch-label">每日 10 点后自动同步墨墨生词</span>
        <div class="switch-actions">
          <n-button
            size="tiny"
            secondary
            :loading="maimemoSyncStore.syncing"
            :disabled="!maimemoSyncStore.tokenConfigured"
            :title="maimemoControlTitle"
            @click="handleMaimemoSync"
          >
            立即同步
          </n-button>
          <n-switch
            :value="maimemoSyncStore.enabled"
            :disabled="!maimemoSyncStore.tokenConfigured"
            :title="maimemoControlTitle"
            @update:value="handleMaimemoEnabledChange"
          />
        </div>
      </div>
      <div class="switch-row">
        <span class="switch-label">侧栏高频词轮播</span>
        <div class="switch-actions">
          <n-button
            size="tiny"
            secondary
            :loading="wordPoolModalLoading"
            @click="openWordPoolModal"
          >
            查看词池
          </n-button>
          <n-switch v-model:value="highFrequencyWordStore.enabled" />
        </div>
      </div>
    </section>

    <n-modal
      v-model:show="wordPoolModalVisible"
      preset="card"
      title="当前单词池子"
      class="word-pool-modal"
    >
      <div class="word-pool-list">
        <section v-for="pool in wordPools" :key="pool.count" class="word-pool-section">
          <div class="word-pool-header">
            <span class="word-pool-title">{{ pool.count }} 次池</span>
            <span class="word-pool-count">{{ pool.words.length }} 个词</span>
          </div>

          <div v-if="pool.words.length > 0" class="word-pool-cloud">
            <span v-for="word in pool.words" :key="word" class="word-pool-chip">
              {{ word }}
            </span>
          </div>

          <div v-else class="word-pool-empty">
            暂无单词
          </div>
        </section>
      </div>
    </n-modal>

    <section class="panel">
      <header class="panel-header">按日期记录</header>
      <div v-if="loading" class="loading-state">
        <n-spin size="small" />
      </div>

      <n-alert v-else-if="errorMessage" type="error" :show-icon="false">
        {{ errorMessage }}
      </n-alert>

      <div v-else class="day-list">
        <article v-for="group in groups" :key="group.date" class="day-group">
          <div class="day-header">
            <h3 class="day-title">{{ group.date }}</h3>
            <span class="day-count">{{ group.items.length }} 个词</span>
          </div>

          <div class="word-cloud" v-if="group.items.length > 0">
            <button
              v-for="item in group.items"
              :key="item.id"
              type="button"
              class="word-chip"
              @click="handleDelete(item.id)"
            >
              {{ item.word }}
            </button>
          </div>
        </article>

        <div v-if="!loading && groups.length === 0" class="empty-state">
          还没有生词记录，先输入一个单词试试。
        </div>
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, h, nextTick, onActivated, onMounted, ref, watch } from 'vue'
import { NAlert, NButton, NInput, NModal, NSpin, NSwitch, useMessage } from 'naive-ui'

import {
  checkEnglishWordAiDictionary,
  createEnglishWord,
  deleteEnglishWord,
  fetchEnglishWords,
  type EnglishWordGroup,
} from '../../app/api/english'
import {
  readEnglishAutoCheckAiDictionaryEnabled,
  writeEnglishAutoCheckAiDictionaryEnabled,
} from '../../app/utils/english-ai-dictionary'
import { useEnglishHighFrequencyWordStore } from '../../app/store/english-high-frequency-word'
import { useEnglishMaimemoSyncStore } from '../../app/store/english-maimemo-sync'
import { getErrorMessage } from '../../app/utils/error'

const message = useMessage()
const highFrequencyWordStore = useEnglishHighFrequencyWordStore()
const maimemoSyncStore = useEnglishMaimemoSyncStore()
const draftWord = ref('')
const groups = ref<EnglishWordGroup[]>([])
const loading = ref(false)
const submitting = ref(false)
const errorMessage = ref('')
const wordInputRef = ref<InstanceType<typeof NInput> | null>(null)
const autoCheckAiDictionaryEnabled = ref(false)
const wordPoolModalVisible = ref(false)
const wordPoolModalLoading = ref(false)
const maimemoControlTitle = computed(() => (
  maimemoSyncStore.tokenConfigured
    ? ''
    : '请先到设置里的其他API绑定保存墨墨背单词 Token'
))

const wordPools = computed(() => Array.from({ length: 7 }, (_, index) => {
  const count = index + 1
  const words = highFrequencyWordStore.items
    .filter((item) => item.count === count)
    .map((item) => item.word)

  return {
    count,
    words,
  }
}))

onMounted(() => {
  restoreAutoCheckAiDictionary()
  void loadWords()
  void refreshMaimemoStatus()
  void focusWordInput()
})

onActivated(() => {
  void refreshMaimemoStatus()
  void focusWordInput()
})

watch(autoCheckAiDictionaryEnabled, () => {
  persistAutoCheckAiDictionary()
})

watch(() => maimemoSyncStore.syncRevision, () => {
  void loadWords()
})

async function loadWords() {
  loading.value = true
  errorMessage.value = ''

  try {
    const data = await fetchEnglishWords({ page: 1, pageSize: 100 })
    groups.value = data.groups
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取生词记录失败。')
  } finally {
    loading.value = false
  }
}

async function handleSubmit() {
  const value = draftWord.value.trim()

  if (!value) {
    return
  }

  submitting.value = true

  try {
    await createEnglishWord({ word: value })
    draftWord.value = ''
    await focusWordInput()
    void loadWords()
    refreshHighFrequencyWords()
    if (autoCheckAiDictionaryEnabled.value) {
      void triggerAiDictionaryCheck(value)
    }
  } catch (error) {
    message.error(getErrorMessage(error, '添加生词失败。'))
    await focusWordInput()
  } finally {
    submitting.value = false
  }
}

async function handleDelete(id: string) {
  try {
    await deleteEnglishWord(id)
    await loadWords()
    refreshHighFrequencyWords()
  } catch (error) {
    message.error(getErrorMessage(error, '删除生词失败。'))
  }
}

function refreshHighFrequencyWords() {
  if (highFrequencyWordStore.enabled) {
    void highFrequencyWordStore.refreshHighFrequencyWords()
  }
}

async function refreshMaimemoStatus() {
  try {
    await maimemoSyncStore.refreshStatus()
  } catch {
    // 页面仍可正常使用，墨墨操作会保持不可用。
  }
}

async function handleMaimemoEnabledChange(value: boolean) {
  if (!maimemoSyncStore.setEnabled(value)) {
    message.warning('请先到设置里的其他API绑定保存墨墨背单词 Token。')
    return
  }

  if (!value) {
    return
  }

  try {
    await maimemoSyncStore.checkAndRunAutoSync()
  } catch (error) {
    message.error(getErrorMessage(error, '墨墨生词自动同步失败，请稍后重试。'))
  }
}

async function handleMaimemoSync() {
  if (!maimemoSyncStore.tokenConfigured) {
    message.warning('请先到设置里的其他API绑定保存墨墨背单词 Token。')
    return
  }

  try {
    const result = await maimemoSyncStore.syncNow()
    showMaimemoSyncResult(result)
  } catch (error) {
    message.error(getErrorMessage(error, '读取墨墨当日生词失败。'))
  }
}

function showMaimemoSyncResult(result: {
  fetchedCount: number
  addedCount: number
  skippedCount: number
  failedCount: number
  aiFailedCount: number
}) {
  if (result.fetchedCount === 0) {
    message.info('墨墨今天暂无模糊或忘记词。')
    return
  }

  const summary = `同步完成：新增 ${result.addedCount} 个，跳过 ${result.skippedCount} 个`

  if (result.failedCount > 0 || result.aiFailedCount > 0) {
    const details = [
      result.failedCount > 0 ? `生词录入失败 ${result.failedCount} 个` : '',
      result.aiFailedCount > 0 ? `AI 词典核查未完成 ${result.aiFailedCount} 个` : '',
    ].filter(Boolean).join('，')

    message.warning(`${summary}；${details}。`)
    return
  }

  message.success(`${summary}。`)
}

async function openWordPoolModal() {
  wordPoolModalVisible.value = true

  if (highFrequencyWordStore.items.length > 0) {
    return
  }

  wordPoolModalLoading.value = true

  try {
    await highFrequencyWordStore.refreshHighFrequencyWords()
  } finally {
    wordPoolModalLoading.value = false
  }
}

async function focusWordInput() {
  await nextTick()
  wordInputRef.value?.focus()
}

async function triggerAiDictionaryCheck(word: string) {
  try {
    const result = await checkEnglishWordAiDictionary({ word })
    showAiDictionaryMessage(result.status, result.errorMessage, result.aiMessage)
  } catch (error) {
    message.error(getErrorMessage(error, 'AI 查词失败。'))
  }
}

function showAiDictionaryMessage(
  status: 'inserted' | 'invalid' | 'error' | 'skipped',
  errorMessageText: string,
  aiMessageText: string,
) {
  if (status === 'inserted') {
    if (aiMessageText.trim()) {
      message.success(() => h('div', [
        h('div', '已补录AI词典'),
        h('div', {
          style: {
            marginTop: '4px',
            opacity: '0.85',
            whiteSpace: 'pre-wrap',
            lineHeight: '1.45',
          },
        }, aiMessageText),
      ]))
      return
    }

    message.success('已补录AI词典')
    return
  }

  if (status === 'invalid') {
    message.warning('该词无效，请检查')
    return
  }

  if (status === 'error' && errorMessageText) {
    message.error(errorMessageText)
  }
}

function restoreAutoCheckAiDictionary() {
  autoCheckAiDictionaryEnabled.value = readEnglishAutoCheckAiDictionaryEnabled()
}

function persistAutoCheckAiDictionary() {
  writeEnglishAutoCheckAiDictionaryEnabled(autoCheckAiDictionaryEnabled.value)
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

.panel-header {
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
}

.switch-label {
  color: var(--upan-muted-text);
  line-height: 1.6;
}

.switch-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.loading-state,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  color: var(--upan-soft-text);
}

.day-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.day-group {
  padding: 18px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
}

.day-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.day-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.day-count {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.word-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
}

.word-chip {
  padding: 9px 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 999px;
  background: var(--upan-panel-bg);
  color: var(--upan-strong-text);
  font-size: 14px;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}

.word-chip:hover {
  border-color: var(--upan-ai-input-focus-border);
  background: var(--upan-surface-bg-hover);
  color: #d67298;
}

:global(.word-pool-modal) {
  width: min(720px, calc(100vw - 32px));
}

.word-pool-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.word-pool-section {
  padding: 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 12px;
  background: var(--upan-surface-bg);
}

.word-pool-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.word-pool-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.word-pool-count,
.word-pool-empty {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.word-pool-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.word-pool-chip {
  padding: 6px 10px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 999px;
  background: var(--upan-panel-bg);
  color: var(--upan-strong-text);
  font-size: 13px;
}

.word-pool-empty {
  margin-top: 12px;
}
</style>
