<!-- 这个文件用于渲染书架总览页并处理导入、重命名和删除。 -->
<template>
  <section class="bookshelf-page">
    <div class="page-toolbar">
      <h2 class="section-title">书架总览</h2>

      <div class="toolbar-actions">
        <label class="forced-switch">
          <span>隐藏图片</span>
          <n-switch v-model:value="hideParsedImages" size="small" disabled />
        </label>
        <n-button type="primary" secondary :loading="importing" @click="startImportFlow">
          导入 PDF
        </n-button>
      </div>
    </div>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <input
      ref="fileInputRef"
      type="file"
      accept="application/pdf"
      class="hidden-file-input"
      @change="handleFileChange"
    >

    <n-card v-if="selectedFile" size="small" class="import-panel" :bordered="false">
      <div class="import-panel-header">
        <div class="import-panel-copy">
          <span class="import-panel-label">待导入文件</span>
          <strong class="import-panel-file">{{ selectedFile.name }}</strong>
        </div>

        <div class="import-panel-actions">
          <n-button quaternary @click="cancelImportFlow">取消</n-button>
          <n-button tertiary @click="startImportFlow">重新选择</n-button>
        </div>
      </div>

      <div class="import-panel-body">
        <n-input
          v-model:value="importForm.name"
          placeholder="请输入书名"
          @keydown.enter.prevent="handleImport"
        />
        <n-checkbox v-model:checked="importForm.enableMineru">
          用 MinerU 解析，启用 PDF AI 助手
        </n-checkbox>
        <n-button type="primary" :loading="importing" @click="handleImport">
          确认导入
        </n-button>
      </div>
    </n-card>

    <div v-if="loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <div v-else-if="books.length === 0" class="empty-state">
      <n-empty description="还没有导入书籍。" />
    </div>

    <div v-else class="book-grid">
      <article
        v-for="book in books"
        :key="book.id"
        class="book-card"
        @click="handleOpenBook(book.id)"
      >
        <n-dropdown trigger="click" :options="buildBookActions(book)" @select="handleBookAction">
          <button
            type="button"
            class="book-action-button"
            aria-label="更多操作"
            @click.stop
          >
            ⋯
          </button>
        </n-dropdown>

        <div class="book-cover-wrap">
          <img :src="book.thumbnailUrl" :alt="`${book.name} 封面`" class="book-cover">
        </div>

        <div class="book-copy">
          <h3 class="book-title">{{ book.name }}</h3>
          <p class="book-meta">{{ book.pageCount }} 页</p>
          <n-button size="tiny" tertiary class="mineru-button" @click.stop="openMineruModal(book)">
            解析进度
          </n-button>
        </div>
      </article>
    </div>

    <AppSingleFieldModal
      :show="showRenameModal"
      v-model:value="renameValue"
      title="重命名书籍"
      placeholder="请输入书名"
      :loading="renaming"
      @update:show="(value) => !value && closeRenameModal()"
      @confirm="handleRename"
    />

    <n-modal v-model:show="showMineruModal" preset="card" class="mineru-modal" title="MinerU 解析进度">
      <div v-if="mineruTargetBook" class="mineru-content">
        <div class="mineru-header">
          <div>
            <div class="mineru-book-name">{{ mineruTargetBook.name }}</div>
            <div class="mineru-muted">{{ mineruTargetBook.pageCount }} 页</div>
          </div>
          <div class="mineru-state-group">
            <n-text v-if="mineruRefreshing" depth="3" class="mineru-refreshing">刷新中</n-text>
            <n-tag :type="mineruStateTag.type" size="small">{{ mineruStateTag.label }}</n-tag>
          </div>
        </div>

        <n-spin v-if="mineruInitialLoading" size="small" />

        <template v-else>
          <n-alert v-if="mineruErrorMessage" type="error" :show-icon="false">
            {{ mineruErrorMessage }}
          </n-alert>

          <n-empty v-if="!mineruJob" description="这本书还没有创建解析任务。" />

          <template v-else>
            <div class="mineru-progress-grid">
              <div>
                <span>可用页数</span>
                <strong>{{ mineruJob.completedPages }} / {{ mineruJob.totalPages }}</strong>
              </div>
              <div>
                <span>分片</span>
                <strong>{{ mineruJob.completedChunks }} / {{ mineruJob.totalChunks }}</strong>
              </div>
            </div>

            <n-progress
              type="line"
              :percentage="mineruProgressPercent"
              :show-indicator="false"
              processing
            />

            <n-alert v-if="mineruJob.errorMessage" type="error" :show-icon="false">
              {{ mineruJob.errorMessage }}
            </n-alert>

            <div class="chunk-list">
              <div v-for="chunk in mineruJob.chunks" :key="chunk.chunkIndex" class="chunk-row">
                <span>第 {{ chunk.pageStart }}-{{ chunk.pageEnd }} 页</span>
                <span>{{ formatChunkProgress(chunk) }}</span>
                <n-tag :type="getStateTag(chunk.state).type" size="small">
                  {{ getStateTag(chunk.state).label }}
                </n-tag>
                <n-button
                  v-if="chunk.state === 'failed'"
                  size="tiny"
                  tertiary
                  :loading="mineruRetryingChunkIndex === chunk.chunkIndex"
                  :disabled="mineruStarting"
                  @click="handleRetryMineruChunk(chunk.chunkIndex)"
                >
                  重试
                </n-button>
              </div>
            </div>
          </template>

          <div class="mineru-actions">
            <n-button @click="loadMineruJob">刷新</n-button>
            <n-button
              type="primary"
              :loading="mineruStarting"
              @click="handleStartMineruJob"
            >
              {{ mineruJob ? '重新解析' : '开始解析' }}
            </n-button>
          </div>
        </template>
      </div>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NCard,
  NCheckbox,
  NDropdown,
  NEmpty,
  NInput,
  NModal,
  NProgress,
  NSpin,
  NSwitch,
  NTag,
  useMessage,
  type DropdownOption,
} from 'naive-ui'

import {
  deleteBookshelfBook,
  fetchBookshelfBooks,
  fetchBookshelfMineruJob,
  importBookshelfBook,
  renameBookshelfBook,
  retryBookshelfMineruChunk,
  startBookshelfMineruJob,
  type BookshelfBookRecord,
  type BookshelfMineruJobChunkRecord,
  type BookshelfMineruJobRecord,
  type BookshelfMineruJobState,
} from '../../app/api/bookshelf'
import AppSingleFieldModal from '../../components/AppSingleFieldModal.vue'
import { getErrorMessage } from '../../app/utils/error'
import { generatePdfPreview } from '../../app/utils/pdf'

const router = useRouter()
const message = useMessage()

const books = ref<BookshelfBookRecord[]>([])
const loading = ref(false)
const importing = ref(false)
const renaming = ref(false)
const errorMessage = ref('')
const showRenameModal = ref(false)
const selectedFile = ref<File | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const renameTargetId = ref('')
const renameValue = ref('')
const showMineruModal = ref(false)
const mineruTargetBook = ref<BookshelfBookRecord | null>(null)
const mineruJob = ref<BookshelfMineruJobRecord | null>(null)
const mineruInitialLoading = ref(false)
const mineruRefreshing = ref(false)
const mineruStarting = ref(false)
const mineruRetryingChunkIndex = ref<number | null>(null)
const mineruErrorMessage = ref('')
const mineruPollTimer = ref<number | null>(null)
const hideParsedImages = ref(true)
const importForm = ref({
  name: '',
  enableMineru: false,
})

onMounted(() => {
  void loadBooks()
})

onBeforeUnmount(() => {
  stopMineruPolling()
})

watch(showMineruModal, (value) => {
  if (value) {
    startMineruPolling()
    return
  }

  stopMineruPolling()
})

const actionMap = computed(() => new Map(books.value.map((book) => [book.id, book])))
const mineruProgressPercent = computed(() => {
  if (!mineruJob.value || mineruJob.value.totalPages <= 0) {
    return 0
  }

  return Math.round((mineruJob.value.completedPages / mineruJob.value.totalPages) * 100)
})
const mineruStateTag = computed(() => getStateTag(mineruJob.value?.state ?? 'idle'))
const shouldPollMineruJob = computed(() => {
  if (!showMineruModal.value || !mineruTargetBook.value) {
    return false
  }

  if (!mineruJob.value) {
    return true
  }

  return mineruJob.value.state !== 'done' && mineruJob.value.state !== 'failed'
})

async function loadBooks() {
  loading.value = true
  errorMessage.value = ''

  try {
    books.value = await fetchBookshelfBooks()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取书架失败。')
  } finally {
    loading.value = false
  }
}

function resetImportFlow() {
  selectedFile.value = null
  importForm.value = {
    name: '',
    enableMineru: false,
  }

  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

function cancelImportFlow() {
  if (importing.value) {
    return
  }

  resetImportFlow()
}

function triggerFileSelect() {
  fileInputRef.value?.click()
}

function startImportFlow() {
  if (importing.value) {
    return
  }

  triggerFileSelect()
}

function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null

  selectedFile.value = file

  if (!file) {
    return
  }

  importForm.value.name = file.name.replace(/\.pdf$/i, '')
}

async function handleImport() {
  if (!selectedFile.value) {
    message.warning('请先选择 PDF 文件。')
    return
  }

  importing.value = true
  errorMessage.value = ''

  try {
    const preview = await generatePdfPreview(selectedFile.value)
    const item = await importBookshelfBook({
      file: selectedFile.value,
      thumbnail: preview.thumbnail,
      name: importForm.value.name,
      pageCount: preview.pageCount,
      enableMineru: importForm.value.enableMineru,
    })

    books.value = [item, ...books.value]
    resetImportFlow()
    message.success('书籍已导入。')
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '导入 PDF 失败。')
  } finally {
    importing.value = false
  }
}

function buildBookActions(book: BookshelfBookRecord): DropdownOption[] {
  return [
    { key: `rename:${book.id}`, label: '重命名' },
    { key: `delete:${book.id}`, label: '删除' },
  ]
}

function handleBookAction(key: string | number) {
  const [action, bookId] = String(key).split(':')
  const book = bookId ? actionMap.value.get(bookId) : null

  if (!book) {
    return
  }

  if (action === 'rename') {
    renameTargetId.value = book.id
    renameValue.value = book.name
    showRenameModal.value = true
    return
  }

  if (action === 'delete') {
    void handleDelete(book.id)
  }
}

async function handleDelete(bookId: string) {
  try {
    await deleteBookshelfBook(bookId)
    books.value = books.value.filter((book) => book.id !== bookId)
    message.success('书籍已删除。')
  } catch (error) {
    message.error(getErrorMessage(error, '删除书籍失败。'))
  }
}

function closeRenameModal() {
  showRenameModal.value = false
  renameTargetId.value = ''
  renameValue.value = ''
}

async function handleRename() {
  if (!renameTargetId.value) {
    return
  }

  renaming.value = true

  try {
    const item = await renameBookshelfBook(renameTargetId.value, {
      name: renameValue.value,
    })

    books.value = books.value.map((book) => (book.id === item.id ? item : book))
    closeRenameModal()
    message.success('书名已更新。')
  } catch (error) {
    message.error(getErrorMessage(error, '更新书名失败。'))
  } finally {
    renaming.value = false
  }
}

function handleOpenBook(bookId: string) {
  void router.push(`/bookshelf/books/${bookId}?tab=overview`)
}

async function openMineruModal(book: BookshelfBookRecord) {
  mineruTargetBook.value = book
  mineruJob.value = null
  mineruErrorMessage.value = ''
  showMineruModal.value = true
  await loadMineruJob()
}

async function loadMineruJob() {
  if (!mineruTargetBook.value) {
    return
  }

  const isInitialLoad = !mineruJob.value
  mineruInitialLoading.value = isInitialLoad
  mineruRefreshing.value = !isInitialLoad
  mineruErrorMessage.value = ''

  try {
    mineruJob.value = await fetchBookshelfMineruJob(mineruTargetBook.value.id)
  } catch (error) {
    mineruErrorMessage.value = getErrorMessage(error, '读取解析状态失败。')
  } finally {
    mineruInitialLoading.value = false
    mineruRefreshing.value = false
  }
}

function startMineruPolling() {
  stopMineruPolling()
  mineruPollTimer.value = window.setInterval(() => {
    if (!shouldPollMineruJob.value || mineruInitialLoading.value || mineruRefreshing.value || mineruStarting.value) {
      return
    }

    void loadMineruJob()
  }, 3000)
}

function stopMineruPolling() {
  if (!mineruPollTimer.value) {
    return
  }

  window.clearInterval(mineruPollTimer.value)
  mineruPollTimer.value = null
}

async function handleStartMineruJob() {
  if (!mineruTargetBook.value) {
    return
  }

  mineruStarting.value = true
  mineruErrorMessage.value = ''

  try {
    mineruJob.value = await startBookshelfMineruJob(mineruTargetBook.value.id)
    message.success('解析任务已提交。')
  } catch (error) {
    mineruErrorMessage.value = getErrorMessage(error, '启动解析失败。')
  } finally {
    mineruStarting.value = false
  }
}

async function handleRetryMineruChunk(chunkIndex: number) {
  if (!mineruTargetBook.value || mineruRetryingChunkIndex.value !== null) {
    return
  }

  mineruRetryingChunkIndex.value = chunkIndex
  mineruErrorMessage.value = ''

  try {
    mineruJob.value = await retryBookshelfMineruChunk(mineruTargetBook.value.id, chunkIndex)
    message.success('分片重试任务已提交。')
  } catch (error) {
    mineruErrorMessage.value = getErrorMessage(error, '重试分片失败。')
  } finally {
    mineruRetryingChunkIndex.value = null
  }
}

function formatChunkProgress(chunk: BookshelfMineruJobChunkRecord) {
  if (chunk.totalPages <= 0) {
    return ''
  }

  return `可用 ${getChunkAvailablePages(chunk)} / ${chunk.totalPages} · 解析 ${getChunkExtractedPages(chunk)} / ${chunk.totalPages}`
}

function getChunkAvailablePages(chunk: BookshelfMineruJobChunkRecord) {
  return chunk.state === 'done' ? chunk.totalPages : 0
}

function getChunkExtractedPages(chunk: BookshelfMineruJobChunkRecord) {
  return Math.max(Math.min(chunk.extractedPages, chunk.totalPages), 0)
}

function getStateTag(state: BookshelfMineruJobState): { label: string; type: 'default' | 'success' | 'warning' | 'error' | 'info' } {
  switch (state) {
    case 'done':
      return { label: '完成', type: 'success' }
    case 'failed':
      return { label: '失败', type: 'error' }
    case 'idle':
      return { label: '未解析', type: 'default' }
    case 'uploading':
      return { label: '上传中', type: 'info' }
    case 'waiting-file':
      return { label: '等待文件', type: 'warning' }
    case 'pending':
      return { label: '排队中', type: 'warning' }
    case 'converting':
      return { label: '转换中', type: 'info' }
    case 'running':
      return { label: '解析中', type: 'info' }
    case 'downloading':
      return { label: '下载中', type: 'info' }
    case 'post-processing':
      return { label: '后处理', type: 'info' }
    default:
      return { label: state, type: 'default' }
  }
}
</script>

<style scoped>
.bookshelf-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.toolbar-actions,
.forced-switch {
  display: flex;
  align-items: center;
}

.toolbar-actions {
  gap: 16px;
}

.forced-switch {
  gap: 8px;
  color: var(--upan-muted-text);
  font-size: 13px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.loading-state,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
}

.book-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(188px, 1fr));
  gap: 18px;
}

.book-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 18px;
  background: var(--upan-panel-bg);
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.book-card:hover {
  transform: translateY(-2px);
  border-color: var(--upan-soft-text);
  box-shadow: var(--upan-panel-shadow);
}

.book-action-button {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 999px;
  background: var(--upan-surface-bg);
  color: var(--upan-strong-text);
  cursor: pointer;
}

.book-cover-wrap {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 258px;
  border-radius: 14px;
  background: linear-gradient(180deg, var(--upan-surface-bg), var(--upan-surface-bg-hover));
}

.book-cover {
  display: block;
  width: 100%;
  height: 258px;
  object-fit: cover;
  object-position: center top;
  border-radius: 14px;
  box-shadow: 0 18px 34px rgba(17, 17, 17, 0.16);
}

.book-copy {
  min-width: 0;
}

.book-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
  line-height: 1.5;
  word-break: break-word;
}

.book-meta {
  margin: 6px 0 0;
  color: var(--upan-muted-text);
  font-size: 12px;
}

.mineru-button {
  margin-top: 8px;
}

.hidden-file-input {
  display: none;
}

.import-panel {
  border-radius: 18px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.import-panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.import-panel-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.import-panel-label {
  color: var(--upan-muted-text);
  font-size: 12px;
}

.import-panel-file {
  color: var(--upan-strong-text);
  font-size: 14px;
  line-height: 1.5;
  word-break: break-all;
}

.import-panel-actions {
  display: flex;
  gap: 12px;
}

.import-panel-body {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}

.mineru-modal {
  width: min(720px, calc(100vw - 48px));
}

.mineru-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mineru-header,
.mineru-actions,
.chunk-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.mineru-state-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mineru-refreshing {
  font-size: 12px;
}

.mineru-book-name {
  font-weight: 600;
  color: var(--upan-strong-text);
}

.mineru-muted {
  margin-top: 4px;
  color: var(--upan-muted-text);
  font-size: 12px;
}

.mineru-progress-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.mineru-progress-grid > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 10px;
  background: var(--upan-surface-bg);
}

.mineru-progress-grid span,
.chunk-row span {
  color: var(--upan-muted-text);
  font-size: 12px;
}

.chunk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.chunk-row {
  padding: 10px 12px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 10px;
  background: var(--upan-surface-bg);
}

@media (max-width: 720px) {
  .import-panel-header,
  .import-panel-body {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
