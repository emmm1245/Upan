<!-- 这个文件用于渲染用户自定义通用模块的错题本和知识点列表。 -->
<template>
  <section class="generic-summary-page">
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

        <div class="filter-group">
          <span class="filter-label">关键词</span>
          <n-input v-model:value="keyword" placeholder="输入关键词后点查询" clearable @keyup.enter="handleSearch" />
        </div>
      </div>

      <div class="filter-group">
        <div class="field-header">
          <span class="filter-label">标签筛选</span>
          <n-button text @click="selectedTagIds = []">清空标签</n-button>
        </div>
        <n-checkbox-group v-model:value="selectedTagIds">
          <div class="tag-check-list">
            <n-checkbox v-for="tag in tags" :key="tag.id" :value="tag.id">{{ tag.name }}</n-checkbox>
          </div>
        </n-checkbox-group>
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
                <n-tag size="small" :type="item.type === 'point' ? 'success' : 'default'" round>
                  {{ item.type === 'point' ? '知识点' : '错题' }}
                </n-tag>
                <n-tag v-for="tag in item.tags" :key="tag.id" size="small" round>{{ tag.name }}</n-tag>
              </div>
              <span class="item-date">记录于 {{ formatDateTime(item.recordedAt) }}</span>
            </div>

            <div class="item-content item-content--primary">
              <app-markdown-renderer :content="item.contentMd" empty-text="暂无正文。" />
            </div>

            <div v-if="item.type === 'mistake'" class="item-answer">
              <span class="answer-label">答案</span>
              <div class="item-content item-content--secondary">
                <app-markdown-renderer :content="item.answerMd" empty-text="暂无解析。" />
              </div>
            </div>
          </div>

          <div class="item-actions">
            <n-button secondary @click="handleEdit(item)">编辑</n-button>
            <n-popconfirm @positive-click="() => handleDelete(item)">
              <template #trigger>
                <n-button type="error" secondary :loading="deletingId === item.id">删除</n-button>
              </template>
              确认删除这条{{ item.type === 'point' ? '知识点' : '错题' }}吗？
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

    <n-modal v-model:show="showEditModal" preset="card" class="edit-modal" :title="editModalTitle" :bordered="false" :mask-closable="false">
      <div v-if="editingItem" class="edit-modal-body">
        <section>
          <n-form label-placement="top">
            <n-form-item label="记录时间">
              <n-date-picker v-model:value="draftRecordedAt" type="datetime" clearable :disabled="savingEdit" />
            </n-form-item>
            <n-form-item :label="editingItem.type === 'point' ? '知识点正文' : '题目正文'">
              <n-input v-model:value="draftContent" type="textarea" :autosize="{ minRows: 8, maxRows: 16 }" />
            </n-form-item>
            <n-form-item v-if="editingItem.type === 'mistake'" label="答案">
              <n-input v-model:value="draftAnswer" type="textarea" :autosize="{ minRows: 6, maxRows: 12 }" />
            </n-form-item>
          </n-form>
        </section>

        <section>
          <div class="preview-block">
            <header class="answer-label">预览</header>
            <div class="item-content item-content--primary">
              <app-markdown-renderer :content="draftContent" empty-text="这里会显示内容预览。" />
            </div>
          </div>
          <div v-if="editingItem.type === 'mistake'" class="preview-block">
            <header class="answer-label">答案预览</header>
            <div class="item-content item-content--secondary">
              <app-markdown-renderer :content="draftAnswer" empty-text="这里会显示答案预览。" />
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
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
  useMessage,
} from 'naive-ui'

import {
  deleteGenericMistake,
  deleteGenericPoint,
  fetchGenericMistakes,
  fetchGenericPoints,
  fetchGenericTags,
  type GenericItemRecord,
  type GenericTagRecord,
  updateGenericMistake,
  updateGenericPoint,
} from '../../app/api/generic-modules'
import { formatDateTime, toIsoDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'

type SummaryMode = 'mistakes' | 'points'

const modeOptions: { label: string; value: SummaryMode }[] = [
  { label: '错题本', value: 'mistakes' },
  { label: '知识点', value: 'points' },
]

const route = useRoute()
const router = useRouter()
const message = useMessage()
const moduleId = computed(() => String(route.params.moduleId ?? ''))
const activeMode = ref<SummaryMode>('mistakes')
const keyword = ref('')
const selectedTagIds = ref<string[]>([])
const tags = ref<GenericTagRecord[]>([])
const items = ref<GenericItemRecord[]>([])
const loading = ref(false)
const deletingId = ref('')
const errorMessage = ref('')
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const showEditModal = ref(false)
const savingEdit = ref(false)
const editingItem = ref<GenericItemRecord | null>(null)
const draftContent = ref('')
const draftAnswer = ref('')
const draftRecordedAt = ref<number | null>(Date.now())

const activeModeLabel = computed(() => (activeMode.value === 'mistakes' ? '错题本' : '知识点'))
const editModalTitle = computed(() => editingItem.value ? `编辑${editingItem.value.type === 'point' ? '知识点' : '错题'}` : '')

watch(() => [route.path, moduleId.value], () => {
  syncModeFromRoute()
  void loadTags()
  void loadItems()
}, { immediate: true })

function syncModeFromRoute() {
  activeMode.value = route.path.endsWith('/points-book') ? 'points' : 'mistakes'
}

async function loadTags() {
  if (!moduleId.value) {
    return
  }

  try {
    tags.value = await fetchGenericTags(moduleId.value)
  } catch (error) {
    message.error(getErrorMessage(error, '读取标签失败。'))
  }
}

async function loadItems() {
  if (!moduleId.value) {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const data = activeMode.value === 'mistakes'
      ? await fetchGenericMistakes(moduleId.value, {
          keyword: keyword.value,
          tagIds: selectedTagIds.value,
          page: page.value,
          pageSize: pageSize.value,
        })
      : await fetchGenericPoints(moduleId.value, {
          keyword: keyword.value,
          tagIds: selectedTagIds.value,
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
  void router.push(mode === 'mistakes' ? `/generic/${moduleId.value}/mistakes-book` : `/generic/${moduleId.value}/points-book`)
}

function handleBack() {
  void router.push(`/generic/${moduleId.value}?tab=overview`)
}

function handleReset() {
  keyword.value = ''
  selectedTagIds.value = []
  page.value = 1
  void loadItems()
}

function handleSearch() {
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

function handleEdit(item: GenericItemRecord) {
  editingItem.value = item
  draftContent.value = item.contentMd
  draftAnswer.value = item.answerMd
  draftRecordedAt.value = item.recordedAt ? new Date(item.recordedAt).getTime() : Date.now()
  showEditModal.value = true
}

function handleCancelEdit() {
  showEditModal.value = false
  editingItem.value = null
  draftContent.value = ''
  draftAnswer.value = ''
  draftRecordedAt.value = Date.now()
}

async function handleSaveEdit() {
  if (!editingItem.value) {
    return
  }

  savingEdit.value = true

  try {
    if (editingItem.value.type === 'mistake') {
      await updateGenericMistake(moduleId.value, editingItem.value.id, {
        contentMd: draftContent.value,
        answerMd: draftAnswer.value,
        recordedAt: toIsoDateTime(draftRecordedAt.value),
      })
      message.success('错题已更新。')
    } else {
      await updateGenericPoint(moduleId.value, editingItem.value.id, {
        contentMd: draftContent.value,
        recordedAt: toIsoDateTime(draftRecordedAt.value),
      })
      message.success('知识点已更新。')
    }

    handleCancelEdit()
    await loadItems()
  } catch (error) {
    message.error(getErrorMessage(error, '保存修改失败。'))
  } finally {
    savingEdit.value = false
  }
}

async function handleDelete(item: GenericItemRecord) {
  deletingId.value = item.id

  try {
    if (item.type === 'mistake') {
      await deleteGenericMistake(moduleId.value, item.id)
      message.success('错题已删除。')
    } else {
      await deleteGenericPoint(moduleId.value, item.id)
      message.success('知识点已删除。')
    }

    await loadItems()
  } catch (error) {
    message.error(getErrorMessage(error, '删除失败。'))
  } finally {
    deletingId.value = ''
  }
}
</script>

<style scoped>
.generic-summary-page {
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

.filter-panel,
.filter-group {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.filter-row {
  display: grid;
  grid-template-columns: minmax(0, 340px) minmax(0, 1fr);
  gap: 18px;
}

.filter-label,
.answer-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.field-header,
.panel-header,
.item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.tag-check-list,
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.filter-actions,
.pagination-wrap,
.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.panel-count,
.item-date {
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

.item-content {
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: 14px;
}

.item-content--primary {
  border: 1px solid color-mix(in srgb, var(--upan-divider) 88%, transparent);
  background: color-mix(in srgb, var(--upan-panel-bg) 86%, var(--upan-page-bg));
}

.item-content--secondary {
  border: 1px solid color-mix(in srgb, var(--upan-surface-border) 88%, transparent);
  background: color-mix(in srgb, var(--upan-surface-bg) 94%, var(--upan-page-bg));
}

.item-answer,
.preview-block {
  margin-top: 14px;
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

@media (max-width: 1080px) {
  .filter-row,
  .edit-modal-body {
    grid-template-columns: 1fr;
  }

  .item-card,
  .item-meta {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
