<!-- 这个文件用于渲染数学题目生成页并管理本地抽题与 AI 工作区。 -->
<template>
  <section class="math-practice-page">
    <div v-if="isAiWorkspace" class="toolbar-actions">
      <n-tag size="small" type="default">{{ aiStageLabel }}</n-tag>
      <n-button
        v-if="mathPracticeStore.status === 'error'"
        secondary
        :disabled="retrying"
        :loading="retrying"
        @click="handleRetry"
      >
        重新生成
      </n-button>
      <n-button secondary @click="handleClearAiWorkspace">
        清空结果
      </n-button>
      <n-button
        type="primary"
        :disabled="!currentAiItem || mathPracticeStore.status !== 'ready' || mathPracticeStore.saved"
        :loading="reviewing"
        @click="handleSaveAiFavorite"
      >
        {{ mathPracticeStore.saved ? '已收藏' : '收藏到本地' }}
      </n-button>
    </div>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <section v-if="!isAiWorkspace" class="control-panel">
      <div class="control-group">
        <span class="group-label">出题方式</span>
        <n-space :size="10">
          <n-button
            v-for="option in modeOptions"
            :key="option.value"
            :type="practiceMode === option.value ? 'primary' : 'default'"
            :secondary="practiceMode !== option.value"
            @click="handleModeChange(option.value)"
          >
            {{ option.label }}
          </n-button>
        </n-space>
      </div>

      <div class="control-group">
        <span class="group-label">标签筛选</span>
        <n-checkbox-group v-model:value="selectedTagIds">
          <div class="tag-check-list">
            <n-checkbox
              v-for="tag in tagOptions"
              :key="tag.id"
              :value="tag.id"
              :disabled="loadingTags || loadingAction"
            >
              {{ tag.name }}
            </n-checkbox>
          </div>
        </n-checkbox-group>
      </div>

      <div v-if="practiceMode === 'ai'" class="control-group">
        <span class="group-label">AI 来源</span>
        <n-space :size="10">
          <n-button
            v-for="option in aiSourceOptions"
            :key="option.value"
            :type="aiSource === option.value ? 'primary' : 'default'"
            :secondary="aiSource !== option.value"
            @click="aiSource = option.value"
          >
            {{ option.label }}
          </n-button>
        </n-space>
      </div>

      <div v-if="practiceMode === 'ai'" class="control-group">
        <span class="group-label">时间范围</span>
        <div class="range-row">
          <n-space :size="10">
            <n-button
              :type="useDateRange ? 'default' : 'primary'"
              :secondary="useDateRange"
              @click="handleDateRangeModeChange(false)"
            >
              不限时间
            </n-button>
            <n-button
              :type="useDateRange ? 'primary' : 'default'"
              :secondary="!useDateRange"
              @click="handleDateRangeModeChange(true)"
            >
              自定义时间
            </n-button>
          </n-space>
          <n-date-picker
            v-if="useDateRange"
            v-model:value="selectedDateRange"
            type="daterange"
            clearable
            :disabled="loadingAction"
          />
        </div>
      </div>

      <div class="control-actions">
        <n-button secondary @click="showAnswer = false">
          重置答案区
        </n-button>
        <n-button type="primary" :loading="loadingAction" @click="handleGenerate">
          {{ practiceMode === 'local' ? '抽取本地错题' : '生成 AI 题目' }}
        </n-button>
      </div>
    </section>

    <template v-else>
      <section class="content-card workspace-card">
        <n-alert v-if="mathPracticeStore.errorMessage" type="error" :show-icon="false" class="top-alert">
          {{ mathPracticeStore.errorMessage }}
        </n-alert>

        <div v-if="currentAiItem" class="workspace-meta">
          <div>
            <h3 class="card-title">AI 题目工作区</h3>
            <p class="workspace-summary">
              来源：{{ aiSourceLabel }} · 标签 {{ currentAiItem.usedTagNames.length }} 个 · 素材 {{ currentAiItem.references.length }} 条
            </p>
          </div>
          <div class="card-meta">
            <n-tag size="small" round>{{ aiSourceLabel }}</n-tag>
            <n-tag v-for="tag in currentAiItem.usedTagNames" :key="tag" size="small" round>{{ tag }}</n-tag>
          </div>
        </div>

        <div v-if="mathPracticeStore.status === 'generating'" class="streaming-banner">
          <n-spin size="small" />
          <span>{{ stageBanner }}</span>
        </div>
      </section>

      <section class="content-card practice-workspace">
        <article class="practice-section">
          <div class="card-header">
            <div>
              <h3 class="card-title">题目</h3>
            </div>
          </div>

          <div class="markdown-panel">
            <app-markdown-renderer :content="currentAiItem?.questionMd ?? ''" empty-text="题目生成后，这里开始显示正文。" />
          </div>

          <div class="question-meta">
            <div class="tag-list">
              <n-tag v-for="tag in currentAiItem?.usedTagNames ?? []" :key="tag" size="small" round>{{ tag }}</n-tag>
            </div>
            <span class="review-copy">素材时间：{{ dateRangeLabel }}</span>
          </div>
        </article>

        <article class="practice-section practice-section--answer answer-card">
          <div class="card-header">
            <div>
              <h3 class="card-title">答案解析</h3>
            </div>
            <n-button secondary :disabled="!hasAiAnswerContent" @click="toggleAiAnswer">
              {{ mathPracticeStore.showAnswer ? '隐藏答案' : '显示答案' }}
            </n-button>
          </div>

          <div v-if="mathPracticeStore.showAnswer && hasAiAnswerContent" class="markdown-panel">
            <app-markdown-renderer :content="currentAiItem?.answerMd ?? ''" />
          </div>

          <div v-else class="answer-placeholder">
            <span>{{ aiAnswerPlaceholderText }}</span>
          </div>
        </article>
      </section>

      <section class="action-bar">
        <n-button secondary :loading="loadingAction" @click="handleGenerate">
          换一题
        </n-button>
        <n-button secondary :disabled="!hasAiReferences" @click="toggleAiReferences">
          {{ mathPracticeStore.showReferences ? '收起参考内容' : `查看参考内容（${currentAiItem?.references.length ?? 0}）` }}
        </n-button>
      </section>

      <article v-if="currentAiItem && mathPracticeStore.showReferences" class="content-card reference-card">
        <div class="card-header">
          <div>
            <h3 class="card-title">参考内容</h3>
          </div>
          <div class="card-meta">
            <n-tag size="small" round>{{ currentAiItem.references.length }} 条素材</n-tag>
          </div>
        </div>

        <div class="reference-list">
          <section v-for="reference in currentAiItem.references" :key="reference.id" class="reference-entry">
            <div class="reference-head">
              <div class="reference-title-wrap">
                <strong class="reference-title">参考素材</strong>
                <div class="tag-list">
                  <n-tag size="small" round>{{ reference.type === 'point' ? '知识点' : '错题' }}</n-tag>
                  <n-tag v-for="tagName in reference.tagNames" :key="tagName" size="small" round>{{ tagName }}</n-tag>
                </div>
              </div>
            </div>

            <div class="markdown-panel reference-markdown">
              <app-markdown-renderer :content="reference.contentMd" empty-text="素材正文为空。" />
            </div>

            <div class="reference-actions">
              <n-button
                v-if="reference.answerMd"
                size="small"
                secondary
                @click="toggleReferenceAnswer(reference.id)"
              >
                {{ expandedReferenceAnswerIds.includes(reference.id) ? '收起原解析' : '查看原解析' }}
              </n-button>
              <n-button
                v-if="reference.pitfallMd"
                size="small"
                secondary
                @click="toggleReferencePitfall(reference.id)"
              >
                {{ expandedReferencePitfallIds.includes(reference.id) ? '收起易错点' : '查看易错点' }}
              </n-button>
            </div>

            <div v-if="expandedReferenceAnswerIds.includes(reference.id)" class="reference-extra">
              <div class="reference-extra-title">原解析</div>
              <div class="markdown-panel reference-markdown">
                <app-markdown-renderer :content="reference.answerMd" />
              </div>
            </div>

            <div v-if="expandedReferencePitfallIds.includes(reference.id)" class="reference-extra">
              <div class="reference-extra-title">易错点</div>
              <div class="markdown-panel reference-markdown">
                <app-markdown-renderer :content="reference.pitfallMd" />
              </div>
            </div>
          </section>
        </div>
      </article>
    </template>

    <template v-if="practiceMode === 'local'">
      <section class="content-card practice-workspace">
        <article class="practice-section">
          <div class="card-header">
            <div>
              <h3 class="card-title">题目</h3>
            </div>
            <div class="card-meta">
              <n-tag size="small" round>{{ practiceModeLabel }}</n-tag>
              <n-tag v-if="currentItem" size="small" round>{{ currentItem.tags.length }} 个标签</n-tag>
            </div>
          </div>

          <div class="markdown-panel">
            <app-markdown-renderer :content="currentItem?.contentMd ?? ''" :empty-text="questionEmptyText" />
          </div>

          <div v-if="currentItem" class="question-meta">
            <div class="tag-list">
              <n-tag v-for="tag in currentItem.tags" :key="tag.id" size="small" round>{{ tag.name }}</n-tag>
            </div>
            <span class="review-copy">
              下次复习：{{ formatDateTime(currentReviewStats?.nextReviewAt ?? '') }}
            </span>
          </div>
        </article>

        <article class="practice-section practice-section--answer answer-card">
          <div class="card-header">
            <div>
              <h3 class="card-title">答案</h3>
            </div>
            <n-button secondary :disabled="!hasAnswerContent" @click="showAnswer = !showAnswer">
              {{ showAnswer ? '隐藏答案' : '显示答案' }}
            </n-button>
          </div>

          <div v-if="showAnswer && hasAnswerContent" class="markdown-panel">
            <app-markdown-renderer :content="answerContent" />
          </div>

          <div v-else class="answer-placeholder">
            <span>{{ answerPlaceholderText }}</span>
          </div>
        </article>
      </section>

      <section class="action-bar">
        <n-button type="error" secondary :disabled="!currentItem || loadingAction" @click="handleReview('again')">不会</n-button>
        <n-button type="warning" secondary :disabled="!currentItem || loadingAction" @click="handleReview('hard')">模糊会</n-button>
        <n-button type="primary" :disabled="!currentItem || loadingAction" :loading="reviewing" @click="handleReview('good')">会</n-button>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NAlert, NButton, NCheckbox, NCheckboxGroup, NDatePicker, NSpace, NSpin, NTag, useMessage } from 'naive-ui'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'
import {
  createMathAiFavorite,
  fetchMathTags,
  pickMathPracticeLocal,
  submitMathPracticeReview,
  type MathPracticeItemRecord,
  type MathReviewStatsRecord,
  type MathTagRecord,
} from '../../app/api/math'
import { useMathPracticeStore } from '../../app/store/math-practice'
import { formatDateOnly, formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'

type PracticeMode = 'local' | 'ai'
type AiSource = 'point' | 'mistake'
type ReviewRating = 'again' | 'hard' | 'good'

const modeOptions: { label: string; value: PracticeMode }[] = [
  { label: '本地错题', value: 'local' },
  { label: 'AI 生成', value: 'ai' },
]

const aiSourceOptions: { label: string; value: AiSource }[] = [
  { label: '基于知识点', value: 'point' },
  { label: '基于错题', value: 'mistake' },
]

const message = useMessage()
const mathPracticeStore = useMathPracticeStore()
const tagOptions = ref<MathTagRecord[]>([])
const loadingTags = ref(false)
const loadingAction = ref(false)
const reviewing = ref(false)
const retrying = ref(false)
const errorMessage = ref('')
const practiceMode = ref<PracticeMode>('local')
const aiSource = ref<AiSource>('point')
const useDateRange = ref(false)
const selectedDateRange = ref<[number, number] | null>(null)
const selectedTagIds = ref<string[]>([])
const showAnswer = ref(false)
const currentItem = ref<MathPracticeItemRecord | null>(null)
const currentReviewStats = ref<MathReviewStatsRecord | null>(null)
const expandedReferenceAnswerIds = ref<string[]>([])
const expandedReferencePitfallIds = ref<string[]>([])

const currentAiItem = computed(() => mathPracticeStore.item)
const isAiWorkspace = computed(() => practiceMode.value === 'ai' && mathPracticeStore.viewMode === 'workspace')
const practiceModeLabel = computed(() => (
  practiceMode.value === 'local' ? '本地错题' : 'AI 生成'
))
const aiSourceLabel = computed(() => (
  aiSource.value === 'point' ? '基于知识点' : '基于错题'
))
const dateRangeLabel = computed(() => {
  if (!useDateRange.value || !selectedDateRange.value) {
    return '不限时间'
  }

  const [start, end] = selectedDateRange.value
  return `${formatDateOnly(start)} ~ ${formatDateOnly(end)}`
})
const answerContent = computed(() => currentItem.value?.answerMd ?? '')
const hasAnswerContent = computed(() => answerContent.value.trim().length > 0)
const questionEmptyText = computed(() => (
  practiceMode.value === 'local'
    ? '先选择标签并点击“抽取本地错题”。'
    : '先选择来源和标签，再点击“生成 AI 题目”。'
))
const answerPlaceholderText = computed(() => {
  if (!currentItem.value) {
    return '抽到题目后，这里显示答案。'
  }

  if (!hasAnswerContent.value) {
    return '当前题目还没有可用解析。'
  }

  return '答案区默认收起，点击“显示答案”后展开。'
})
const hasAiAnswerContent = computed(() => (currentAiItem.value?.answerMd ?? '').trim().length > 0)
const hasAiReferences = computed(() => (currentAiItem.value?.references.length ?? 0) > 0)
const aiAnswerPlaceholderText = computed(() => {
  if (!currentAiItem.value) {
    return 'AI 题目生成后，这里显示答案解析。'
  }

  if (!hasAiAnswerContent.value) {
    return mathPracticeStore.status === 'generating' ? '答案解析生成中...' : '当前题目还没有可用解析。'
  }

  return '答案区默认展开，也可以手动收起。'
})
const aiStageLabel = computed(() => {
  if (mathPracticeStore.saved) {
    return '已收藏'
  }

  if (mathPracticeStore.status === 'error') {
    return '生成失败'
  }

  if (mathPracticeStore.generatingStage === 'question') {
    return '题目生成中'
  }

  if (mathPracticeStore.generatingStage === 'answer') {
    return '解析生成中'
  }

  if (mathPracticeStore.status === 'ready') {
    return '生成完成'
  }

  return '等待开始'
})
const stageBanner = computed(() => (
  mathPracticeStore.generatingStage === 'answer' ? '正在生成答案解析...' : '正在生成题目...'
))

onMounted(() => {
  mathPracticeStore.restorePersistedState()
  void loadTags()

  const form = mathPracticeStore.hydrateForm()
  aiSource.value = form.aiSource
  selectedTagIds.value = form.selectedTagIds
  useDateRange.value = form.useDateRange
  selectedDateRange.value = form.selectedDateRange

  if (mathPracticeStore.viewMode === 'workspace') {
    practiceMode.value = 'ai'
    void mathPracticeStore.ensureGenerationRunning()
  }
})

async function loadTags() {
  loadingTags.value = true

  try {
    const items = await fetchMathTags()
    tagOptions.value = items

    if (selectedTagIds.value.length === 0) {
      const defaultTag = items.find((item) => item.name === '导数与微分')
      selectedTagIds.value = defaultTag ? [defaultTag.id] : []
    }
  } catch (error) {
    message.error(getErrorMessage(error, '读取数学标签失败。'))
  } finally {
    loadingTags.value = false
  }
}

function handleModeChange(mode: PracticeMode) {
  practiceMode.value = mode
  errorMessage.value = ''
  showAnswer.value = false

  if (mode === 'ai') {
    currentItem.value = null
    currentReviewStats.value = null

    const form = mathPracticeStore.hydrateForm()
    aiSource.value = form.aiSource
    selectedTagIds.value = form.selectedTagIds
    useDateRange.value = form.useDateRange
    selectedDateRange.value = form.selectedDateRange
    return
  }

  currentItem.value = null
  currentReviewStats.value = null
}

function handleDateRangeModeChange(enabled: boolean) {
  useDateRange.value = enabled

  if (!enabled) {
    selectedDateRange.value = null
  }
}

async function handleGenerate() {
  errorMessage.value = ''
  showAnswer.value = false

  if (practiceMode.value === 'ai') {
    loadingAction.value = true

    try {
      mathPracticeStore.startGenerationSession({
        aiSource: aiSource.value,
        selectedTagIds: selectedTagIds.value,
        useDateRange: useDateRange.value,
        selectedDateRange: selectedDateRange.value,
        dateRangeStart: getDateRangeStart(),
        dateRangeEnd: getDateRangeEnd(),
      })
      expandedReferenceAnswerIds.value = []
      expandedReferencePitfallIds.value = []
      currentItem.value = null
      currentReviewStats.value = null
      await mathPracticeStore.ensureGenerationRunning()
    } catch (error) {
      errorMessage.value = getErrorMessage(error, 'AI 出题失败。')
    } finally {
      loadingAction.value = false
    }

    return
  }

  loadingAction.value = true

  try {
    const item = await pickMathPracticeLocal(selectedTagIds.value)
    currentItem.value = item
    currentReviewStats.value = item?.reviewStats ?? null

    if (!item) {
      message.warning('当前标签条件下还没有可用错题。')
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '抽题失败。')
  } finally {
    loadingAction.value = false
  }
}

async function handleRetry() {
  retrying.value = true

  try {
    await mathPracticeStore.retryGeneration()
  } finally {
    retrying.value = false
  }
}

function handleClearAiWorkspace() {
  mathPracticeStore.clearWorkflow()
  expandedReferenceAnswerIds.value = []
  expandedReferencePitfallIds.value = []
}

async function handleReview(rating: ReviewRating) {
  if (!currentItem.value) {
    return
  }

  reviewing.value = true
  loadingAction.value = true
  errorMessage.value = ''

  try {
    await submitMathPracticeReview({
      itemId: currentItem.value.id,
      rating,
    })
    message.success('复习反馈已保存。需要时再手动抽题。')
    currentItem.value = null
    currentReviewStats.value = null
    showAnswer.value = false
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '保存复习反馈失败。')
  } finally {
    reviewing.value = false
    loadingAction.value = false
  }
}

async function handleSaveAiFavorite() {
  if (!currentAiItem.value) {
    return
  }

  reviewing.value = true
  errorMessage.value = ''

  try {
    await createMathAiFavorite({
      contentMd: currentAiItem.value.questionMd,
      answerMd: currentAiItem.value.answerMd,
      tagIds: matchTagIdsByName(currentAiItem.value.usedTagNames),
    })
    mathPracticeStore.markSaved()
    message.success('AI 题已收藏到本地。')
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '收藏 AI 题失败。')
  } finally {
    reviewing.value = false
  }
}

function matchTagIdsByName(tagNames: string[]) {
  const wanted = new Set(tagNames)

  return tagOptions.value
    .filter((tag) => wanted.has(tag.name))
    .map((tag) => tag.id)
    .slice(0, 3)
}

function getDateRangeStart() {
  if (!useDateRange.value || !selectedDateRange.value) {
    return ''
  }

  return new Date(selectedDateRange.value[0]).toISOString()
}

function getDateRangeEnd() {
  if (!useDateRange.value || !selectedDateRange.value) {
    return ''
  }

  const endDate = new Date(selectedDateRange.value[1])
  endDate.setHours(23, 59, 59, 999)

  return endDate.toISOString()
}

function toggleAiAnswer() {
  mathPracticeStore.setShowAnswer(!mathPracticeStore.showAnswer)
}

function toggleAiReferences() {
  mathPracticeStore.setShowReferences(!mathPracticeStore.showReferences)
}

function toggleReferenceAnswer(referenceId: string) {
  expandedReferenceAnswerIds.value = expandedReferenceAnswerIds.value.includes(referenceId)
    ? expandedReferenceAnswerIds.value.filter((item) => item !== referenceId)
    : [...expandedReferenceAnswerIds.value, referenceId]
}

function toggleReferencePitfall(referenceId: string) {
  expandedReferencePitfallIds.value = expandedReferencePitfallIds.value.includes(referenceId)
    ? expandedReferencePitfallIds.value.filter((item) => item !== referenceId)
    : [...expandedReferencePitfallIds.value, referenceId]
}
</script>

<style scoped>
.math-practice-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.control-panel,
.content-card {
  padding: 24px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.workspace-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.workspace-meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.workspace-summary {
  margin: 10px 0 0;
  color: var(--upan-soft-text);
}

.top-alert {
  margin-bottom: 2px;
}

.control-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.control-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.group-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.tag-check-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
}

.control-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.range-row {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.streaming-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
  color: var(--upan-muted-text);
}

.practice-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.practice-workspace {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding-top: 20px;
  padding-bottom: 20px;
}

.practice-section {
  display: flex;
  flex-direction: column;
}

.practice-section + .practice-section {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.practice-section--answer {
  min-height: 220px;
}

.card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.card-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.markdown-panel {
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
}

.question-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.review-copy {
  font-size: 12px;
  color: var(--upan-soft-text);
  white-space: nowrap;
}

.answer-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 140px;
  margin-top: 18px;
  border: 1px dashed var(--upan-panel-border);
  border-radius: 16px;
  color: var(--upan-soft-text);
  background: var(--upan-surface-bg);
}

.action-bar {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.reference-card {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.reference-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.reference-entry {
  padding: 18px 0;
}

.reference-entry + .reference-entry {
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.reference-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.reference-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.reference-title {
  color: var(--upan-strong-text);
  font-size: 15px;
}

.reference-markdown {
  margin-top: 12px;
}

.reference-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.reference-extra {
  margin-top: 16px;
}

.reference-extra-title {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

@media (max-width: 960px) {
  .control-panel,
  .content-card {
    padding: 20px;
  }

  .toolbar-actions,
  .control-actions,
  .action-bar {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .workspace-meta,
  .card-header,
  .question-meta {
    flex-direction: column;
    align-items: flex-start;
  }

  .practice-workspace {
    padding-top: 18px;
    padding-bottom: 18px;
  }

  .card-meta {
    justify-content: flex-start;
  }
}
</style>
