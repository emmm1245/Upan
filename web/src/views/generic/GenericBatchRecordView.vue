<!-- 这个文件用于渲染用户自定义通用模块批量录入页。 -->
<template>
  <section class="generic-batch-page">
    <div class="mode-strip">
      <n-space :size="10">
        <n-button :type="mode === 'point' ? 'primary' : 'default'" :secondary="mode !== 'point'" @click="mode = 'point'">知识点导入</n-button>
        <n-button :type="mode === 'mistake' ? 'primary' : 'default'" :secondary="mode !== 'mistake'" @click="mode = 'mistake'">错题导入</n-button>
      </n-space>
    </div>

    <section class="panel source-panel">
      <div class="panel-header">
        <h3 class="panel-title">录入方式</h3>
        <n-button secondary @click="showGuideModal = true">查看说明书</n-button>
      </div>

      <n-space :size="10" class="source-toggle">
        <n-button :type="inputSource === 'file' ? 'primary' : 'default'" :secondary="inputSource !== 'file'" @click="handleChangeInputSource('file')">文件导入</n-button>
        <n-button :type="inputSource === 'text' ? 'primary' : 'default'" :secondary="inputSource !== 'text'" @click="handleChangeInputSource('text')">输入框录入</n-button>
      </n-space>

      <div class="recorded-at-row">
        <span class="recorded-at-label">记录时间</span>
        <n-date-picker v-model:value="batchRecordedAt" type="datetime" clearable class="recorded-at-picker" />
      </div>
    </section>

    <section v-if="inputSource === 'file'" class="panel upload-panel">
      <n-upload accept=".md,.txt" :default-upload="false" :file-list="[]" :show-file-list="false" @before-upload="handleBeforeUpload">
        <n-upload-dragger>
          <div class="upload-dragger-content">
            <div class="upload-title">拖入或点击选择 `.md` / `.txt` 文件</div>
            <p class="upload-description">文件内容会先在前端按 `---` 切块，确认后再逐条导入。</p>
            <p v-if="selectedFileName" class="upload-file-name">当前文件：{{ selectedFileName }}</p>
          </div>
        </n-upload-dragger>
      </n-upload>
    </section>

    <section v-else class="panel input-panel">
      <div class="panel-header">
        <h3 class="panel-title">批量输入</h3>
        <n-button type="primary" @click="handleParseInputText">解析输入内容</n-button>
      </div>
      <n-input v-model:value="inputText" type="textarea" :autosize="{ minRows: 12, maxRows: 24 }" :placeholder="inputPlaceholder" />
      <p class="input-hint">仍然使用 `---` 分隔多条内容。先解析预览，再决定是否批量导入。</p>
    </section>

    <n-alert v-if="parseErrorMessage" type="error" :show-icon="false">
      {{ parseErrorMessage }}
    </n-alert>

    <section v-if="chunkContents.length > 0" class="panel preview-panel">
      <div class="panel-header">
        <h3 class="panel-title">解析预览</h3>
        <n-tag size="small" round>共 {{ chunkContents.length }} 块</n-tag>
      </div>

      <n-space justify="end" :size="12" class="action-row">
        <n-button secondary :disabled="importing || tagging" @click="handleClear">清空</n-button>
        <n-button type="primary" :loading="tagging" :disabled="importing" @click="handlePreviewAiTags">补全AI标签</n-button>
        <n-button :disabled="importing || tagging" :loading="importing" @click="handleImport">确认批量导入</n-button>
      </n-space>

      <div class="chunk-list">
        <article v-for="(chunk, index) in chunkContents" :key="chunk.id" class="chunk-card">
          <div class="chunk-header">
            <div>
              <h4 class="chunk-title">第 {{ chunk.index }} 块</h4>
              <p class="chunk-subtitle">{{ mode === 'point' ? '知识点' : '错题' }}</p>
            </div>
            <n-space :size="8" class="status-group">
              <n-tag :type="getStatusType(chunkStates[index]?.status ?? 'pending')" round size="small">
                {{ getStatusLabel(chunkStates[index]?.status ?? 'pending') }}
              </n-tag>
              <n-tag v-if="chunkStates[index]?.tagging" type="info" round size="small">AI 标签中</n-tag>
            </n-space>
          </div>

          <div class="preview-block">
            <div class="preview-title-row">
              <span class="preview-label">{{ mode === 'point' ? '正文' : '题目' }}</span>
              <n-button text type="error" @click="handleRemoveChunk(index)">删除这一块</n-button>
            </div>
            <div class="preview-body">
              <app-markdown-renderer :content="chunk.contentMd" empty-text="暂无内容。" />
            </div>
          </div>

          <div v-if="mode === 'mistake'" class="preview-block">
            <span class="preview-label">答案</span>
            <div class="preview-body">
              <app-markdown-renderer :content="chunk.answerMd" empty-text="暂无答案。" />
            </div>
          </div>

          <div class="preview-block">
            <span class="preview-label">标签</span>
            <div class="result-row">
              <span v-if="chunkStates[index]?.tagMessage" class="result-text">{{ chunkStates[index]?.tagMessage }}</span>
              <n-space :size="8" class="tag-list">
                <n-tag v-for="tag in chunkStates[index]?.resultTagNames ?? []" :key="tag" size="small" round>{{ tag }}</n-tag>
                <span v-if="(chunkStates[index]?.resultTagNames.length ?? 0) === 0 && !chunkStates[index]?.tagging" class="empty-tag-text">还没有标签</span>
              </n-space>
            </div>
          </div>
        </article>
      </div>
    </section>

    <n-modal v-model:show="showGuideModal" preset="card" title="批量录入说明书" class="guide-modal" :bordered="false" style="max-width: 880px">
      <n-tabs type="line" animated>
        <n-tab-pane name="point" tab="知识点导入">
          <p class="guide-text">每条知识点直接写正文内容，用单独一行的 `---` 分隔多条。</p>
          <pre class="guide-code"># 核心概念

这里写知识点正文。
---
# 第二个知识点

这里写另一条内容。</pre>
        </n-tab-pane>
        <n-tab-pane name="mistake" tab="错题导入">
          <p class="guide-text">每个 chunk 都必须包含 `题目：` 和 `答案：`。中英文冒号都支持。</p>
          <pre class="guide-code">题目：
这里写题目。

答案：
这里写答案或解析。</pre>
        </n-tab-pane>
      </n-tabs>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { UploadFileInfo } from 'naive-ui'
import { NAlert, NButton, NDatePicker, NInput, NModal, NSpace, NTabPane, NTag, NTabs, NUpload, NUploadDragger, useMessage } from 'naive-ui'

import {
  createGenericMistake,
  createGenericPoint,
  previewGenericTagSuggestion,
  type GenericItemRecord,
} from '../../app/api/generic-modules'
import { toIsoDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'

type BatchMode = 'point' | 'mistake'
type InputSource = 'file' | 'text'
type ChunkStatus = 'pending' | 'success' | 'failed'

type ParsedChunkContent = {
  id: string
  index: number
  rawText: string
  contentMd: string
  answerMd: string
  recordedAt: string
}

type ParsedChunkState = {
  canImport: boolean
  tagging: boolean
  status: ChunkStatus
  tagMessage: string
  resultTagIds: string[]
  resultTagNames: string[]
}

const route = useRoute()
const message = useMessage()
const moduleId = computed(() => String(route.params.moduleId ?? ''))
const mode = ref<BatchMode>('point')
const inputSource = ref<InputSource>('file')
const batchRecordedAt = ref<number | null>(Date.now())
const selectedFileName = ref('')
const inputText = ref('')
const showGuideModal = ref(false)
const parseErrorMessage = ref('')
const importing = ref(false)
const tagging = ref(false)
const chunkContents = ref<ParsedChunkContent[]>([])
const chunkStates = ref<ParsedChunkState[]>([])

watch(mode, () => {
  handleClear()
})

watch(batchRecordedAt, () => {
  const recordedAt = getBatchRecordedAtIso()
  chunkContents.value = chunkContents.value.map((item) => ({ ...item, recordedAt }))
})

const inputPlaceholder = computed(() => (
  mode.value === 'point'
    ? '每条知识点之间用 --- 分隔，例如：\n# 核心概念\n\n这里写知识点正文。\n---\n# 第二个知识点\n\n这里写另一条内容。'
    : '每道错题之间用 --- 分隔，例如：\n题目：\n这里写题目。\n\n答案：\n这里写答案或解析。'
))

function handleBeforeUpload(data: { file: UploadFileInfo }) {
  const file = data.file.file

  if (!file) {
    parseErrorMessage.value = '读取文件失败。'
    return false
  }

  void readAndParseFile(file)
  return false
}

function handleChangeInputSource(source: InputSource) {
  if (inputSource.value === source) {
    return
  }

  inputSource.value = source
  handleClear()
}

async function readAndParseFile(file: File) {
  selectedFileName.value = file.name

  try {
    parseText(await file.text())
  } catch (error) {
    parseErrorMessage.value = getErrorMessage(error, '解析文件失败。')
  }
}

function handleParseInputText() {
  if (!inputText.value.trim()) {
    parseErrorMessage.value = '请先输入要批量录入的内容。'
    chunkContents.value = []
    chunkStates.value = []
    return
  }

  selectedFileName.value = ''
  parseText(inputText.value)
}

function parseText(text: string) {
  parseErrorMessage.value = ''
  chunkContents.value = []
  chunkStates.value = []

  const parsed = mode.value === 'point' ? parsePointChunks(text) : parseMistakeChunks(text)
  chunkContents.value = parsed.map((item) => item.content)
  chunkStates.value = parsed.map((item) => item.state)

  if (parsed.length === 0) {
    parseErrorMessage.value = '没有解析出可导入的内容，请检查是否按 `---` 分隔。'
  }
}

function parsePointChunks(text: string) {
  return splitChunks(text).map((rawText, index) => createChunkRecord({
    index: index + 1,
    rawText,
    contentMd: rawText.trim(),
    answerMd: '',
    recordedAt: getBatchRecordedAtIso(),
  }))
}

function parseMistakeChunks(text: string) {
  return splitChunks(text).map((rawText, index) => {
    try {
      return createChunkRecord({
        index: index + 1,
        rawText,
        ...parseMistakeChunk(rawText),
        recordedAt: getBatchRecordedAtIso(),
      })
    } catch {
      const invalidChunk = createChunkRecord({
        index: index + 1,
        rawText,
        contentMd: rawText,
        answerMd: '',
        recordedAt: getBatchRecordedAtIso(),
      })

      invalidChunk.state.canImport = false
      invalidChunk.state.status = 'failed'
      invalidChunk.state.tagMessage = '当前块格式不正确，不能执行 AI 标签或导入。'
      return invalidChunk
    }
  })
}

function splitChunks(text: string) {
  return text.split(/\r?\n\s*---\s*\r?\n/g).map((item) => item.trim()).filter(Boolean)
}

function parseMistakeChunk(rawText: string) {
  const normalized = rawText.replace(/\r\n/g, '\n').trim()

  if (!startsWithLabel(normalized, '题目')) {
    throw new Error('错题格式不正确。')
  }

  const answerMatch = normalized.match(/\n答案(?:解析)?[:：]/)

  if (!answerMatch?.index) {
    throw new Error('错题格式不正确。')
  }

  const contentMd = normalized.slice(getLabelPrefixLength(normalized, '题目'), answerMatch.index).trim()
  const answerMd = normalized.slice(answerMatch.index + answerMatch[0].length).trim()

  if (!contentMd) {
    throw new Error('题目内容不能为空。')
  }

  return { contentMd, answerMd }
}

function createChunkRecord(input: {
  index: number
  rawText: string
  contentMd: string
  answerMd: string
  recordedAt: string
}): { content: ParsedChunkContent; state: ParsedChunkState } {
  return {
    content: {
      id: `${Date.now()}-${input.index}-${Math.random().toString(16).slice(2, 8)}`,
      index: input.index,
      rawText: input.rawText,
      contentMd: input.contentMd,
      answerMd: input.answerMd,
      recordedAt: input.recordedAt,
    },
    state: {
      canImport: true,
      tagging: false,
      status: 'pending',
      tagMessage: '',
      resultTagIds: [],
      resultTagNames: [],
    },
  }
}

async function handlePreviewAiTags() {
  if (chunkContents.value.length === 0 || !moduleId.value) {
    message.warning('请先解析内容。')
    return
  }

  tagging.value = true

  try {
    for (let index = 0; index < chunkContents.value.length; index += 1) {
      const state = chunkStates.value[index]

      if (state?.canImport && state.resultTagIds.length === 0) {
        await previewSingleChunkTags(index)
      }
    }

    message.success('AI 标签处理完成。')
  } finally {
    tagging.value = false
  }
}

async function previewSingleChunkTags(index: number) {
  const chunk = chunkContents.value[index]
  const state = chunkStates.value[index]

  if (!chunk || !state) {
    return
  }

  updateChunkState(index, {
    tagging: true,
    tagMessage: 'AI 正在推荐标签...',
    resultTagIds: [],
    resultTagNames: [],
  })

  try {
    const result = await previewGenericTagSuggestion(moduleId.value, {
      type: mode.value,
      contentMd: chunk.contentMd,
      answerMd: chunk.answerMd,
    })

    updateChunkState(index, {
      tagging: false,
      resultTagIds: result.tagIds,
      resultTagNames: result.tagNames,
      tagMessage: result.usedFallback
        ? 'AI 标签生成失败。'
        : result.tagNames.length === 0
          ? '未命中标签。'
          : 'AI 标签已更新。',
    })
  } catch (error) {
    updateChunkState(index, {
      tagging: false,
      resultTagIds: [],
      resultTagNames: [],
      tagMessage: getErrorMessage(error, 'AI 标签失败。'),
    })
  }
}

async function handleImport() {
  if (chunkContents.value.length === 0 || !moduleId.value) {
    message.warning('请先解析内容。')
    return
  }

  if (batchRecordedAt.value == null) {
    message.warning('请先选择记录时间。')
    return
  }

  importing.value = true

  try {
    let importedCount = 0
    let failedCount = 0

    for (let index = 0; index < chunkContents.value.length; index += 1) {
      const ok = await importSingleChunk(index)
      if (ok) {
        importedCount += 1
      } else {
        failedCount += 1
      }
    }

    if (failedCount === 0) {
      handleClear()
      message.success(`批量导入完成，共导入 ${importedCount} 条。`)
    } else {
      message.error(`批量导入完成，但有 ${failedCount} 条失败。`)
    }
  } finally {
    importing.value = false
  }
}

async function importSingleChunk(index: number) {
  const chunk = chunkContents.value[index]
  const state = chunkStates.value[index]

  if (!chunk || !state || !state.canImport || state.status === 'success') {
    return false
  }

  try {
    const item = mode.value === 'point'
      ? await createGenericPoint(moduleId.value, {
          contentMd: chunk.contentMd,
          recordedAt: chunk.recordedAt,
          tagIds: state.resultTagIds,
          useAiTags: false,
        })
      : await createGenericMistake(moduleId.value, {
          contentMd: chunk.contentMd,
          answerMd: chunk.answerMd,
          recordedAt: chunk.recordedAt,
          tagIds: state.resultTagIds,
          useAiTags: false,
        })

    applyImportResult(index, item)
    return true
  } catch (error) {
    updateChunkState(index, {
      status: 'failed',
      tagMessage: getErrorMessage(error, '导入失败。'),
    })
    return false
  }
}

function applyImportResult(index: number, item: GenericItemRecord) {
  updateChunkState(index, {
    status: 'success',
    resultTagIds: item.tags.map((tag) => tag.id),
    resultTagNames: item.tags.map((tag) => tag.name),
    tagMessage: item.tags.length > 0 ? '已按当前标签导入。' : '已导入，当前无标签。',
  })
}

function updateChunkState(index: number, patch: Partial<ParsedChunkState>) {
  const target = chunkStates.value[index]

  if (target) {
    Object.assign(target, patch)
  }
}

function handleClear() {
  batchRecordedAt.value = null
  selectedFileName.value = ''
  inputText.value = ''
  parseErrorMessage.value = ''
  chunkContents.value = []
  chunkStates.value = []
}

function handleRemoveChunk(index: number) {
  chunkContents.value.splice(index, 1)
  chunkStates.value.splice(index, 1)
}

function startsWithLabel(text: string, label: string) {
  return text.startsWith(`${label}：`) || text.startsWith(`${label}:`)
}

function getLabelPrefixLength(text: string, label: string) {
  return text.startsWith(`${label}：`) ? `${label}：`.length : `${label}:`.length
}

function getStatusLabel(status: ChunkStatus) {
  return status === 'success' ? '导入成功' : status === 'failed' ? '导入失败' : '待导入'
}

function getStatusType(status: ChunkStatus) {
  return status === 'success' ? 'success' as const : status === 'failed' ? 'error' as const : 'default' as const
}

function getBatchRecordedAtIso() {
  return toIsoDateTime(batchRecordedAt.value)
}
</script>

<style scoped>
.generic-batch-page {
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

.panel-header,
.chunk-header,
.preview-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.panel-title,
.chunk-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.source-panel,
.preview-panel,
.input-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.recorded-at-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 320px;
}

.recorded-at-label,
.preview-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.recorded-at-picker {
  width: 100%;
}

.upload-dragger-content {
  padding: 36px 12px;
  text-align: center;
}

.upload-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.upload-description,
.upload-file-name,
.input-hint,
.guide-text,
.chunk-subtitle,
.result-text,
.empty-tag-text {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.action-row {
  width: 100%;
}

.chunk-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.chunk-card {
  padding: 18px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 16px;
  background: var(--upan-surface-bg);
}

.preview-block {
  margin-top: 16px;
  padding-top: 16px;
}

.preview-block + .preview-block {
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.preview-body,
.result-row {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--upan-divider) 78%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-panel-bg) 84%, var(--upan-page-bg));
}

.tag-list {
  margin-top: 10px;
}

.guide-code {
  margin: 14px 0 0;
  padding: 14px;
  overflow: auto;
  border-radius: 14px;
  background: #23211b;
  color: #f7f3ea;
  font-size: 12px;
  line-height: 1.7;
}

@media (max-width: 960px) {
  .chunk-header {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
