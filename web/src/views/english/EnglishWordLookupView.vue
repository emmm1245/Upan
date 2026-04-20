<!-- 这个文件用于渲染单词查询页的前端骨架。 -->
<template>
  <section class="english-page">
    <div class="lookup-layout">
      <section class="panel search-panel">
        <header class="panel-header">输入查询</header>
        <n-input
          v-model:value="keyword"
          placeholder="输入英文单词或短语，回车查询"
          size="large"
          clearable
          @keyup.enter="handleSearch"
        />
        <n-button type="primary" secondary class="search-button" :loading="searching" @click="handleSearch">
          查询
        </n-button>
        <div class="switch-row">
          <span class="switch-label">本地未命中时自动用 AI 查词</span>
          <n-switch v-model:value="aiFallbackEnabled" />
        </div>
        <div class="switch-row">
          <span class="switch-label">录入生词时自动核查并补录 AI 词典</span>
          <n-switch v-model:value="autoCheckAiDictionaryEnabled" />
        </div>
      </section>

      <section class="panel result-panel">
        <n-alert v-if="errorMessage" type="error" :show-icon="false">
          {{ errorMessage }}
        </n-alert>

        <div v-else-if="result && lookupStage === 'searching-ai'" class="result-card result-card-pending">
          <div class="result-main">
            <div>
              <div class="result-head">
                <h3 class="result-word">{{ result.word || '识别中...' }}</h3>
                <n-tag size="small" round type="warning">
                  AI 查词
                </n-tag>
              </div>
              <p class="result-translate">{{ formattedTranslate || '正在生成释义...' }}</p>
            </div>
            <n-button type="primary" disabled>
              加入生词
            </n-button>
          </div>
          <p class="result-note">{{ stageDescription }}</p>
        </div>

        <div v-else-if="lookupStage === 'searching-ai'" class="status-block">
          <div class="status-copy">
            <n-spin size="small" />
            <span class="status-title">{{ stageTitle }}</span>
            <p class="status-description">{{ stageDescription }}</p>
            <n-skeleton text :repeat="2" />
          </div>
        </div>

        <div v-else-if="result" class="result-card">
          <div class="result-main">
            <div>
              <div class="result-head">
                <h3 class="result-word">{{ result.word }}</h3>
                <n-tag size="small" round :type="resultTagType">
                  {{ resultTagText }}
                </n-tag>
              </div>
              <p class="result-translate">{{ formattedTranslate }}</p>
            </div>
            <div class="result-actions">
              <n-button
                v-if="resultMeta.source === 'ai-dictionary'"
                secondary
                :loading="deletingAiDictionary"
                @click="handleDeleteAiDictionary"
              >
                删除
              </n-button>
              <n-button type="primary" :loading="adding" @click="handleAddWord">加入生词</n-button>
            </div>
          </div>
        </div>

        <div v-else class="empty-state">
          <span class="empty-title">{{ hasSearched ? '未找到结果' : '等待查询' }}</span>
          <p class="empty-description">
            {{ emptyDescription }}
          </p>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, watch, ref } from 'vue'
import { NAlert, NButton, NInput, NSkeleton, NSpin, NSwitch, NTag, useMessage } from 'naive-ui'

import {
  checkEnglishWordAiDictionary,
  createEnglishWord,
  deleteEnglishAiDictionaryWord,
  fetchDictionaryWord,
  streamDictionaryWordByAi,
  type DictionaryLookupMeta,
  type DictionaryWord,
} from '../../app/api/english'
import {
  readEnglishAutoCheckAiDictionaryEnabled,
  writeEnglishAutoCheckAiDictionaryEnabled,
} from '../../app/utils/english-ai-dictionary'
import { getErrorMessage } from '../../app/utils/error'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'

type WordLookupDraft = {
  keyword: string
  result: DictionaryWord | null
  resultMeta: DictionaryLookupMeta
  errorMessage: string
  hasSearched: boolean
  aiFallbackEnabled: boolean
}

const WORD_LOOKUP_DRAFT_STORAGE_KEY = 'upan.english.word-lookup.draft'

const message = useMessage()
const keyword = ref('')
const result = ref<DictionaryWord | null>(null)
const resultMeta = ref<DictionaryLookupMeta>({
  source: 'none',
  aiTried: false,
  isValidWord: null,
})
const searching = ref(false)
const adding = ref(false)
const deletingAiDictionary = ref(false)
const errorMessage = ref('')
const hasSearched = ref(false)
const aiFallbackEnabled = ref(false)
const autoCheckAiDictionaryEnabled = ref(false)
const lookupStage = ref<'idle' | 'searching-local' | 'searching-ai'>('idle')

const stageTitle = computed(() => {
  if (lookupStage.value === 'searching-ai') {
    return '正在用 AI 判断词条'
  }

  return ''
})

const stageDescription = computed(() => {
  if (lookupStage.value === 'searching-ai') {
    return result.value?.translate
      ? 'AI 已确认是有效词条，正在继续输出释义。'
      : '本地未命中，正在用 AI 判断是否为有效英文词条。'
  }

  return ''
})

const formattedTranslate = computed(() => {
  if (!result.value?.translate) {
    return ''
  }

  const text = result.value.translate
  return text.replace(/(n\.|v\.|adj\.|adv\.|prep\.|conj\.|int\.|pron\.|num\.|art\.|vi\.|vt\.)/g, '\n$1').trim()
})

const resultTagText = computed(() => {
  if (resultMeta.value.source === 'ai') {
    return 'AI 查词'
  }

  if (resultMeta.value.source === 'ai-dictionary') {
    return 'AI词典'
  }

  return '本地词典'
})

const resultTagType = computed(() => (
  resultMeta.value.source === 'local' ? 'default' : 'warning'
))

const emptyDescription = computed(() => {
  if (!hasSearched.value) {
    return '输入英文单词后按回车，右侧会显示查询结果。'
  }

  if (resultMeta.value.aiTried && resultMeta.value.isValidWord === false) {
    return '本地词典未命中，AI 也未识别为有效英文单词。'
  }

  if (resultMeta.value.aiTried) {
    return '本地词典和 AI 查词都没有返回可展示的结果。'
  }

  return '本地词典里没有找到对应单词。'
})

watch(
  [keyword, result, resultMeta, errorMessage, hasSearched, aiFallbackEnabled, autoCheckAiDictionaryEnabled],
  () => {
    persistDraft()
  },
  { deep: true },
)

watch(autoCheckAiDictionaryEnabled, (value) => {
  writeEnglishAutoCheckAiDictionaryEnabled(value)
})

async function handleSearch() {
  const input = keyword.value.trim()

  if (!input) {
    message.warning('先输入一个单词。')
    return
  }

  searching.value = true
  lookupStage.value = 'searching-local'
  errorMessage.value = ''
  hasSearched.value = true

  try {
    const localResponse = await fetchDictionaryWord(input)

    if (localResponse.item) {
      result.value = localResponse.item
      resultMeta.value = localResponse.meta
      return
    }

    if (!aiFallbackEnabled.value) {
      result.value = null
      resultMeta.value = localResponse.meta
      return
    }

    lookupStage.value = 'searching-ai'
    result.value = {
      word: '',
      translate: '',
    }
    resultMeta.value = {
      source: 'none',
      aiTried: true,
      isValidWord: null,
    }

    await streamDictionaryWordByAi(
      { word: input },
      {
        onEvent(event) {
          if (event.name === 'status') {
            if (!event.data.isValidWord) {
              result.value = null
              resultMeta.value = {
                source: 'none',
                aiTried: true,
                isValidWord: false,
              }
            }
            return
          }

          if (event.name === 'word') {
            result.value = {
              word: event.data.text,
              translate: result.value?.translate ?? '',
            }
            resultMeta.value = {
              source: 'ai',
              aiTried: true,
              isValidWord: true,
            }
            return
          }

          if (event.name === 'translate-delta' && result.value) {
            result.value = {
              ...result.value,
              translate: `${result.value.translate}${event.data.text}`,
            }
          }

          if (event.name === 'final') {
            result.value = event.data.item
            resultMeta.value = event.data.meta
          }
        },
      },
    )
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '查询单词失败。')
    result.value = null
    resultMeta.value = {
      source: 'none',
      aiTried: false,
      isValidWord: null,
    }
  } finally {
    lookupStage.value = 'idle'
    searching.value = false
  }
}

async function handleAddWord() {
  if (!result.value) {
    return
  }

  adding.value = true

  try {
    await createEnglishWord({
      word: result.value.word,
      translate: result.value.translate,
    })
    message.success('已加入生词记录。')
    if (autoCheckAiDictionaryEnabled.value) {
      void triggerAiDictionaryCheck(result.value.word, result.value.translate)
    }
  } catch (error) {
    message.error(getErrorMessage(error, '加入生词失败。'))
  } finally {
    adding.value = false
  }
}

async function handleDeleteAiDictionary() {
  if (!result.value || resultMeta.value.source !== 'ai-dictionary') {
    return
  }

  deletingAiDictionary.value = true

  try {
    await deleteEnglishAiDictionaryWord(result.value.word)
    result.value = null
    resultMeta.value = {
      source: 'none',
      aiTried: false,
      isValidWord: null,
    }
    hasSearched.value = true
  } catch (error) {
    message.error(getErrorMessage(error, '删除 AI 词典失败。'))
  } finally {
    deletingAiDictionary.value = false
  }
}

function showAiDictionaryMessage(status: 'inserted' | 'invalid' | 'error' | 'skipped', errorMessageText: string) {
  if (status === 'inserted') {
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

async function triggerAiDictionaryCheck(word: string, translate: string) {
  try {
    const result = await checkEnglishWordAiDictionary({ word, translate })
    showAiDictionaryMessage(result.status, result.errorMessage)
  } catch (error) {
    message.error(getErrorMessage(error, 'AI 查词失败。'))
  }
}

function persistDraft() {
  const hasContent = (
    keyword.value.trim() ||
    result.value ||
    errorMessage.value ||
    hasSearched.value ||
    aiFallbackEnabled.value
  )

  if (!hasContent) {
    removeStorageValue(WORD_LOOKUP_DRAFT_STORAGE_KEY)
    return
  }

  const draft: WordLookupDraft = {
    keyword: keyword.value,
    result: result.value ? { ...result.value } : null,
    resultMeta: { ...resultMeta.value },
    errorMessage: errorMessage.value,
    hasSearched: hasSearched.value,
    aiFallbackEnabled: aiFallbackEnabled.value,
  }

  writeStorageValue(WORD_LOOKUP_DRAFT_STORAGE_KEY, JSON.stringify(draft))
}

function restoreDraft() {
  const rawValue = readStorageValue(WORD_LOOKUP_DRAFT_STORAGE_KEY)

  if (!rawValue) {
    return
  }

  try {
    const draft = JSON.parse(rawValue) as WordLookupDraft

    keyword.value = typeof draft.keyword === 'string' ? draft.keyword : ''
    result.value = isDictionaryWord(draft.result) ? draft.result : null
    resultMeta.value = isDictionaryLookupMeta(draft.resultMeta)
      ? draft.resultMeta
      : {
          source: 'none',
          aiTried: false,
          isValidWord: null,
        }
    errorMessage.value = typeof draft.errorMessage === 'string' ? draft.errorMessage : ''
    hasSearched.value = draft.hasSearched === true
    aiFallbackEnabled.value = draft.aiFallbackEnabled === true
  } catch {
    removeStorageValue(WORD_LOOKUP_DRAFT_STORAGE_KEY)
  }
}

function isDictionaryWord(value: unknown): value is DictionaryWord {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const word = value as Partial<DictionaryWord>
  return typeof word.word === 'string' && typeof word.translate === 'string'
}

function isDictionaryLookupMeta(value: unknown): value is DictionaryLookupMeta {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const meta = value as Partial<DictionaryLookupMeta>
  const isValidSource = meta.source === 'none' || meta.source === 'local' || meta.source === 'ai' || meta.source === 'ai-dictionary'
  const isValidAiTried = typeof meta.aiTried === 'boolean'
  const isValidWord =
    meta.isValidWord === null ||
    meta.isValidWord === true ||
    meta.isValidWord === false

  return isValidSource && isValidAiTried && isValidWord
}

restoreDraft()
autoCheckAiDictionaryEnabled.value = readEnglishAutoCheckAiDictionaryEnabled()

</script>

<style scoped>
.lookup-layout {
  display: grid;
  grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
  gap: 18px;
}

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

.search-button {
  margin-top: 14px;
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

.result-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.result-card,
.status-block,
.empty-state {
  padding: 0;
}

.result-card-pending {
  min-height: 160px;
}

.status-block {
  display: flex;
  align-items: stretch;
  justify-content: center;
  min-height: 160px;
}

.status-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  width: 100%;
  min-height: 160px;
}

.status-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.status-description {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.result-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.result-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.result-word {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
}

.result-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.result-translate {
  margin: 10px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
  white-space: pre-line;
}

.result-note,
.empty-description {
  margin: 12px 0 0;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.empty-title {
  display: inline-block;
  font-size: 14px;
  font-weight: 600;
}

@media (max-width: 960px) {
  .lookup-layout {
    grid-template-columns: 1fr;
  }
}
</style>
