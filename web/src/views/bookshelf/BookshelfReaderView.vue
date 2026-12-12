<!-- 这个文件用于用官方 PDF.js viewer 渲染阅读页并处理桌面端缩放与拖动交互。 -->
<template>
  <BookshelfWorkspaceShell>
    <template v-if="errorMessage" #alert>
      <n-alert type="error" :show-icon="false">
        {{ errorMessage }}
      </n-alert>
    </template>

    <template v-if="book" #toolbar>
      <div class="reader-toolbar">
        <div class="toolbar-main">
          <n-button secondary @click="goBack">返回</n-button>

          <div class="toolbar-copy">
            <h2 class="book-name">{{ isCopyReader ? `${book.name} · 双开` : book.name }}</h2>
            <p class="book-meta">真实页码 {{ currentPage }} / {{ book.pageCount }}</p>
          </div>
        </div>

        <div class="toolbar-actions">
          <n-button @click="goToPreviousPage">上一页</n-button>
          <n-button @click="goToNextPage">下一页</n-button>

          <div class="page-jump">
            <n-input-number
              v-model:value="jumpInput"
              :min="1"
              :max="maxJumpPage"
              size="small"
              placeholder="跳页"
            />
            <n-button type="primary" @click="handleJump">跳转</n-button>
          </div>

          <n-text depth="3" class="toolbar-text">
            {{ book.preferCorrectedPageJump ? `按修正页码跳转（偏移 ${book.coverOffset}）` : '按真实页码跳转' }}
          </n-text>

          <div class="zoom-actions">
            <n-button circle title="缩小" aria-label="缩小" @click="decreaseScale">
              <template #icon>
                <n-icon><ZoomOut /></n-icon>
              </template>
            </n-button>
            <n-text class="zoom-value">{{ Math.round(currentScale * 100) }}%</n-text>
            <n-button circle title="放大" aria-label="放大" @click="increaseScale">
              <template #icon>
                <n-icon><ZoomIn /></n-icon>
              </template>
            </n-button>
            <n-button @click="fitToWidth">适应宽度</n-button>
          </div>

          <div class="find-actions">
            <n-input
              v-model:value="findQuery"
              clearable
              size="small"
              placeholder="搜索文字"
              @keyup.enter="searchNext"
              @clear="clearSearch"
            />
            <n-button @click="searchPrevious">上一处</n-button>
            <n-button type="primary" @click="searchNext">下一处</n-button>
            <n-text depth="3" class="find-status">{{ findStatusText }}</n-text>
          </div>

          <div class="copy-actions">
            <n-button
              v-if="markdownCopyAvailable"
              secondary
              circle
              title="复制本页md"
              aria-label="复制本页md"
              :loading="copyingMarkdown"
              @click="copyCurrentPageMarkdown"
            >
              <template #icon>
                <n-icon><CopyOutline /></n-icon>
              </template>
            </n-button>
            <n-button
              secondary
              circle
              title="复制本页图片"
              aria-label="复制本页图片"
              :loading="copyingImage"
              @click="copyCurrentPageImage"
            >
              <template #icon>
                <n-icon><ImagesOutline /></n-icon>
              </template>
            </n-button>
          </div>

          <n-button secondary circle title="新建便利贴" aria-label="新建便利贴" :loading="creatingStickyNote" @click="stickyNoteController.create(getActiveViewerContainer())">
            <template #icon><n-icon><Note24Regular /></n-icon></template>
          </n-button>
          <n-button secondary circle title="目录" aria-label="目录" @click="showOutline = true">
            <template #icon>
              <n-icon><Catalog /></n-icon>
            </template>
          </n-button>
          <n-button secondary circle title="阅读助手" aria-label="阅读助手" @click="openAssistant">
            <template #icon>
              <n-icon><Bot20Filled /></n-icon>
            </template>
          </n-button>
          <n-button v-if="isCopyReader" secondary @click="returnToMainReader">
            返回原书
          </n-button>
          <n-button
            v-else
            secondary
            circle
            title="双开"
            aria-label="双开"
            @click="openCopyReader"
          >
            <template #icon>
              <n-icon><DualScreenGroup24Regular /></n-icon>
            </template>
          </n-button>
          <n-button secondary circle title="设置" aria-label="设置" @click="openReaderSettings">
            <template #icon>
              <n-icon><SettingsSharp /></n-icon>
            </template>
          </n-button>
        </div>
      </div>
    </template>

    <template v-if="book">
      <div class="reader-viewer-stage">
        <template v-if="dockStore.fastSwitchEnabled">
          <div
            :ref="(element) => setFastViewerContainerRef('main', element)"
            class="reader-scroll"
            :class="{
              'reader-scroll--active': visibleReadingSlot === 'main',
              'reader-scroll--pannable': visibleReadingSlot === 'main' && isManualScale,
              'reader-scroll--dragging': visibleReadingSlot === 'main' && isDragging,
            }"
            @mousedown="handleViewerMouseDown"
          >
            <div :ref="(element) => setFastViewerRef('main', element)" class="pdfViewer"></div>
          </div>

          <div
            :ref="(element) => setFastViewerContainerRef('copy', element)"
            class="reader-scroll"
            :class="{
              'reader-scroll--active': visibleReadingSlot === 'copy',
              'reader-scroll--pannable': visibleReadingSlot === 'copy' && isManualScale,
              'reader-scroll--dragging': visibleReadingSlot === 'copy' && isDragging,
            }"
            @mousedown="handleViewerMouseDown"
          >
            <div :ref="(element) => setFastViewerRef('copy', element)" class="pdfViewer"></div>
          </div>
        </template>

        <div
          v-else
          ref="viewerContainerRef"
          class="reader-scroll reader-scroll--active"
          :class="{
            'reader-scroll--pannable': isManualScale,
            'reader-scroll--dragging': isDragging,
          }"
          @mousedown="handleViewerMouseDown"
        >
          <div ref="viewerRef" class="pdfViewer"></div>
        </div>
      </div>

      <BookshelfStickyNoteModal v-if="selectedStickyNote" :key="selectedStickyNote.id" :summary="selectedStickyNote"
        :container="getActiveViewerContainer()" :restore="stickyNoteController.updated"
        @close="selectedStickyNote = null" @saved="stickyNoteController.updated" @removed="stickyNoteController.removed" />

      <transition name="reader-outline-mask">
        <div v-if="showOutline" class="overlay-mask" @click="showOutline = false"></div>
      </transition>
      <transition name="reader-outline-panel">
        <aside v-if="showOutline" class="overlay-panel overlay-panel-left">
          <div class="overlay-header">
            <span>目录</span>
            <n-button quaternary @click="showOutline = false">关闭</n-button>
          </div>

          <div v-if="outlineLoading" class="overlay-empty">
            <n-spin size="small" />
          </div>

          <div v-else-if="outlineItems.length === 0" class="overlay-empty">
            这份 PDF 没有目录。
          </div>

          <n-tree
            v-else
            block-line
            selectable
            :data="outlineDisplayItems"
            key-field="key"
            label-field="label"
            children-field="children"
            :expanded-keys="outlineExpandedKeys"
            :render-label="renderOutlineLabel"
            @update:expanded-keys="handleOutlineExpandedKeysUpdate"
            @update:selected-keys="handleOutlineSelected"
          />
        </aside>
      </transition>

      <div v-if="showSettings" class="overlay-mask" @click="showSettings = false"></div>
      <aside v-if="showSettings" class="overlay-panel overlay-panel-right">
        <div class="overlay-header">
          <span>阅读设置</span>
          <n-button quaternary @click="showSettings = false">关闭</n-button>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">离开阅读后保留边缘停靠</div>
            <n-switch
              :value="dockStore.enabled"
              @update:value="dockStore.setEnabled"
            />
          </div>
          <n-text depth="3">返回书架或上一页后，会在右侧边缘保留这本书的快速入口。</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">双开快速切换</div>
            <n-switch
              :value="dockStore.fastSwitchEnabled"
              @update:value="handleFastSwitchEnabledChange"
            />
          </div>
          <n-text depth="3">开启后切换更快，但会增加部分性能消耗。</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">双击添加文字批注</div>
            <n-switch
              :value="dockStore.textAnnotationsEnabled"
              @update:value="dockStore.setTextAnnotationsEnabled"
            />
          </div>
          <n-text depth="3">双击页面空白处添加文字；关闭后仅隐藏批注，不会删除内容。</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">复制时包含前后页</div>
            <n-switch
              :value="copyNearbyPages"
              @update:value="handleCopyNearbyPagesChange"
            />
          </div>
          <n-text depth="3">复制 Markdown 或图片时，一并包含当前页前后各一页。</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">复制页码范围</div>
            <n-button
              secondary
              type="primary"
              :disabled="!canCopyPageRange"
              :loading="copyingPageRange"
              @click="copyPageRangeMarkdown"
            >
              复制
            </n-button>
          </div>
          <div class="setting-range-row">
            <n-input-number
              v-model:value="copyRangeStart"
              class="setting-number-input"
              :min="1"
              :max="maxCopyRangePage"
              :disabled="!markdownCopyAvailable"
              placeholder="起始"
            />
            <span>到</span>
            <n-input-number
              v-model:value="copyRangeEnd"
              class="setting-number-input"
              :min="1"
              :max="maxCopyRangePage"
              :disabled="!markdownCopyAvailable"
              placeholder="结束"
            />
          </div>
          <n-text depth="3">{{ copyRangeHelpText }}</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">首页修正</div>
            <n-input-number
              class="setting-number-input"
              :value="book.coverOffset + 1"
              :min="1"
              :max="book.pageCount"
              @update:value="handleCoverPageChange"
            />
          </div>
          <n-text depth="3">把这个真实页码视为修正页码 1。</n-text>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <div class="setting-title">优先按修正页码跳转</div>
            <n-switch
              :value="book.preferCorrectedPageJump"
              @update:value="handlePreferCorrectedChange"
            />
          </div>
        </div>
      </aside>

      <BookshelfReaderAssistantModal
        :key="`${book.id}:${readingSlot}`"
        v-model:show="showAssistant"
        :book-id="book.id"
        :slot="readingSlot"
        :current-page="currentPage"
        :display-page="assistantDisplayPage"
        :outline-items="outlineItems"
      />
    </template>

    <div v-if="loading" class="reader-loading-cover">
      <BookshelfPageLoader
        title="正在加载 PDF"
        description="正在准备阅读器。"
      />
    </div>
  </BookshelfWorkspaceShell>
</template>

<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NIcon,
  NInput,
  NInputNumber,
  NSwitch,
  NText,
  NTree,
  useMessage,
} from 'naive-ui'
import type { TreeOption } from 'naive-ui'
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/legacy/web/pdf_viewer.mjs'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import 'pdfjs-dist/legacy/web/pdf_viewer.css'
import { Catalog, ZoomIn, ZoomOut } from '@vicons/carbon'
import { Bot20Filled, DualScreenGroup24Regular, Note24Regular } from '@vicons/fluent'
import { CopyOutline, ImagesOutline, SettingsSharp } from '@vicons/ionicons5'

import {
  fetchBookshelfPageMarkdown,
  fetchBookshelfPageMarkdownAvailability,
  fetchBookshelfBook,
  updateBookshelfBookReading,
  type BookshelfBookRecord,
  type BookshelfReadingSlot,
} from '../../app/api/bookshelf'
import { useBookshelfReaderDockStore } from '../../app/store/bookshelf-reader-dock'
import BookshelfPageLoader from '../../components/bookshelf/BookshelfPageLoader.vue'
import BookshelfReaderAssistantModal from '../../components/bookshelf/BookshelfReaderAssistantModal.vue'
import BookshelfWorkspaceShell from '../../components/bookshelf/BookshelfWorkspaceShell.vue'
import { createPdfTextAnnotationController } from '../../components/bookshelf/pdf-text-annotation-controller'
import { createPdfStickyNoteController } from '../../components/bookshelf/pdf-sticky-note-controller'
import BookshelfStickyNoteModal from '../../components/bookshelf/BookshelfStickyNoteModal.vue'
import { getErrorMessage } from '../../app/utils/error'
import { readBooleanPreference, readStorageValue, writeBooleanPreference, writeStorageValue } from '../../app/utils/storage'
import { createPdfDocumentTask, resolvePdfOutline, type PdfOutlineNode } from '../../app/utils/pdf'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const dockStore = useBookshelfReaderDockStore()
const textAnnotationController = createPdfTextAnnotationController(message)
const stickyNoteController = createPdfStickyNoteController(message)
const { selected: selectedStickyNote, creating: creatingStickyNote } = stickyNoteController
textAnnotationController.setEnabled(dockStore.textAnnotationsEnabled)
const COPY_NEARBY_PAGES_STORAGE_KEY = 'upan.bookshelf.reader-copy-nearby-pages'
const OUTLINE_EXPANDED_STORAGE_KEY_PREFIX = 'upan.bookshelf.reader-outline-expanded'
const COPY_IMAGE_DPI = 220
const COPY_IMAGE_MAX_DIMENSION = 3200
const COPY_IMAGE_MAX_PIXELS = 10_000_000
const COPY_IMAGE_GAP = 24
const KEYBOARD_SCROLL_STEP = 72

const loading = ref(false)
const errorMessage = ref('')
const book = ref<BookshelfBookRecord | null>(null)
const currentPage = ref(1)
const currentScale = ref(1)
const jumpInput = ref<number | null>(1)
const showOutline = ref(false)
const showAssistant = ref(false)
const showSettings = ref(false)
const outlineItems = ref<PdfOutlineNode[]>([])
const outlineMap = ref(new Map<string, number | null>())
const outlineExpandedKeys = ref<string[]>([])
const outlineLoading = ref(false)
const findQuery = ref('')
const findMatchesCurrent = ref(0)
const findMatchesTotal = ref(0)
const findPending = ref(false)
const markdownCopyAvailable = ref(false)
const copyingMarkdown = ref(false)
const copyingImage = ref(false)
const copyingPageRange = ref(false)
const copyNearbyPages = ref(readBooleanPreference(COPY_NEARBY_PAGES_STORAGE_KEY, false))
const copyRangeStart = ref<number | null>(null)
const copyRangeEnd = ref<number | null>(null)
const viewerContainerRef = ref<HTMLDivElement | null>(null)
const viewerRef = ref<HTMLDivElement | null>(null)
const isManualScale = ref(false)
const isDragging = ref(false)
const isCopyReader = computed(() => route.query.copy === '1')
const readingSlot = computed<BookshelfReadingSlot>(() => (isCopyReader.value ? 'copy' : 'main'))
const visibleReadingSlot = ref<BookshelfReadingSlot>(readingSlot.value)
const assistantDisplayPage = computed(() => {
  if (!book.value) {
    return 1
  }
  const correctedPage = currentPage.value - book.value.coverOffset
  return Math.max(correctedPage, 0)
})
const currentCopyRangePage = computed(() => {
  if (!book.value) {
    return 1
  }

  return book.value.coverOffset > 0
    ? Math.max(currentPage.value - book.value.coverOffset, 1)
    : currentPage.value
})
const maxCopyRangePage = computed(() => {
  if (!book.value) {
    return 1
  }

  return book.value.coverOffset > 0
    ? Math.max(book.value.pageCount - book.value.coverOffset, 0)
    : book.value.pageCount
})
const canCopyPageRange = computed(() => {
  if (!book.value || !markdownCopyAvailable.value || copyingPageRange.value) {
    return false
  }

  return isValidCopyRange(copyRangeStart.value, copyRangeEnd.value, maxCopyRangePage.value)
})
const copyRangeHelpText = computed(() => {
  if (!markdownCopyAvailable.value) {
    return '这本 PDF 还没有可复制的处理结果。'
  }

  return book.value?.coverOffset
    ? '已设置首页修正，这里填写修正后的页码。'
    : '未设置首页修正，这里填写真实页码。'
})
const outlineDisplayItems = computed(() => mapOutlineDisplayItems(outlineItems.value))

type ReaderViewerContext = {
  slot: BookshelfReadingSlot
  book: BookshelfBookRecord | null
  container: HTMLDivElement | null
  viewerElement: HTMLDivElement | null
  pdfDocument: PDFDocumentProxy | null
  pdfLoadingTask: PDFDocumentLoadingTask | null
  eventBus: EventBus | null
  linkService: PDFLinkService | null
  findController: PDFFindController | null
  pdfViewer: PDFViewer | null
  pendingInitialPageNumber: number | null
  initialRenderTargetPage: number | null
  resolveInitialRender: (() => void) | null
  initialRenderPromise: Promise<void> | null
  jumpRenderTargetPage: number | null
  jumpRenderStartedAt: number | null
  outlineItems: PdfOutlineNode[]
  outlineMap: Map<string, number | null>
  outlineLoading: boolean
  findQuery: string
  findMatchesCurrent: number
  findMatchesTotal: number
  findPending: boolean
  activeFindQuery: string
  currentPage: number
  currentScale: number
  isManualScale: boolean
  loadPromise: Promise<void> | null
}

type PdfOutlineDisplayNode = PdfOutlineNode & {
  displayPageNumber: number | null
  children: PdfOutlineDisplayNode[]
}

let pdfDocument: PDFDocumentProxy | null = null
let pdfLoadingTask: PDFDocumentLoadingTask | null = null
let eventBus: EventBus | null = null
let linkService: PDFLinkService | null = null
let findController: PDFFindController | null = null
let pdfViewer: PDFViewer | null = null
let dragPointerStartX = 0
let dragPointerStartY = 0
let dragScrollStartLeft = 0
let dragScrollStartTop = 0
let pendingInitialPageNumber: number | null = null
let initialRenderTargetPage: number | null = null
let resolveInitialRender: (() => void) | null = null
let initialRenderPromise: Promise<void> | null = null
let jumpRenderTargetPage: number | null = null
let jumpRenderStartedAt: number | null = null
let readerLoadSequence = 0
let activeFindQuery = ''
let attachedViewerSlot: BookshelfReadingSlot | null = null
const fastReaderLoadSequences: Record<BookshelfReadingSlot, number> = {
  main: 0,
  copy: 0,
}
const saveTimers: Record<BookshelfReadingSlot, number | null> = {
  main: null,
  copy: null,
}

const fastViewerContexts: Record<BookshelfReadingSlot, ReaderViewerContext> = {
  main: createReaderViewerContext('main'),
  copy: createReaderViewerContext('copy'),
}

const maxJumpPage = computed(() => {
  if (!book.value) {
    return 1
  }

  return book.value.preferCorrectedPageJump
    ? Math.max(book.value.pageCount - book.value.coverOffset, 1)
    : book.value.pageCount
})

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeyDown)
  window.addEventListener('mousemove', handleWindowMouseMove)
  window.addEventListener('mouseup', handleWindowMouseUp)
  void loadActiveReader()
})

watch(() => route.params.bookId, () => {
  if (dockStore.fastSwitchEnabled) {
    destroyFastViewers()
  }
  void loadActiveReader()
})

const findStatusText = computed(() => {
  if (!findQuery.value.trim()) {
    return ''
  }

  if (findPending.value) {
    return '搜索中'
  }

  if (findMatchesTotal.value === 0) {
    return '无结果'
  }

  return `${findMatchesCurrent.value} / ${findMatchesTotal.value}`
})

watch(() => route.query.copy, () => {
  void loadActiveReader()
})

watch(() => dockStore.fastSwitchEnabled, (enabled) => {
  if (enabled) {
    destroyViewer()
    void loadActiveReader()
    return
  }

  destroyFastViewers()
  void loadActiveReader()
})

watch(() => dockStore.textAnnotationsEnabled, (enabled) => {
  textAnnotationController.setEnabled(enabled)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeyDown)
  window.removeEventListener('mousemove', handleWindowMouseMove)
  window.removeEventListener('mouseup', handleWindowMouseUp)

  for (const slot of Object.keys(saveTimers) as BookshelfReadingSlot[]) {
    if (saveTimers[slot]) {
      window.clearTimeout(saveTimers[slot]!)
      saveTimers[slot] = null
    }
  }

  invalidateReaderLoad()
  invalidateFastReaderLoads()
  destroyViewer()
  destroyFastViewers()
  textAnnotationController.destroy()
  stickyNoteController.destroy()
})

function loadActiveReader() {
  if (dockStore.fastSwitchEnabled) {
    return loadFastReader(readingSlot.value)
  }

  return loadReader()
}

function createReaderViewerContext(slot: BookshelfReadingSlot): ReaderViewerContext {
  return {
    slot,
    book: null,
    container: null,
    viewerElement: null,
    pdfDocument: null,
    pdfLoadingTask: null,
    eventBus: null,
    linkService: null,
    findController: null,
    pdfViewer: null,
    pendingInitialPageNumber: null,
    initialRenderTargetPage: null,
    resolveInitialRender: null,
    initialRenderPromise: null,
    jumpRenderTargetPage: null,
    jumpRenderStartedAt: null,
    outlineItems: [],
    outlineMap: new Map(),
    outlineLoading: false,
    findQuery: '',
    findMatchesCurrent: 0,
    findMatchesTotal: 0,
    findPending: false,
    activeFindQuery: '',
    currentPage: 1,
    currentScale: 1,
    isManualScale: false,
    loadPromise: null,
  }
}

function setFastViewerContainerRef(slot: BookshelfReadingSlot, element: unknown) {
  fastViewerContexts[slot].container = element instanceof HTMLDivElement ? element : null
}

function setFastViewerRef(slot: BookshelfReadingSlot, element: unknown) {
  fastViewerContexts[slot].viewerElement = element instanceof HTMLDivElement ? element : null
}

function getActiveViewerContext() {
  return dockStore.fastSwitchEnabled ? fastViewerContexts[readingSlot.value] : null
}

function getActivePdfViewer() {
  return getActiveViewerContext()?.pdfViewer ?? pdfViewer
}

function getActiveViewerContainer() {
  return getActiveViewerContext()?.container ?? viewerContainerRef.value
}

function openReaderSettings() {
  syncCopyRangeWithCurrentPage()
  showSettings.value = true
}

function syncCopyRangeWithCurrentPage() {
  const page = Math.min(currentCopyRangePage.value, Math.max(maxCopyRangePage.value, 1))
  copyRangeStart.value = page
  copyRangeEnd.value = page
}

function resetSharedReaderState() {
  errorMessage.value = ''
  outlineItems.value = []
  outlineMap.value = new Map()
  outlineExpandedKeys.value = []
  outlineLoading.value = false
  markdownCopyAvailable.value = false
  showOutline.value = false
  showAssistant.value = false
  showSettings.value = false
  findQuery.value = ''
  findMatchesCurrent.value = 0
  findMatchesTotal.value = 0
  findPending.value = false
  activeFindQuery = ''
}

function applyFastContextState(context: ReaderViewerContext) {
  if (context.book) {
    book.value = context.book
    restoreOutlineExpandedState(context.book.id)
  }

  currentPage.value = context.currentPage
  currentScale.value = context.currentScale
  isManualScale.value = context.isManualScale
  jumpInput.value = context.book?.preferCorrectedPageJump
    ? Math.max(context.currentPage - context.book.coverOffset, 1)
    : context.currentPage
  outlineItems.value = context.outlineItems
  outlineMap.value = context.outlineMap
  outlineLoading.value = context.outlineLoading
  findQuery.value = context.findQuery
  findMatchesCurrent.value = context.findMatchesCurrent
  findMatchesTotal.value = context.findMatchesTotal
  findPending.value = context.findPending
  activeFindQuery = context.activeFindQuery
  isDragging.value = false
}

function syncActiveFastContextFromRefs() {
  const context = getActiveViewerContext()
  if (!context) {
    return
  }

  context.book = book.value
  context.currentPage = currentPage.value
  context.currentScale = currentScale.value
  context.isManualScale = isManualScale.value
  context.outlineItems = outlineItems.value
  context.outlineMap = outlineMap.value
  context.outlineLoading = outlineLoading.value
  context.findQuery = findQuery.value
  context.findMatchesCurrent = findMatchesCurrent.value
  context.findMatchesTotal = findMatchesTotal.value
  context.findPending = findPending.value
  context.activeFindQuery = activeFindQuery
}

async function loadFastReader(slot: BookshelfReadingSlot) {
  return loadFastReaderSlot(slot, { background: false })
}

async function preloadCopyReader() {
  if (!dockStore.fastSwitchEnabled || readingSlot.value !== 'main') {
    return
  }

  const context = fastViewerContexts.copy
  const bookId = String(route.params.bookId ?? '')
  if (!bookId || context.pdfViewer || context.pdfLoadingTask) {
    return
  }

  await loadFastReaderSlot('copy', { background: true })
}

async function loadFastReaderSlot(slot: BookshelfReadingSlot, options: { background: boolean }) {
  const bookId = String(route.params.bookId ?? '')

  if (!bookId) {
    return
  }

  const context = fastViewerContexts[slot]
  if (!options.background && context.loadPromise) {
    loading.value = true
    resetSharedReaderState()
    try {
      await context.loadPromise
      if (context.pdfViewer && context.book?.id === bookId) {
        visibleReadingSlot.value = slot
        applyFastContextState(context)
        void refreshMarkdownCopyAvailability(context.book.id)
        dockStore.syncBookSession({
          bookId: context.book.id,
          bookName: context.book.name,
          readerFullPath: route.fullPath,
        })
      }
    } catch (error) {
      errorMessage.value = getErrorMessage(error, '打开书籍失败。')
    } finally {
      loading.value = false
    }
    return
  }

  const loadSequence = invalidateFastReaderLoad(slot)
  const loadStartedAt = performance.now()
  if (!options.background) {
    loading.value = true
    resetSharedReaderState()
  }

  if (context.pdfViewer && context.book?.id === bookId) {
    if (!options.background) {
      visibleReadingSlot.value = slot
      applyFastContextState(context)
      void refreshMarkdownCopyAvailability(context.book.id)
      dockStore.syncBookSession({
        bookId: context.book.id,
        bookName: context.book.name,
        readerFullPath: route.fullPath,
      })
    }
    if (!options.background) {
      loading.value = false
    }
    return
  }

  destroyFastViewer(slot)

  let loadingTask: PDFDocumentLoadingTask | null = null

  const loadPromise = (async () => {
    const nextBook = await fetchBookshelfBook(bookId, slot)
    ensureActiveFastReaderLoad(slot, loadSequence)

    context.book = nextBook
    textAnnotationController.setBook(nextBook.id, nextBook.pageCount)
    stickyNoteController.setBook(nextBook.id)
    textAnnotationController.preloadAround(nextBook.currentPage)
    context.currentPage = nextBook.currentPage
    context.currentScale = 1
    context.isManualScale = false
    if (!options.background) {
      restoreOutlineExpandedState(nextBook.id)
      applyFastContextState(context)
      void refreshMarkdownCopyAvailability(nextBook.id)

      dockStore.syncBookSession({
        bookId: nextBook.id,
        bookName: nextBook.name,
        readerFullPath: route.fullPath,
      })
    }

    await nextTick()
    loadingTask = createPdfDocumentTask(nextBook.pdfUrl)
    context.pdfLoadingTask = loadingTask
    const document = await loadingTask.promise
    ensureActiveFastReaderLoad(slot, loadSequence)
    logPdfPerf(`${slot} document loaded`, loadStartedAt)

    await initFastOfficialViewer(context, document, nextBook)
    ensureActiveFastReaderLoad(slot, loadSequence)
    if (!options.background) {
      visibleReadingSlot.value = slot
      applyFastContextState(context)
      void refreshMarkdownCopyAvailability(nextBook.id)
    }
    scheduleFastOutlineLoad(context, document)
    logPdfPerf(`${slot} viewer first page rendered`, loadStartedAt)
    if (!options.background && slot === 'main') {
      void preloadCopyReader()
    }
  })()
  context.loadPromise = loadPromise

  try {
    await loadPromise
    if (!options.background) {
      loading.value = false
    }
  } catch (error) {
    if (isFastPdfLoadInterrupted(error, slot, loadSequence)) {
      return
    }

    console.warn('[bookshelf] fast PDF load failed', {
      bookId,
      slot,
      loadSequence,
      error,
    })
    if (!options.background) {
      errorMessage.value = getErrorMessage(error, '打开书籍失败。')
      if (dockStore.bookId === bookId) {
        dockStore.clearSession()
      }
      loading.value = false
    }
  } finally {
    if (context.loadPromise === loadPromise) {
      context.loadPromise = null
    }
    if (
      loadingTask
      && context.pdfLoadingTask === loadingTask
      && loadSequence === fastReaderLoadSequences[slot]
    ) {
      context.pdfLoadingTask = null
    }
  }
}

async function initFastOfficialViewer(
  context: ReaderViewerContext,
  document: PDFDocumentProxy,
  currentBook: BookshelfBookRecord,
) {
  const container = context.container
  const viewerElement = context.viewerElement

  if (!container || !viewerElement) {
    throw new Error('阅读容器初始化失败。')
  }

  context.eventBus = new EventBus()
  context.linkService = new PDFLinkService({
    eventBus: context.eventBus,
  })
  context.findController = new PDFFindController({
    eventBus: context.eventBus,
    linkService: context.linkService,
  })
  context.pdfViewer = new PDFViewer({
    container,
    viewer: viewerElement,
    eventBus: context.eventBus,
    linkService: context.linkService,
    findController: context.findController,
    textLayerMode: 1,
    annotationMode: 0,
    removePageBorders: true,
    maxCanvasPixels: 1_600_000,
    maxCanvasDim: 2048,
    enableDetailCanvas: true,
    enableOptimizedPartialRendering: true,
    minDurationToUpdateCanvas: 120,
  })

  bindFastViewerEvents(context)
  bindViewerContainerEvents(container)
  textAnnotationController.attachViewer(context.slot, container)
  stickyNoteController.attachViewer(context.slot, container)

  context.linkService.setViewer(context.pdfViewer)
  context.linkService.setDocument(document)
  context.findController.setDocument(document)
  context.pendingInitialPageNumber = clampPage(currentBook.currentPage, currentBook.pageCount)
  context.initialRenderTargetPage = context.pendingInitialPageNumber
  context.initialRenderPromise = new Promise<void>((resolve) => {
    context.resolveInitialRender = resolve
  })
  context.pdfViewer.setDocument(document)
  context.pdfDocument = document

  await context.initialRenderPromise

  context.currentScale = context.pdfViewer.currentScale
  context.currentPage = context.pdfViewer.currentPageNumber
}

async function loadReader() {
  const bookId = String(route.params.bookId ?? '')

  if (!bookId) {
    return
  }

  const loadSequence = invalidateReaderLoad()
  visibleReadingSlot.value = readingSlot.value
  loading.value = true
  errorMessage.value = ''
  outlineItems.value = []
  outlineMap.value = new Map()
  showOutline.value = false
  showAssistant.value = false
  showSettings.value = false
  findQuery.value = ''
  findMatchesCurrent.value = 0
  findMatchesTotal.value = 0
  findPending.value = false
  markdownCopyAvailable.value = false
  activeFindQuery = ''

  let loadingTask: PDFDocumentLoadingTask | null = null

  try {
    const loadStartedAt = performance.now()
    destroyViewer()

    const nextBook = await fetchBookshelfBook(bookId, readingSlot.value)
    ensureActiveReaderLoad(loadSequence)

    textAnnotationController.setBook(nextBook.id, nextBook.pageCount)
    stickyNoteController.setBook(nextBook.id)
    textAnnotationController.preloadAround(nextBook.currentPage)

    loadingTask = createPdfDocumentTask(nextBook.pdfUrl)
    pdfLoadingTask = loadingTask
    const document = await loadingTask.promise
    ensureActiveReaderLoad(loadSequence)
    const documentLoadedAt = performance.now()
    logPdfPerf('document loaded', loadStartedAt)

    book.value = nextBook
    restoreOutlineExpandedState(nextBook.id)
    dockStore.syncBookSession({
      bookId: nextBook.id,
      bookName: nextBook.name,
      readerFullPath: route.fullPath,
    })
    currentPage.value = nextBook.currentPage
    currentScale.value = 1
    isManualScale.value = false
    isDragging.value = false
    jumpInput.value = nextBook.preferCorrectedPageJump
      ? Math.max(nextBook.currentPage - nextBook.coverOffset, 1)
      : nextBook.currentPage
    void refreshMarkdownCopyAvailability(nextBook.id)

    loading.value = false
    await nextTick()
    await initOfficialViewer(document, nextBook)
    ensureActiveReaderLoad(loadSequence)
    logPdfPerf('viewer first page rendered', loadStartedAt)
    scheduleOutlineLoad(document)
    logPdfPerf('viewer setup after fetch', documentLoadedAt)
  } catch (error) {
    if (isPdfLoadInterrupted(error, loadSequence)) {
      return
    }

    console.warn('[bookshelf] PDF load failed', {
      bookId,
      loadSequence,
      error,
    })
    errorMessage.value = getErrorMessage(error, '打开书籍失败。')
    if (dockStore.bookId === bookId) {
      dockStore.clearSession()
    }
    loading.value = false
  } finally {
    if (loadingTask && pdfLoadingTask === loadingTask && loadSequence === readerLoadSequence) {
      pdfLoadingTask = null
    }
  }
}

async function initOfficialViewer(document: PDFDocumentProxy, currentBook: BookshelfBookRecord) {
  const container = viewerContainerRef.value
  const viewerElement = viewerRef.value

  if (!container || !viewerElement) {
    throw new Error('阅读容器初始化失败。')
  }

  eventBus = new EventBus()
  linkService = new PDFLinkService({
    eventBus,
  })
  findController = new PDFFindController({
    eventBus,
    linkService,
  })
  pdfViewer = new PDFViewer({
    container,
    viewer: viewerElement,
    eventBus,
    linkService,
    findController,
    textLayerMode: 1,
    annotationMode: 0,
    removePageBorders: true,
    maxCanvasPixels: 1_600_000,
    maxCanvasDim: 2048,
    enableDetailCanvas: true,
    enableOptimizedPartialRendering: true,
    minDurationToUpdateCanvas: 120,
  })

  bindViewerEvents()
  bindViewerContainerEvents(container)
  attachedViewerSlot = readingSlot.value
  textAnnotationController.attachViewer(attachedViewerSlot, container)
  stickyNoteController.attachViewer(attachedViewerSlot, container)

  linkService.setViewer(pdfViewer)
  linkService.setDocument(document)
  findController.setDocument(document)
  pendingInitialPageNumber = clampPage(currentBook.currentPage, currentBook.pageCount)
  initialRenderTargetPage = pendingInitialPageNumber
  initialRenderPromise = new Promise<void>((resolve) => {
    resolveInitialRender = resolve
  })
  pdfViewer.setDocument(document)
  pdfDocument = document

  await initialRenderPromise

  currentScale.value = pdfViewer.currentScale
  currentPage.value = pdfViewer.currentPageNumber
  loading.value = false
}

function bindViewerEvents() {
  if (!eventBus) {
    return
  }

  eventBus.on('pagechanging', (event: { pageNumber?: number }) => {
    if (!book.value || typeof event.pageNumber !== 'number') {
      return
    }

    currentPage.value = event.pageNumber
    textAnnotationController.preloadAround(event.pageNumber)
    jumpInput.value = book.value.preferCorrectedPageJump
      ? Math.max(event.pageNumber - book.value.coverOffset, 1)
      : event.pageNumber
    scheduleReadingSave({ currentPage: event.pageNumber })
  })

  eventBus.on('pagesinit', () => {
    if (!pdfViewer) {
      return
    }

    pdfViewer.currentScaleValue = 'page-width'
    if (pendingInitialPageNumber != null) {
      pdfViewer.currentPageNumber = pendingInitialPageNumber
    }
  })

  eventBus.on('pagerendered', (event: { pageNumber?: number }) => {
    if (event.pageNumber == null) {
      return
    }

    textAnnotationController.handlePageRendered(readingSlot.value, event.pageNumber)
    stickyNoteController.handlePageRendered(readingSlot.value, event.pageNumber)

    if (initialRenderTargetPage != null && event.pageNumber === initialRenderTargetPage && resolveInitialRender) {
      const resolve = resolveInitialRender
      resolveInitialRender = null
      pendingInitialPageNumber = null
      initialRenderTargetPage = null
      initialRenderPromise = null
      resolve()
    }

    if (jumpRenderTargetPage != null && jumpRenderStartedAt != null && event.pageNumber === jumpRenderTargetPage) {
      logPdfPerf(`jump to page ${jumpRenderTargetPage}`, jumpRenderStartedAt)
      jumpRenderTargetPage = null
      jumpRenderStartedAt = null
    }
  })

  eventBus.on('scalechanging', (event: { scale?: number }) => {
    if (typeof event.scale === 'number') {
      currentScale.value = event.scale
    }
  })

  eventBus.on('updatefindcontrolstate', (event: {
    state?: number
    matchesCount?: { current?: number; total?: number }
  }) => {
    findPending.value = event.state === 3
    updateFindMatches(event.matchesCount)
  })

  eventBus.on('updatefindmatchescount', (event: {
    matchesCount?: { current?: number; total?: number }
  }) => {
    updateFindMatches(event.matchesCount)
  })
}

function bindFastViewerEvents(context: ReaderViewerContext) {
  const eventBus = context.eventBus
  if (!eventBus) {
    return
  }

  eventBus.on('pagechanging', (event: { pageNumber?: number }) => {
    if (!context.book || typeof event.pageNumber !== 'number') {
      return
    }

    context.currentPage = event.pageNumber
    textAnnotationController.preloadAround(event.pageNumber)
    context.book = {
      ...context.book,
      currentPage: event.pageNumber,
    }
    if (readingSlot.value === context.slot) {
      currentPage.value = event.pageNumber
      jumpInput.value = context.book.preferCorrectedPageJump
        ? Math.max(event.pageNumber - context.book.coverOffset, 1)
        : event.pageNumber
      book.value = context.book
    }
    scheduleReadingSave({ currentPage: event.pageNumber }, context.slot, context.book)
  })

  eventBus.on('pagesinit', () => {
    if (!context.pdfViewer) {
      return
    }

    context.pdfViewer.currentScaleValue = 'page-width'
    if (context.pendingInitialPageNumber != null) {
      context.pdfViewer.currentPageNumber = context.pendingInitialPageNumber
    }
  })

  eventBus.on('pagerendered', (event: { pageNumber?: number }) => {
    if (event.pageNumber == null) {
      return
    }

    textAnnotationController.handlePageRendered(context.slot, event.pageNumber)
    stickyNoteController.handlePageRendered(context.slot, event.pageNumber)

    if (
      context.initialRenderTargetPage != null
      && event.pageNumber === context.initialRenderTargetPage
      && context.resolveInitialRender
    ) {
      const resolve = context.resolveInitialRender
      context.resolveInitialRender = null
      context.pendingInitialPageNumber = null
      context.initialRenderTargetPage = null
      context.initialRenderPromise = null
      resolve()
    }

    if (
      context.jumpRenderTargetPage != null
      && context.jumpRenderStartedAt != null
      && event.pageNumber === context.jumpRenderTargetPage
    ) {
      logPdfPerf(`${context.slot} jump to page ${context.jumpRenderTargetPage}`, context.jumpRenderStartedAt)
      context.jumpRenderTargetPage = null
      context.jumpRenderStartedAt = null
    }
  })

  eventBus.on('scalechanging', (event: { scale?: number }) => {
    if (typeof event.scale !== 'number') {
      return
    }

    context.currentScale = event.scale
    if (readingSlot.value === context.slot) {
      currentScale.value = event.scale
    }
  })

  eventBus.on('updatefindcontrolstate', (event: {
    state?: number
    matchesCount?: { current?: number; total?: number }
  }) => {
    context.findPending = event.state === 3
    updateFastFindMatches(context, event.matchesCount)
  })

  eventBus.on('updatefindmatchescount', (event: {
    matchesCount?: { current?: number; total?: number }
  }) => {
    updateFastFindMatches(context, event.matchesCount)
  })
}

function updateFastFindMatches(
  context: ReaderViewerContext,
  matchesCount?: { current?: number; total?: number },
) {
  context.findMatchesCurrent = matchesCount?.current ?? 0
  context.findMatchesTotal = matchesCount?.total ?? 0
  if (readingSlot.value !== context.slot) {
    return
  }

  findPending.value = context.findPending
  findMatchesCurrent.value = context.findMatchesCurrent
  findMatchesTotal.value = context.findMatchesTotal
}

async function loadOutline(document: PDFDocumentProxy) {
  outlineLoading.value = true

  try {
    const items = await resolvePdfOutline(document)
    outlineItems.value = items
    outlineMap.value = buildOutlineMap(items)
    filterOutlineExpandedKeys(items)
  } finally {
    outlineLoading.value = false
  }
}

async function loadFastOutline(context: ReaderViewerContext, document: PDFDocumentProxy) {
  context.outlineLoading = true
  if (readingSlot.value === context.slot) {
    outlineLoading.value = true
  }

  try {
    const items = await resolvePdfOutline(document)
    context.outlineItems = items
    context.outlineMap = buildOutlineMap(items)
    if (readingSlot.value === context.slot) {
      outlineItems.value = items
      outlineMap.value = context.outlineMap
      filterOutlineExpandedKeys(items)
    }
  } finally {
    context.outlineLoading = false
    if (readingSlot.value === context.slot) {
      outlineLoading.value = false
    }
  }
}

function scheduleOutlineLoad(document: PDFDocumentProxy) {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => {
      void loadOutline(document)
    }, { timeout: 1200 })
    return
  }

  window.setTimeout(() => {
    void loadOutline(document)
  }, 180)
}

function goBack() {
  void router.push(dockStore.sourceFullPath || '/bookshelf?tab=overview')
}

function scheduleFastOutlineLoad(context: ReaderViewerContext, document: PDFDocumentProxy) {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => {
      void loadFastOutline(context, document)
    }, { timeout: 1200 })
    return
  }

  window.setTimeout(() => {
    void loadFastOutline(context, document)
  }, 180)
}

function openAssistant() {
  showAssistant.value = true
  ensureAssistantOutlineLoaded()
}

function ensureAssistantOutlineLoaded() {
  if (outlineItems.value.length > 0 || outlineLoading.value) {
    return
  }

  const context = getActiveViewerContext()
  if (context?.pdfDocument) {
    void loadFastOutline(context, context.pdfDocument)
    return
  }

  const document = getActivePdfDocument()
  if (document) {
    void loadOutline(document)
  }
}

function openCopyReader() {
  void router.replace({
    path: route.path,
    query: {
      ...route.query,
      copy: '1',
    },
  })
}

function returnToMainReader() {
  const nextQuery = { ...route.query }
  delete nextQuery.copy

  void router.replace({
    path: route.path,
    query: nextQuery,
  })
}

function handleFastSwitchEnabledChange(value: boolean) {
  dockStore.setFastSwitchEnabled(value)
}

function goToPreviousPage() {
  getActivePdfViewer()?.previousPage()
}

function goToNextPage() {
  getActivePdfViewer()?.nextPage()
}

function decreaseScale() {
  isManualScale.value = true
  const viewer = getActivePdfViewer()
  const context = getActiveViewerContext()
  viewer?.decreaseScale()
  currentScale.value = viewer?.currentScale ?? currentScale.value
  if (context) {
    context.isManualScale = true
    context.currentScale = currentScale.value
  }
}

function increaseScale() {
  isManualScale.value = true
  const viewer = getActivePdfViewer()
  const context = getActiveViewerContext()
  viewer?.increaseScale()
  currentScale.value = viewer?.currentScale ?? currentScale.value
  if (context) {
    context.isManualScale = true
    context.currentScale = currentScale.value
  }
}

function fitToWidth() {
  const container = getActiveViewerContainer()
  const viewer = getActivePdfViewer()
  const context = getActiveViewerContext()
  if (!viewer || !container) {
    return
  }

  viewer.currentScaleValue = 'page-width'
  isManualScale.value = false
  isDragging.value = false
  container.scrollLeft = 0
  currentScale.value = viewer.currentScale
  if (context) {
    context.isManualScale = false
    context.currentScale = currentScale.value
  }
}

function bindViewerContainerEvents(container: HTMLDivElement) {
  container.removeEventListener('wheel', handleViewerWheel)
  container.addEventListener('wheel', handleViewerWheel, { passive: false })
}

function handleViewerWheel(event: WheelEvent) {
  const viewer = getActivePdfViewer()
  const context = getActiveViewerContext()
  if (!event.ctrlKey || !viewer) {
    return
  }

  event.preventDefault()
  event.stopPropagation()

  const scaleFactor = clampScaleFactor(Math.exp(-event.deltaY / 240))
  if (Math.abs(scaleFactor - 1) < 0.01) {
    return
  }

  isManualScale.value = true
  viewer.updateScale({
    scaleFactor,
    drawingDelay: 80,
    origin: [event.clientX, event.clientY],
  })
  currentScale.value = viewer.currentScale
  if (context) {
    context.isManualScale = true
    context.currentScale = currentScale.value
  }
}

function handleWindowKeyDown(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || isReaderKeyboardInputBlocked(event.target)) {
    return
  }

  if (!book.value || selectedStickyNote.value || showOutline.value || showAssistant.value || showSettings.value) {
    return
  }

  const container = getActiveViewerContainer()
  const offset = getKeyboardScrollOffset(event.key)
  if (!container || !offset) {
    return
  }

  event.preventDefault()
  container.scrollBy(offset)
}

function getKeyboardScrollOffset(key: string): ScrollToOptions | null {
  switch (key.toLowerCase()) {
    case 'arrowup':
    case 'w':
      return { top: -KEYBOARD_SCROLL_STEP }
    case 'arrowdown':
    case 's':
      return { top: KEYBOARD_SCROLL_STEP }
    case 'arrowleft':
    case 'a':
      return { left: -KEYBOARD_SCROLL_STEP }
    case 'arrowright':
    case 'd':
      return { left: KEYBOARD_SCROLL_STEP }
    default:
      return null
  }
}

function isReaderKeyboardInputBlocked(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()
  return target.isContentEditable
    || tagName === 'input'
    || tagName === 'textarea'
    || tagName === 'select'
    || tagName === 'button'
}

function handleViewerMouseDown(event: MouseEvent) {
  const container = getActiveViewerContainer()
  if (
    !container
    || !isManualScale.value
    || event.button !== 0
    || (event.target instanceof Element && event.target.closest('.upan-pdf-text-annotation-layer, .upan-pdf-sticky-layer'))
  ) {
    return
  }

  const hasOverflowX = container.scrollWidth > container.clientWidth
  const hasOverflowY = container.scrollHeight > container.clientHeight
  if (!hasOverflowX && !hasOverflowY) {
    return
  }

  event.preventDefault()
  isDragging.value = true
  dragPointerStartX = event.clientX
  dragPointerStartY = event.clientY
  dragScrollStartLeft = container.scrollLeft
  dragScrollStartTop = container.scrollTop
}

function handleWindowMouseMove(event: MouseEvent) {
  const container = getActiveViewerContainer()
  if (!container || !isDragging.value) {
    return
  }

  const deltaX = event.clientX - dragPointerStartX
  const deltaY = event.clientY - dragPointerStartY
  container.scrollLeft = dragScrollStartLeft - deltaX
  container.scrollTop = dragScrollStartTop - deltaY
}

function handleWindowMouseUp() {
  if (!isDragging.value) {
    return
  }

  isDragging.value = false
}

function handleJump() {
  const viewer = getActivePdfViewer()
  const context = getActiveViewerContext()
  if (!book.value || !jumpInput.value || !viewer) {
    return
  }

  const realPage = book.value.preferCorrectedPageJump
    ? jumpInput.value + book.value.coverOffset
    : jumpInput.value

  const targetPage = clampPage(realPage, book.value.pageCount)
  if (context) {
    context.jumpRenderTargetPage = targetPage
    context.jumpRenderStartedAt = performance.now()
  } else {
    jumpRenderTargetPage = targetPage
    jumpRenderStartedAt = performance.now()
  }
  viewer.currentPageNumber = targetPage
}

function searchPrevious() {
  dispatchFind(true)
}

function searchNext() {
  dispatchFind(false)
}

function clearSearch() {
  findMatchesCurrent.value = 0
  findMatchesTotal.value = 0
  findPending.value = false
  dispatchFind(false)
}

function dispatchFind(findPrevious: boolean) {
  const context = getActiveViewerContext()
  const activeEventBus = context?.eventBus ?? eventBus
  const activeFindController = context?.findController ?? findController
  if (!activeEventBus || !activeFindController) {
    return
  }

  const query = findQuery.value.trim()
  const previousQuery = context?.activeFindQuery ?? activeFindQuery
  activeEventBus.dispatch('find', {
    source: activeFindController,
    type: previousQuery === query ? 'again' : '',
    query,
    phraseSearch: true,
    caseSensitive: false,
    entireWord: false,
    highlightAll: Boolean(query),
    findPrevious,
    matchDiacritics: false,
  })

  if (!query) {
    activeFindQuery = ''
    findMatchesCurrent.value = 0
    findMatchesTotal.value = 0
    findPending.value = false
    if (context) {
      context.activeFindQuery = ''
      context.findQuery = ''
      context.findMatchesCurrent = 0
      context.findMatchesTotal = 0
      context.findPending = false
    }
  } else {
    activeFindQuery = query
    if (context) {
      context.activeFindQuery = query
      context.findQuery = query
    }
  }
}

function updateFindMatches(matchesCount?: { current?: number; total?: number }) {
  findMatchesCurrent.value = matchesCount?.current ?? 0
  findMatchesTotal.value = matchesCount?.total ?? 0
}

function handleOutlineExpandedKeysUpdate(keys: Array<string | number>) {
  const nextKeys = normalizeOutlineExpandedKeys(keys)
  outlineExpandedKeys.value = nextKeys

  if (book.value) {
    persistOutlineExpandedKeys(book.value.id, nextKeys)
  }
}

function renderOutlineLabel({ option }: { option: TreeOption }) {
  const displayPageNumber = typeof option.displayPageNumber === 'number' ? option.displayPageNumber : null

  return h('span', { class: 'outline-node-label' }, [
    h('span', { class: 'outline-node-title' }, String(option.label ?? '')),
    displayPageNumber == null
      ? null
      : h('span', { class: 'outline-node-page' }, String(displayPageNumber)),
  ])
}

function mapOutlineDisplayItems(items: PdfOutlineNode[]): PdfOutlineDisplayNode[] {
  return items.map((item) => ({
    ...item,
    displayPageNumber: getOutlineDisplayPageNumber(item.pageNumber),
    children: mapOutlineDisplayItems(item.children),
  }))
}

function getOutlineDisplayPageNumber(pageNumber: number | null) {
  if (pageNumber == null || !book.value?.coverOffset) {
    return pageNumber
  }

  return Math.max(pageNumber - book.value.coverOffset, 0)
}

async function handleOutlineSelected(keys: Array<string | number>) {
  const key = String(keys[0] ?? '')
  const pageNumber = outlineMap.value.get(key) ?? null
  const viewer = getActivePdfViewer()

  if (!pageNumber || !viewer) {
    return
  }

  showOutline.value = false
  viewer.currentPageNumber = pageNumber
}

function handleCoverPageChange(value: number | null) {
  if (!book.value || value == null || !Number.isFinite(value)) {
    return
  }

  const nextCoverOffset = Math.max(value - 1, 0)
  book.value = {
    ...book.value,
    coverOffset: nextCoverOffset,
  }
  syncActiveFastContextFromRefs()
  scheduleReadingSave({ coverOffset: nextCoverOffset })
}

function handlePreferCorrectedChange(value: boolean) {
  if (!book.value) {
    return
  }

  book.value = {
    ...book.value,
    preferCorrectedPageJump: value,
  }
  jumpInput.value = value ? Math.max(currentPage.value - book.value.coverOffset, 1) : currentPage.value
  syncActiveFastContextFromRefs()
  scheduleReadingSave({ preferCorrectedPageJump: value })
}

function restoreOutlineExpandedState(bookId: string) {
  outlineExpandedKeys.value = restoreOutlineExpandedKeys(bookId)
}

function restoreOutlineExpandedKeys(bookId: string) {
  const rawValue = readStorageValue(getOutlineExpandedStorageKey(bookId))

  if (!rawValue) {
    return []
  }

  try {
    const value = JSON.parse(rawValue) as unknown
    if (!Array.isArray(value)) {
      return []
    }

    return normalizeOutlineExpandedKeys(value)
  } catch {
    return []
  }
}

function persistOutlineExpandedKeys(bookId: string, keys: string[]) {
  writeStorageValue(getOutlineExpandedStorageKey(bookId), JSON.stringify(keys))
}

function getOutlineExpandedStorageKey(bookId: string) {
  return `${OUTLINE_EXPANDED_STORAGE_KEY_PREFIX}:${bookId}`
}

function normalizeOutlineExpandedKeys(keys: unknown[]) {
  return Array.from(new Set(
    keys
      .filter((key): key is string | number => typeof key === 'string' || typeof key === 'number')
      .map((key) => String(key))
      .filter(Boolean),
  ))
}

function filterOutlineExpandedKeys(items: PdfOutlineNode[]) {
  if (!book.value || outlineExpandedKeys.value.length === 0) {
    return
  }

  const validKeys = collectOutlineKeys(items)
  const filteredKeys = outlineExpandedKeys.value.filter((key) => validKeys.has(key))
  if (filteredKeys.length === outlineExpandedKeys.value.length) {
    return
  }

  outlineExpandedKeys.value = filteredKeys
  persistOutlineExpandedKeys(book.value.id, filteredKeys)
}

function collectOutlineKeys(items: PdfOutlineNode[]) {
  const keys = new Set<string>()

  const walk = (nodes: PdfOutlineNode[]) => {
    for (const node of nodes) {
      keys.add(node.key)
      walk(node.children)
    }
  }

  walk(items)
  return keys
}

function handleCopyNearbyPagesChange(value: boolean) {
  copyNearbyPages.value = value
  writeBooleanPreference(COPY_NEARBY_PAGES_STORAGE_KEY, value)
}

function isValidCopyRange(startPage: number | null, endPage: number | null, maxPage: number) {
  return startPage != null
    && endPage != null
    && Number.isInteger(startPage)
    && Number.isInteger(endPage)
    && startPage >= 1
    && endPage >= startPage
    && endPage <= maxPage
}

async function refreshMarkdownCopyAvailability(bookId: string) {
  try {
    markdownCopyAvailable.value = await fetchBookshelfPageMarkdownAvailability(bookId)
  } catch {
    markdownCopyAvailable.value = false
  }
}

async function copyCurrentPageMarkdown() {
  if (!book.value || copyingMarkdown.value) {
    return
  }

  copyingMarkdown.value = true
  try {
    const result = await fetchBookshelfPageMarkdown(book.value.id, {
      page: currentPage.value,
      includeNearby: copyNearbyPages.value,
      slot: readingSlot.value,
    })
    await navigator.clipboard.writeText(result.markdown)
    message.success(copyNearbyPages.value && result.pages.length > 1 ? '已复制附近页面文本。' : '已复制本页文本。')
  } catch (error) {
    message.error(getErrorMessage(error, '复制页面 MD 失败。'))
  } finally {
    copyingMarkdown.value = false
  }
}

async function copyPageRangeMarkdown() {
  if (!book.value || !canCopyPageRange.value || copyRangeStart.value == null || copyRangeEnd.value == null) {
    return
  }

  copyingPageRange.value = true
  try {
    const result = await fetchBookshelfPageMarkdown(book.value.id, {
      startPage: copyRangeStart.value,
      endPage: copyRangeEnd.value,
      slot: readingSlot.value,
    })
    await navigator.clipboard.writeText(result.markdown)
    message.success(`已复制 ${result.pages.length} 页文本。`)
  } catch (error) {
    message.error(getErrorMessage(error, '复制页码范围失败。'))
  } finally {
    copyingPageRange.value = false
  }
}

async function copyCurrentPageImage() {
  if (!book.value || copyingImage.value) {
    return
  }

  const document = getActivePdfDocument()
  if (!document) {
    message.error('PDF 尚未加载完成。')
    return
  }

  copyingImage.value = true
  try {
    const pageNumbers = resolveCopyImagePages(currentPage.value, book.value.pageCount, copyNearbyPages.value)
    const blob = await renderPagesToClipboardImage(document, pageNumbers)
    await writeImageBlobToClipboard(blob)
    message.success(copyNearbyPages.value && pageNumbers.length > 1 ? '已复制附近页面图片。' : '已复制本页图片。')
  } catch (error) {
    message.error(getErrorMessage(error, '复制页面图片失败。'))
  } finally {
    copyingImage.value = false
  }
}

function getActivePdfDocument() {
  return getActiveViewerContext()?.pdfDocument ?? pdfDocument
}

function resolveCopyImagePages(page: number, pageCount: number, includeNearby: boolean) {
  const pages = includeNearby ? [page - 1, page, page + 1] : [page]
  return Array.from(new Set(pages))
    .filter((pageNumber) => pageNumber >= 1 && pageNumber <= pageCount)
}

async function renderPagesToClipboardImage(sourceDocument: PDFDocumentProxy, pageNumbers: number[]) {
  const pageCanvases = []
  for (const pageNumber of pageNumbers) {
    const page = await sourceDocument.getPage(pageNumber)
    pageCanvases.push({
      pageNumber,
      canvas: await renderPdfPageForClipboard(page),
    })
  }

  const maxWidth = Math.max(...pageCanvases.map((page) => page.canvas.width))
  const totalHeight = pageCanvases.reduce((sum, page, index) => {
    return sum + page.canvas.height + (index === 0 ? 0 : COPY_IMAGE_GAP)
  }, 0)
  const targetCanvas = document.createElement('canvas')
  targetCanvas.width = maxWidth
  targetCanvas.height = totalHeight
  const context = getCanvasContext(targetCanvas)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, targetCanvas.width, targetCanvas.height)

  let offsetY = 0
  for (const [index, page] of pageCanvases.entries()) {
    if (index > 0) {
      offsetY += COPY_IMAGE_GAP
    }

    const offsetX = Math.floor((maxWidth - page.canvas.width) / 2)
    context.drawImage(page.canvas, offsetX, offsetY)
    offsetY += page.canvas.height
  }

  return canvasToPngBlob(targetCanvas)
}

async function renderPdfPageForClipboard(page: PDFPageProxy) {
  const baseScale = COPY_IMAGE_DPI / 72
  const baseViewport = page.getViewport({ scale: baseScale })
  const dimensionScale = Math.min(1, COPY_IMAGE_MAX_DIMENSION / Math.max(baseViewport.width, baseViewport.height))
  const pixelScale = Math.min(1, Math.sqrt(COPY_IMAGE_MAX_PIXELS / (baseViewport.width * baseViewport.height)))
  const viewport = page.getViewport({ scale: baseScale * Math.min(dimensionScale, pixelScale) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(Math.floor(viewport.width), 1)
  canvas.height = Math.max(Math.floor(viewport.height), 1)
  const context = getCanvasContext(canvas)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: context, viewport }).promise
  page.cleanup()

  return canvas
}

function getCanvasContext(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) {
    throw new Error('无法创建图片画布。')
  }

  return context
}

function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
        return
      }

      reject(new Error('生成图片失败。'))
    }, 'image/png')
  })
}

async function writeImageBlobToClipboard(blob: Blob) {
  if (window.upanDesktop?.writeImageToClipboard) {
    const result = await window.upanDesktop.writeImageToClipboard({
      png: new Uint8Array(await blob.arrayBuffer()),
    })
    if (!result.ok) {
      throw new Error(result.message || '写入系统剪贴板失败。')
    }
    return
  }

  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前环境不支持复制图片到剪贴板。')
  }

  await navigator.clipboard.write([
    new ClipboardItem({
      [blob.type]: blob,
    }),
  ])
}

function scheduleReadingSave(patch: {
  currentPage?: number
  coverOffset?: number
  preferCorrectedPageJump?: boolean
}, slot: BookshelfReadingSlot = readingSlot.value, sourceBook: BookshelfBookRecord | null = book.value) {
  if (!sourceBook) {
    return
  }

  const payload = {
    currentPage: patch.currentPage ?? sourceBook.currentPage,
    coverOffset: patch.coverOffset ?? sourceBook.coverOffset,
    preferCorrectedPageJump: patch.preferCorrectedPageJump ?? sourceBook.preferCorrectedPageJump,
  }
  const targetSlot = slot
  const targetBookId = sourceBook.id

  const nextBook = {
    ...sourceBook,
    currentPage: payload.currentPage,
    coverOffset: payload.coverOffset,
    preferCorrectedPageJump: payload.preferCorrectedPageJump,
  }

  if (targetSlot === readingSlot.value) {
    book.value = nextBook
  }

  if (dockStore.fastSwitchEnabled) {
    fastViewerContexts[targetSlot].book = nextBook
    fastViewerContexts[targetSlot].currentPage = payload.currentPage
  }

  if (saveTimers[targetSlot]) {
    window.clearTimeout(saveTimers[targetSlot]!)
  }

  saveTimers[targetSlot] = window.setTimeout(async () => {
    try {
      const savedBook = await updateBookshelfBookReading(targetBookId, payload, targetSlot)
      if (dockStore.fastSwitchEnabled && fastViewerContexts[targetSlot].book?.id === targetBookId) {
        fastViewerContexts[targetSlot].book = savedBook
      }
      if (targetSlot === readingSlot.value && book.value?.id === targetBookId) {
        book.value = savedBook
      }
    } catch (error) {
      message.error(getErrorMessage(error, '保存阅读状态失败。'))
    } finally {
      saveTimers[targetSlot] = null
    }
  }, patch.currentPage != null ? 360 : 120)
}

function buildOutlineMap(items: PdfOutlineNode[]) {
  const map = new Map<string, number | null>()

  const walk = (nodes: PdfOutlineNode[]) => {
    for (const node of nodes) {
      map.set(node.key, node.pageNumber)
      walk(node.children)
    }
  }

  walk(items)
  return map
}

function clampPage(page: number, pageCount: number) {
  return Math.min(Math.max(page, 1), pageCount)
}

function clampScaleFactor(scaleFactor: number) {
  return Math.min(Math.max(scaleFactor, 0.85), 1.15)
}

function logPdfPerf(label: string, startedAt: number) {
  const duration = Math.round(performance.now() - startedAt)
  console.info(`[pdf-perf] ${label}: ${duration}ms`)
}

function invalidateReaderLoad() {
  readerLoadSequence += 1
  return readerLoadSequence
}

function invalidateFastReaderLoad(slot: BookshelfReadingSlot) {
  fastReaderLoadSequences[slot] += 1
  return fastReaderLoadSequences[slot]
}

function invalidateFastReaderLoads() {
  invalidateFastReaderLoad('main')
  invalidateFastReaderLoad('copy')
}

function ensureActiveReaderLoad(loadSequence: number) {
  if (loadSequence !== readerLoadSequence) {
    throw new Error('BOOKSHELF_PDF_LOAD_SUPERSEDED')
  }
}

function ensureActiveFastReaderLoad(slot: BookshelfReadingSlot, loadSequence: number) {
  if (loadSequence !== fastReaderLoadSequences[slot]) {
    throw new Error('BOOKSHELF_FAST_PDF_LOAD_SUPERSEDED')
  }
}

function isPdfLoadInterrupted(error: unknown, loadSequence: number) {
  if (loadSequence !== readerLoadSequence) {
    return true
  }

  if (!(error instanceof Error)) {
    return false
  }

  return error.message === 'BOOKSHELF_PDF_LOAD_SUPERSEDED'
    || error.name === 'AbortException'
    || error.name === 'RenderingCancelledException'
}

function isFastPdfLoadInterrupted(error: unknown, slot: BookshelfReadingSlot, loadSequence: number) {
  if (loadSequence !== fastReaderLoadSequences[slot]) {
    return true
  }

  if (!(error instanceof Error)) {
    return false
  }

  return error.message === 'BOOKSHELF_FAST_PDF_LOAD_SUPERSEDED'
    || error.name === 'AbortException'
    || error.name === 'RenderingCancelledException'
}

function destroyViewer() {
  const container = viewerContainerRef.value
  if (container) {
    container.removeEventListener('wheel', handleViewerWheel)
  }
  if (attachedViewerSlot) {
    textAnnotationController.detachViewer(attachedViewerSlot)
    stickyNoteController.detachViewer(attachedViewerSlot)
    attachedViewerSlot = null
  }

  isDragging.value = false
  pendingInitialPageNumber = null
  initialRenderTargetPage = null
  initialRenderPromise = null
  resolveInitialRender = null
  jumpRenderTargetPage = null
  jumpRenderStartedAt = null

  if (eventBus) {
    eventBus = null
  }

  if (pdfViewer) {
    pdfViewer.cleanup()
    pdfViewer.setDocument(null as never)
    pdfViewer = null
  }

  if (linkService) {
    linkService.setDocument(null)
    linkService.setViewer(null as never)
    linkService = null
  }

  if (findController) {
    findController.setDocument(null as never)
    findController = null
  }

  if (pdfDocument) {
    void pdfDocument.destroy()
    pdfDocument = null
  }

  if (pdfLoadingTask) {
    void pdfLoadingTask.destroy()
    pdfLoadingTask = null
  }
}

function destroyFastViewers() {
  destroyFastViewer('main')
  destroyFastViewer('copy')
}

function destroyFastViewer(slot: BookshelfReadingSlot) {
  const context = fastViewerContexts[slot]

  textAnnotationController.detachViewer(slot)
  stickyNoteController.detachViewer(slot)

  if (context.container) {
    context.container.removeEventListener('wheel', handleViewerWheel)
  }

  context.pendingInitialPageNumber = null
  context.initialRenderTargetPage = null
  context.initialRenderPromise = null
  context.resolveInitialRender = null
  context.jumpRenderTargetPage = null
  context.jumpRenderStartedAt = null

  if (context.eventBus) {
    context.eventBus = null
  }

  if (context.pdfViewer) {
    context.pdfViewer.cleanup()
    context.pdfViewer.setDocument(null as never)
    context.pdfViewer = null
  }

  if (context.linkService) {
    context.linkService.setDocument(null)
    context.linkService.setViewer(null as never)
    context.linkService = null
  }

  if (context.findController) {
    context.findController.setDocument(null as never)
    context.findController = null
  }

  if (context.pdfDocument) {
    void context.pdfDocument.destroy()
    context.pdfDocument = null
  }

  if (context.pdfLoadingTask) {
    void context.pdfLoadingTask.destroy()
    context.pdfLoadingTask = null
  }

  context.book = null
  context.outlineItems = []
  context.outlineMap = new Map()
  context.outlineLoading = false
  context.findQuery = ''
  context.findMatchesCurrent = 0
  context.findMatchesTotal = 0
  context.findPending = false
  context.activeFindQuery = ''
  context.currentPage = 1
  context.currentScale = 1
  context.isManualScale = false
  context.loadPromise = null

  if (slot === readingSlot.value) {
    isDragging.value = false
  }
}
</script>

<style scoped>
.reader-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.toolbar-main {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.toolbar-copy {
  min-width: 0;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.book-name {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
}

.book-meta {
  margin: 4px 0 0;
  color: var(--upan-muted-text);
  font-size: 13px;
}

.page-jump,
.zoom-actions,
.find-actions,
.copy-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.find-actions {
  min-width: 360px;
}

.find-actions :deep(.n-input) {
  width: 150px;
}

.find-status {
  min-width: 56px;
  font-size: 12px;
}

.toolbar-text {
  font-size: 12px;
}

.zoom-value {
  min-width: 52px;
  text-align: center;
}

.reader-viewer-stage {
  position: absolute;
  inset: 0;
}

.reader-loading-cover {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    linear-gradient(180deg, var(--upan-page-bg-gradient-start) 0%, var(--upan-page-bg-gradient-end) 100%);
}

.reader-scroll {
  position: absolute;
  inset: 0;
  overflow: auto;
  padding: 12px 0 36px;
  visibility: hidden;
  pointer-events: none;
}

.reader-scroll--active {
  visibility: visible;
  pointer-events: auto;
}

.reader-scroll--pannable {
  cursor: grab;
}

.reader-scroll--dragging {
  cursor: grabbing;
  user-select: none;
}

:deep(.pdfViewer) {
  width: 100%;
}

:deep(.pdfViewer .page) {
  margin: 0 auto 10px !important;
  border: none !important;
  box-shadow: 0 16px 42px rgba(17, 17, 17, 0.12);
}

:deep(.pdfViewer .page.loading) {
  background:
    linear-gradient(180deg, var(--upan-panel-bg), var(--upan-surface-bg));
}

:deep(.pdfViewer.removePageBorders .page) {
  margin: 0 auto 10px !important;
}

:deep(.textLayer span::selection) {
  color: transparent;
  -webkit-text-fill-color: transparent;
  background: rgba(41, 121, 255, 0.22);
}

:deep(.textLayer span::-moz-selection) {
  color: transparent;
  background: rgba(41, 121, 255, 0.22);
}

.overlay-mask {
  position: fixed;
  inset: 0;
  z-index: 29;
  background: rgba(17, 17, 17, 0.12);
}

.overlay-panel {
  position: fixed;
  top: 96px;
  bottom: 20px;
  z-index: 30;
  width: 320px;
  padding: 16px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 22px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
  overflow: auto;
}

.overlay-panel-left {
  left: 20px;
}

.overlay-panel-right {
  right: 20px;
}

.reader-outline-mask-enter-active,
.reader-outline-mask-leave-active {
  transition: opacity 120ms ease;
}

.reader-outline-mask-enter-from,
.reader-outline-mask-leave-to {
  opacity: 0;
}

.reader-outline-panel-enter-active,
.reader-outline-panel-leave-active {
  transition:
    opacity 140ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.reader-outline-panel-enter-from,
.reader-outline-panel-leave-to {
  opacity: 0;
  transform: translate3d(-12px, 0, 0);
}

.overlay-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  font-size: 15px;
  font-weight: 600;
}

.overlay-empty {
  color: var(--upan-muted-text);
}

:deep(.outline-node-label) {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
}

:deep(.outline-node-title) {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

:deep(.outline-node-page) {
  flex: 0 0 auto;
  min-width: 28px;
  color: var(--upan-muted-text);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.setting-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
}

.setting-block + .setting-block {
  margin-top: 12px;
}

.setting-title {
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.setting-row :deep(.n-switch) {
  flex: 0 0 auto;
}

.setting-range-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.setting-range-row span {
  color: var(--upan-muted-text);
  font-size: 13px;
}

.setting-number-input {
  width: 112px;
  flex: 0 0 auto;
}

.setting-actions {
  display: flex;
  gap: 10px;
}

@media (max-width: 1100px) {
  .reader-toolbar {
    flex-direction: column;
  }

  .toolbar-actions {
    justify-content: flex-start;
  }

  .overlay-panel {
    top: 86px;
    left: 12px;
    right: 12px;
    width: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .reader-outline-mask-enter-active,
  .reader-outline-mask-leave-active,
  .reader-outline-panel-enter-active,
  .reader-outline-panel-leave-active {
    transition-duration: 0.01ms;
  }

  .reader-outline-panel-enter-from,
  .reader-outline-panel-leave-to {
    transform: none;
  }
}
</style>
