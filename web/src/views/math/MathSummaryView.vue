<!-- 这个文件用于渲染数学总结页，支持错题、知识点和 AI 收藏题的查看、编辑与删除。 -->
<template>
  <section class="math-summary-page">
    <n-button secondary @click="handleBack">返回总览</n-button>

    <section class="panel filter-panel">
      <div class="filter-row">
        <div class="filter-group mode-group">
          <span class="filter-label">查看内容</span>
          <n-space :size="10">
            <n-button
              v-for="option in modeOptions"
              :key="option.value"
              :type="activeMode === option.value ? 'primary' : 'default'"
              :secondary="activeMode !== option.value"
              @click="handleModeChange(option.value)"
            >
              {{ option.label }}
            </n-button>
          </n-space>
        </div>

        <div class="filter-group search-group">
          <span class="filter-label">关键词</span>
          <n-input
            v-model:value="keyword"
            placeholder="输入关键词后点查询"
            clearable
            @keyup.enter="handleSearch"
          />
        </div>
      </div>

      <div class="filter-group">
        <div class="field-header">
          <span class="filter-label">标签筛选</span>
          <n-button text @click="handleClearTags">清空标签</n-button>
        </div>
        <n-checkbox-group v-model:value="selectedTagIds">
          <div class="tag-check-list">
            <n-checkbox
              v-for="tag in tags"
              :key="tag.id"
              :value="tag.id"
            >
              {{ tag.name }}
            </n-checkbox>
          </div>
        </n-checkbox-group>
      </div>

      <div class="filter-group">
        <span class="filter-label">日期筛选</span>
        <div class="date-filter-row">
          <n-space :size="10">
            <n-button
              v-for="option in dateShortcutOptions"
              :key="option.value"
              :type="activeDateShortcut === option.value ? 'primary' : 'default'"
              :secondary="activeDateShortcut !== option.value"
              @click="handleDateShortcut(option.value)"
            >
              {{ option.label }}
            </n-button>
          </n-space>
          <n-date-picker
            v-model:value="dateRange"
            type="daterange"
            clearable
            class="date-range-picker"
            @update:value="handleDateRangeChange"
          />
        </div>
      </div>

      <div class="filter-actions">
        <n-button secondary @click="handleReset">重置</n-button>
        <n-button type="primary" :loading="loading" @click="handleSearch">查询</n-button>
      </div>
    </section>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <section class="panel list-panel">
      <div class="panel-header">
        <h3 class="panel-title">{{ activeModeLabel }}</h3>
        <span class="panel-count">{{ total }} 条</span>
      </div>

      <div v-if="loading" class="loading-state">
        <n-spin size="small" />
      </div>

      <div v-else-if="items.length === 0" class="empty-state">
        当前条件下还没有内容。
      </div>

      <div v-else class="item-list">
        <article v-for="item in items" :key="item.id" class="item-card">
          <div class="item-main">
            <div class="item-meta">
              <div class="tag-list">
                <n-tag size="small" :type="getTypeTagType(item)" round>{{ getTypeLabel(item) }}</n-tag>
                <n-tag v-for="tag in item.tags" :key="tag.id" size="small" round>{{ tag.name }}</n-tag>
              </div>
              <span class="item-date">记录于 {{ formatDateTime(item.recordedAt) }}</span>
            </div>

            <div class="item-content item-content--primary">
              <app-markdown-renderer :content="item.contentMd" empty-text="暂无正文。" />
            </div>

            <div v-if="showAnswerBlock(item)" class="item-answer">
              <span class="answer-label">答案</span>
              <div class="item-content item-content--secondary">
                <app-markdown-renderer :content="item.answerMd" empty-text="暂无解析。" />
              </div>
            </div>

            <div v-if="showPitfallBlock(item)" class="item-answer">
              <span class="answer-label">易错</span>
              <div class="item-content item-content--secondary">
                <app-markdown-renderer :content="item.pitfallMd" empty-text="暂无易错。" />
              </div>
            </div>
          </div>

          <div class="item-actions">
            <n-button secondary @click="handleEdit(item)">编辑</n-button>
            <n-popconfirm @positive-click="() => handleDelete(item)">
              <template #trigger>
                <n-button type="error" secondary :loading="deletingId === item.id">删除</n-button>
              </template>
              {{ getDeleteConfirmText(item) }}
            </n-popconfirm>
          </div>
        </article>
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

    <n-modal
      v-model:show="showEditModal"
      preset="card"
      class="edit-modal"
      :title="editModalTitle"
      :bordered="false"
      :mask-closable="false"
    >
      <div v-if="editingItem" class="edit-modal-body">
        <section class="edit-form-panel">
          <n-form label-placement="top">
            <n-form-item v-if="showRecordedAtField" label="记录时间">
              <n-date-picker
                v-model:value="draftRecordedAt"
                type="datetime"
                clearable
                :disabled="savingEdit"
              />
            </n-form-item>

            <n-form-item :label="editingItem.type === 'point' ? '知识点正文' : '题目正文'">
              <n-input
                v-model:value="draftContent"
                type="textarea"
                :autosize="{ minRows: 8, maxRows: 16 }"
                :placeholder="editingItem.type === 'point' ? '知识点正文不能为空。' : '题目正文不能为空。'"
              />
            </n-form-item>

            <n-form-item v-if="showAnswerField" label="答案">
              <n-input
                v-model:value="draftAnswer"
                type="textarea"
                :autosize="{ minRows: 6, maxRows: 12 }"
                placeholder="可选填写答案或解析。"
              />
            </n-form-item>

            <n-form-item v-if="showPitfallField" label="易错">
              <n-input
                v-model:value="draftPitfall"
                type="textarea"
                :autosize="{ minRows: 4, maxRows: 8 }"
                placeholder="可选填写这道题最容易踩的点。"
              />
            </n-form-item>

            <n-form-item label="标签">
              <div class="readonly-tags">
                <n-tag size="small" :type="getTypeTagType(editingItem)" round>{{ getTypeLabel(editingItem) }}</n-tag>
                <n-tag v-for="tag in editingItem.tags" :key="tag.id" size="small" round>{{ tag.name }}</n-tag>
                <n-text depth="3">编辑阶段标签只读。</n-text>
              </div>
            </n-form-item>
          </n-form>
        </section>

        <section class="edit-preview-panel">
          <div class="preview-block">
            <header class="preview-title">{{ editingItem.type === 'point' ? '正文预览' : '题目预览' }}</header>
            <div class="preview-body">
              <app-markdown-renderer :content="draftContent" empty-text="这里会显示内容预览。" />
            </div>
          </div>

          <div v-if="showAnswerField" class="preview-block">
            <header class="preview-title">答案预览</header>
            <div class="preview-body">
              <app-markdown-renderer :content="draftAnswer" empty-text="这里会显示答案预览。" />
            </div>
          </div>

          <div v-if="showPitfallField" class="preview-block">
            <header class="preview-title">易错预览</header>
            <div class="preview-body">
              <app-markdown-renderer :content="draftPitfall" empty-text="这里会显示易错预览。" />
            </div>
          </div>

          <div v-if="showRecordedAtField" class="preview-block">
            <header class="preview-title">记录时间</header>
            <div class="preview-body preview-text">
              {{ formatDisplayDateTime(draftRecordedAt) }}
            </div>
          </div>
        </section>
      </div>

      <template #footer>
        <div class="modal-footer">
          <n-button secondary @click="handleCancelEdit">取消</n-button>
          <n-button type="primary" :loading="savingEdit" @click="handleSaveEdit">保存修改</n-button>
        </div>
      </template>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NCheckbox,
  NCheckboxGroup,
  NDatePicker,
  NForm,
  NFormItem,
  NInput,
  NModal,
  NPagination,
  NPopconfirm,
  NSpace,
  NSpin,
  NTag,
  NText,
  useMessage,
} from 'naive-ui'
import { useRoute, useRouter } from 'vue-router'

import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'
import {
  deleteMathGeneratedFavorite,
  deleteMathMistake,
  deleteMathPoint,
  fetchMathMistakes,
  fetchMathPoints,
  fetchMathTags,
  type MathItemRecord,
  type MathTagRecord,
  updateMathGeneratedFavorite,
  updateMathMistake,
  updateMathPoint,
} from '../../app/api/math'
import { formatDateTime, formatDisplayDateTime, toIsoDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'

type SummaryMode = 'mistakes' | 'points'
type DateShortcut = 'today' | 'yesterday' | 'recent-3d' | ''
type DateRangeValue = [number, number] | null

const modeOptions: { label: string; value: SummaryMode }[] = [
  { label: '错题本', value: 'mistakes' },
  { label: '知识点', value: 'points' },
]

const dateShortcutOptions: { label: string; value: Exclude<DateShortcut, ''> }[] = [
  { label: '今日', value: 'today' },
  { label: '昨日', value: 'yesterday' },
  { label: '前3日', value: 'recent-3d' },
]

const route = useRoute()
const router = useRouter()
const message = useMessage()
const activeMode = ref<SummaryMode>('mistakes')
const keyword = ref('')
const selectedTagIds = ref<string[]>([])
const dateRange = ref<DateRangeValue>(null)
const activeDateShortcut = ref<DateShortcut>('')
const tags = ref<MathTagRecord[]>([])
const items = ref<MathItemRecord[]>([])
const loading = ref(false)
const deletingId = ref('')
const errorMessage = ref('')
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)

const showEditModal = ref(false)
const savingEdit = ref(false)
const editingItem = ref<MathItemRecord | null>(null)
const draftContent = ref('')
const draftAnswer = ref('')
const draftPitfall = ref('')
const draftRecordedAt = ref<number | null>(Date.now())

const activeModeLabel = computed(() => (
  activeMode.value === 'mistakes' ? '错题本' : '知识点'
))

const editModalTitle = computed(() => {
  if (!editingItem.value) {
    return ''
  }

  return `编辑${getTypeLabel(editingItem.value)}`
})

const showAnswerField = computed(() => (
  editingItem.value?.type === 'mistake' || editingItem.value?.type === 'generated_favorite'
))

const showPitfallField = computed(() => editingItem.value?.type === 'mistake')
const showRecordedAtField = computed(() => (
  editingItem.value?.type === 'mistake' || editingItem.value?.type === 'point'
))

onMounted(() => {
  syncModeFromRoute()
  void loadTags()
  void loadItems()
})

watch(() => [route.path, route.query.mode], () => {
  syncModeFromRoute()
  void loadItems()
})

function syncModeFromRoute() {
  if (route.path === '/math/points-book') {
    activeMode.value = 'points'
    return
  }

  if (route.path === '/math/mistakes-book') {
    activeMode.value = 'mistakes'
    return
  }

  const routeMode = typeof route.query.mode === 'string' ? route.query.mode : ''

  activeMode.value = routeMode === 'points' ? 'points' : 'mistakes'
}

async function loadTags() {
  try {
    tags.value = await fetchMathTags()
  } catch (error) {
    message.error(getErrorMessage(error, '读取数学标签失败。'))
  }
}

async function loadItems() {
  loading.value = true
  errorMessage.value = ''
  const [dateRangeStart, dateRangeEnd] = resolveDateRangeParams()

  try {
    const data = activeMode.value === 'mistakes'
      ? await fetchMathMistakes({
          keyword: keyword.value,
          tagIds: selectedTagIds.value,
          dateRangeStart,
          dateRangeEnd,
          page: page.value,
          pageSize: pageSize.value,
          includeFavorites: true,
        })
      : await fetchMathPoints({
          keyword: keyword.value,
          tagIds: selectedTagIds.value,
          dateRangeStart,
          dateRangeEnd,
          page: page.value,
          pageSize: pageSize.value,
        })

    items.value = data.items
    total.value = data.total
    page.value = data.page
    pageSize.value = data.pageSize
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取列表失败。')
  } finally {
    loading.value = false
  }
}

function handleModeChange(mode: SummaryMode) {
  page.value = 1
  void router.push(mode === 'mistakes' ? '/math/mistakes-book' : '/math/points-book')
}

function handleBack() {
  void router.push('/math?tab=overview')
}

function handleClearTags() {
  selectedTagIds.value = []
}

function handleReset() {
  keyword.value = ''
  selectedTagIds.value = []
  dateRange.value = null
  activeDateShortcut.value = ''
  page.value = 1
  void loadItems()
}

function handleSearch() {
  page.value = 1
  void loadItems()
}

function handleDateRangeChange(value: number | [number, number] | null) {
  dateRange.value = Array.isArray(value) ? value : null
  activeDateShortcut.value = ''
}

function handleDateShortcut(shortcut: Exclude<DateShortcut, ''>) {
  activeDateShortcut.value = shortcut
  dateRange.value = buildShortcutRange(shortcut)
  page.value = 1
  void loadItems()
}

function handlePageChange(value: number) {
  page.value = value
  void loadItems()
}

function handlePageSizeChange(value: number) {
  pageSize.value = value
  page.value = 1
  void loadItems()
}

function handleEdit(item: MathItemRecord) {
  editingItem.value = item
  draftContent.value = item.contentMd
  draftAnswer.value = item.answerMd
  draftPitfall.value = item.pitfallMd
  draftRecordedAt.value = item.recordedAt ? new Date(item.recordedAt).getTime() : Date.now()
  showEditModal.value = true
}

function handleCancelEdit() {
  showEditModal.value = false
  editingItem.value = null
  draftContent.value = ''
  draftAnswer.value = ''
  draftPitfall.value = ''
  draftRecordedAt.value = Date.now()
}

async function handleSaveEdit() {
  if (!editingItem.value) {
    return
  }

  savingEdit.value = true

  try {
    if (editingItem.value.type === 'mistake') {
      await updateMathMistake(editingItem.value.id, {
        contentMd: draftContent.value,
        answerMd: draftAnswer.value,
        pitfallMd: draftPitfall.value,
        recordedAt: toIsoDateTime(draftRecordedAt.value),
      })
      message.success('错题已更新。')
    } else if (editingItem.value.type === 'point') {
      await updateMathPoint(editingItem.value.id, {
        contentMd: draftContent.value,
        recordedAt: toIsoDateTime(draftRecordedAt.value),
      })
      message.success('知识点已更新。')
    } else {
      await updateMathGeneratedFavorite(editingItem.value.id, {
        contentMd: draftContent.value,
        answerMd: draftAnswer.value,
      })
      message.success('AI 收藏题已更新。')
    }

    handleCancelEdit()
    await loadItems()
  } catch (error) {
    message.error(getErrorMessage(error, '保存修改失败。'))
  } finally {
    savingEdit.value = false
  }
}

async function handleDelete(item: MathItemRecord) {
  deletingId.value = item.id

  try {
    if (item.type === 'mistake') {
      await deleteMathMistake(item.id)
      message.success('错题已删除。')
    } else if (item.type === 'point') {
      await deleteMathPoint(item.id)
      message.success('知识点已删除。')
    } else {
      await deleteMathGeneratedFavorite(item.id)
      message.success('AI 收藏题已删除。')
    }

    if (editingItem.value?.id === item.id) {
      handleCancelEdit()
    }

    await loadItems()
  } catch (error) {
    message.error(getErrorMessage(error, '删除失败。'))
  } finally {
    deletingId.value = ''
  }
}

function showAnswerBlock(item: MathItemRecord) {
  return item.type === 'mistake' || item.type === 'generated_favorite'
}

function showPitfallBlock(item: MathItemRecord) {
  return item.type === 'mistake' && Boolean(item.pitfallMd)
}

function getTypeLabel(item: MathItemRecord) {
  if (item.type === 'generated_favorite') {
    return '收藏题'
  }

  return item.type === 'point' ? '知识点' : '手动错题'
}

function getTypeTagType(item: MathItemRecord) {
  if (item.type === 'generated_favorite') {
    return 'info' as const
  }

  return item.type === 'point' ? 'success' as const : 'default' as const
}

function getDeleteConfirmText(item: MathItemRecord) {
  return `确认删除这条${getTypeLabel(item)}吗？`
}

function resolveDateRangeParams() {
  if (!dateRange.value) {
    return ['', ''] as const
  }

  const start = startOfDay(new Date(dateRange.value[0]))
  const end = endOfDay(new Date(dateRange.value[1]))

  return [
    toIsoDateTime(start.getTime()),
    toIsoDateTime(end.getTime()),
  ] as const
}

function buildShortcutRange(shortcut: Exclude<DateShortcut, ''>): [number, number] {
  const baseDate = new Date()

  if (shortcut === 'today') {
    return [startOfDay(baseDate).getTime(), endOfDay(baseDate).getTime()]
  }

  if (shortcut === 'yesterday') {
    const target = shiftDays(baseDate, -1)
    return [startOfDay(target).getTime(), endOfDay(target).getTime()]
  }

  const start = startOfDay(shiftDays(baseDate, -2))
  const end = endOfDay(baseDate)

  return [start.getTime(), end.getTime()]
}

function shiftDays(date: Date, amount: number) {
  const nextDate = new Date(date)
  nextDate.setDate(nextDate.getDate() + amount)
  return nextDate
}

function startOfDay(date: Date) {
  const nextDate = new Date(date)
  nextDate.setHours(0, 0, 0, 0)
  return nextDate
}

function endOfDay(date: Date) {
  const nextDate = new Date(date)
  nextDate.setHours(23, 59, 59, 999)
  return nextDate
}
</script>

<style scoped>
.math-summary-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.panel {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.filter-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.filter-row {
  display: grid;
  grid-template-columns: minmax(0, 340px) minmax(0, 1fr);
  gap: 18px;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.date-filter-row {
  display: grid;
  grid-template-columns: max-content minmax(0, 320px);
  gap: 14px;
  align-items: center;
}

.date-range-picker {
  width: 100%;
}

.filter-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.tag-check-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
}

.field-header,
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.tag-list,
.readonly-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.filter-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.panel-count {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.loading-state,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  color: var(--upan-soft-text);
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.pagination-wrap {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.item-card {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  padding: 20px 0;
}

.item-card + .item-card {
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.item-main {
  flex: 1;
  min-width: 0;
}

.item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.item-date {
  font-size: 12px;
  color: var(--upan-soft-text);
  white-space: nowrap;
}

.item-content,
.preview-body {
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: 14px;
}

.item-content {
  border: 1px solid transparent;
}

.item-content--primary {
  border-color: color-mix(in srgb, var(--upan-divider) 88%, transparent);
  background: color-mix(in srgb, var(--upan-panel-bg) 86%, var(--upan-page-bg));
}

.item-content--secondary {
  border-color: color-mix(in srgb, var(--upan-surface-border) 88%, transparent);
  background: color-mix(in srgb, var(--upan-surface-bg) 94%, var(--upan-page-bg));
}

.item-answer,
.preview-block {
  margin-top: 14px;
}

.item-answer {
  padding-top: 14px;
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 68%, transparent);
  display: flex;
  flex-direction: column;
}

.answer-label,
.preview-title {
  display: inline-block;
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.item-actions {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.edit-modal {
  width: min(1120px, calc(100vw - 48px));
}

.edit-modal-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 18px;
}

.edit-form-panel,
.edit-preview-panel {
  min-width: 0;
}

.preview-text {
  display: flex;
  align-items: center;
  color: var(--upan-muted-text);
  min-height: 88px;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

@media (max-width: 1080px) {
  .filter-row,
  .edit-modal-body {
    grid-template-columns: 1fr;
  }

  .date-filter-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 960px) {
  .panel {
    padding: 20px;
  }

  .filter-actions {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .item-card {
    flex-direction: column;
    padding: 18px 0;
  }

  .item-meta {
    flex-direction: column;
    align-items: flex-start;
  }

  .item-actions {
    flex-wrap: wrap;
  }
}
</style>
