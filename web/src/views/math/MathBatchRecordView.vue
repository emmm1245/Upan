<!-- 这个文件用于渲染数学批量录入页并处理文件解析与逐条导入。 -->
<template>
  <section class="math-batch-page">
    <div class="mode-strip">
      <n-space :size="10">
        <n-button
          :type="mode === 'point' ? 'primary' : 'default'"
          :secondary="mode !== 'point'"
          @click="mode = 'point'"
        >
          知识点导入
        </n-button>
        <n-button
          :type="mode === 'mistake' ? 'primary' : 'default'"
          :secondary="mode !== 'mistake'"
          @click="mode = 'mistake'"
        >
          错题导入
        </n-button>
      </n-space>
    </div>

    <section class="panel source-panel">
      <div class="panel-header">
        <h3 class="panel-title">录入方式</h3>
        <n-button secondary @click="showGuideModal = true">查看说明书</n-button>
      </div>

      <n-space :size="10" class="source-toggle">
        <n-button
          :type="inputSource === 'file' ? 'primary' : 'default'"
          :secondary="inputSource !== 'file'"
          @click="handleChangeInputSource('file')"
        >
          文件导入
        </n-button>
        <n-button
          :type="inputSource === 'text' ? 'primary' : 'default'"
          :secondary="inputSource !== 'text'"
          @click="handleChangeInputSource('text')"
        >
          输入框录入
        </n-button>
      </n-space>

      <div class="recorded-at-row">
        <span class="recorded-at-label">记录时间</span>
        <n-date-picker
          v-model:value="batchRecordedAt"
          type="datetime"
          clearable
          class="recorded-at-picker"
        />
      </div>
    </section>

    <section v-if="inputSource === 'file'" class="panel upload-panel">
      <n-upload
        accept=".md,.txt"
        :default-upload="false"
        :file-list="[]"
        :show-file-list="false"
        @before-upload="handleBeforeUpload"
      >
        <n-upload-dragger>
          <div class="upload-dragger-content">
            <div class="upload-title">拖入或点击选择 `.md` / `.txt` 文件</div>
            <p class="upload-description">
              文件内容会先在前端按 `---` 切块，只有你确认后才会开始逐条导入。
            </p>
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

      <n-input
        v-model:value="inputText"
        type="textarea"
        :autosize="{ minRows: 12, maxRows: 24 }"
        :placeholder="inputPlaceholder"
      />
      <p class="input-hint">
        仍然使用 `---` 分隔多条内容。先解析预览，再决定是否批量导入。
      </p>
    </section>

    <n-alert v-if="parseErrorMessage" type="error" :show-icon="false">
      {{ parseErrorMessage }}
    </n-alert>

    <section v-if="chunkContents.length > 0" class="panel preview-panel">
      <div class="panel-header">
        <h3 class="panel-title">解析预览</h3>
        <n-tag size="small" round>共 {{ chunkContents.length }} 块</n-tag>
      </div>

      <n-grid cols="1 s:2 m:3 l:5" responsive="screen" :x-gap="12" :y-gap="12" class="summary-grid">
        <n-gi>
          <div class="summary-card">
            <n-statistic label="待导入" :value="summary.pending" />
          </div>
        </n-gi>
        <n-gi>
          <div class="summary-card">
            <n-statistic label="已打标签" :value="summary.tagged" />
          </div>
        </n-gi>
        <n-gi>
          <div class="summary-card">
            <n-statistic label="成功" :value="summary.success" />
          </div>
        </n-gi>
        <n-gi>
          <div class="summary-card">
            <n-statistic label="失败" :value="summary.failed" />
          </div>
        </n-gi>
        <n-gi>
          <div class="summary-card">
            <n-statistic label="未打标签" :value="summary.untagged" />
          </div>
        </n-gi>
      </n-grid>

      <n-space justify="end" :size="12" class="action-row">
        <n-checkbox v-model:checked="autoImportAfterTagging" :disabled="importing || tagging">
          补全标签后自动导入
        </n-checkbox>
        <n-button secondary :disabled="importing || tagging" @click="handleClear">
          {{ inputSource === 'file' ? '清空文件' : '清空输入' }}
        </n-button>
        <n-button type="primary" :loading="tagging" :disabled="importing" @click="handlePreviewAiTags">
          补全AI标签
        </n-button>
        <n-button :disabled="importing || tagging" :loading="importing" @click="handleImportClick">
          确认批量导入
        </n-button>
        <n-switch v-model:value="renderPreview" size="small">
          <template #checked>已开启渲染</template>
          <template #unchecked>关闭渲染</template>
        </n-switch>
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
              <n-tag
                v-if="showNoTagBadge(chunkStates[index])"
                type="warning"
                round
                size="small"
              >
                未命中标签
              </n-tag>
              <n-tag
                v-if="chunkStates[index]?.tagStatus === 'failed'"
                type="error"
                round
                size="small"
              >
                AI 标签失败
              </n-tag>
            </n-space>
          </div>

          <div class="preview-block">
            <div class="preview-title-row">
              <span class="preview-label">{{ mode === 'point' ? '正文' : '题目' }}</span>
              <div class="preview-inline-actions">
                <n-button text type="error" @click="handleRemoveChunk(index)">
                  删除这一块
                </n-button>
                <n-switch v-model:value="chunkStates[index]!.renderContent" size="small">
                  <template #checked>渲染</template>
                  <template #unchecked>原文</template>
                </n-switch>
              </div>
            </div>
            <div class="preview-body">
              <app-markdown-renderer
                v-if="shouldRenderContent(index)"
                :content="chunk.contentMd"
                empty-text="暂无内容。"
              />
              <pre v-else class="plain-preview">{{ chunk.contentMd || '暂无内容。' }}</pre>
            </div>
          </div>

          <div v-if="mode === 'mistake'" class="preview-block">
            <div class="preview-title-row">
              <span class="preview-label">答案</span>
              <n-switch v-model:value="chunkStates[index]!.renderAnswer" size="small">
                <template #checked>渲染</template>
                <template #unchecked>原文</template>
              </n-switch>
            </div>
            <div class="preview-body">
              <app-markdown-renderer
                v-if="shouldRenderAnswer(index)"
                :content="chunk.answerMd"
                empty-text="暂无答案。"
              />
              <pre v-else class="plain-preview">{{ chunk.answerMd || '暂无答案。' }}</pre>
            </div>
          </div>

          <div v-if="mode === 'mistake'" class="preview-block">
            <div class="preview-title-row">
              <span class="preview-label">易错</span>
            </div>
            <div class="preview-body">
              <app-markdown-renderer
                :content="chunk.pitfallMd"
                empty-text="当前块没有填写易错。"
              />
            </div>
          </div>

          <div class="preview-block">
            <div class="preview-title-row">
              <span class="preview-label">标签</span>
            </div>
            <div class="result-row">
              <span v-if="chunkStates[index]?.tagMessage" class="result-text">{{ chunkStates[index]?.tagMessage }}</span>
              <n-space :size="8" class="tag-list">
                <n-tag v-for="tag in chunkStates[index]?.resultTagNames ?? []" :key="tag" size="small" round>{{ tag }}</n-tag>
                <span v-if="(chunkStates[index]?.resultTagNames.length ?? 0) === 0 && !chunkStates[index]?.tagging" class="empty-tag-text">
                  还没有标签
                </span>
              </n-space>
            </div>
          </div>
        </article>
      </div>
    </section>

    <n-modal
      v-model:show="showGuideModal"
      preset="card"
      title="批量录入说明书"
      class="guide-modal"
      :bordered="false"
      style="max-width: 880px"
    >
      <n-tabs type="line" animated>
        <n-tab-pane name="point" tab="知识点导入">
          <p class="guide-text">每条知识点直接写正文内容，用单独一行的 `---` 分隔多条。</p>
          <pre class="guide-code"># 导数定义

函数在一点的导数表示瞬时变化率。
---
# 微分中值定理

若函数满足连续与可导条件，则存在某个 ξ ...</pre>
        </n-tab-pane>
        <n-tab-pane name="mistake" tab="错题导入">
          <p class="guide-text">每个 chunk 都必须包含 `题目：`、`答案：`，`易错：` 可留空。中英文冒号都支持。</p>
          <pre class="guide-code">题目：
设函数 f(x)=x^2e^{-x}，求其极值点。

答案：
先求导，再根据导数符号变化判断极值类型。

易错：
容易漏掉乘积求导后的整理。
---
题目：
...

答案：
...

易错：
...</pre>
        </n-tab-pane>
      </n-tabs>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { UploadFileInfo } from 'naive-ui'
import {
  NAlert,
  NButton,
  NCheckbox,
  NDatePicker,
  NGi,
  NGrid,
  NInput,
  NModal,
  NSpace,
  NStatistic,
  NSwitch,
  NTabPane,
  NTag,
  NTabs,
  NUpload,
  NUploadDragger,
  useDialog,
  useMessage,
} from 'naive-ui'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'
import {
  createMathMistake,
  createMathPoint,
  previewMathTagSuggestion,
  type MathItemRecord,
} from '../../app/api/math'
import { getErrorMessage } from '../../app/utils/error'
import { toIsoDateTime } from '../../app/utils/date'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'

type BatchMode = 'point' | 'mistake'
type InputSource = 'file' | 'text'
type ChunkStatus = 'pending' | 'success' | 'failed'
type TagStatus = 'idle' | 'ready' | 'failed'

type ParsedChunkContent = {
  id: string
  index: number
  rawText: string
  contentMd: string
  answerMd: string
  pitfallMd: string
  recordedAt: string
}

type ParsedChunkState = {
  canImport: boolean
  tagging: boolean
  status: ChunkStatus
  tagStatus: TagStatus
  tagMessage: string
  renderContent: boolean
  renderAnswer: boolean
  resultTagIds: string[]
  resultTagNames: string[]
}

type MathBatchRecordDraft = {
  mode: BatchMode
  inputSource: InputSource
  batchRecordedAt: number | null
  autoImportAfterTagging: boolean
  selectedFileName: string
  inputText: string
  parseErrorMessage: string
  chunkContents: ParsedChunkContent[]
  chunkStates: ParsedChunkState[]
}

const DRAFT_STORAGE_KEY = 'upan.math.batch-record.workspace-draft'

const message = useMessage()
const dialog = useDialog()
const mode = ref<BatchMode>('point')
const inputSource = ref<InputSource>('file')
const batchRecordedAt = ref<number | null>(Date.now())
const autoImportAfterTagging = ref(false)
const selectedFileName = ref('')
const inputText = ref('')
const showGuideModal = ref(false)
const parseErrorMessage = ref('')
const importing = ref(false)
const tagging = ref(false)
const renderPreview = ref(false)
const chunkContents = ref<ParsedChunkContent[]>([])
const chunkStates = ref<ParsedChunkState[]>([])
let restoringDraft = false

watch(mode, () => {
  if (restoringDraft) {
    return
  }

  handleClear()
})

watch(batchRecordedAt, () => {
  if (restoringDraft) {
    return
  }

  syncChunkRecordedAt()
})

watch(renderPreview, (value) => {
  if (restoringDraft) {
    return
  }

  setAllChunkRenderStates(value)
})

watch(
  [
    mode,
    inputSource,
    batchRecordedAt,
    autoImportAfterTagging,
    selectedFileName,
    inputText,
    parseErrorMessage,
    chunkContents,
    chunkStates,
  ],
  () => {
    if (restoringDraft) {
      return
    }

    persistDraft()
  },
  { deep: true },
)

const inputPlaceholder = computed(() => (
  mode.value === 'point'
    ? '每条知识点之间用 --- 分隔，例如：\n# 导数定义\n\n函数在一点的导数表示瞬时变化率。\n---\n# 微分中值定理\n\n若函数满足连续与可导条件，则存在某个 ξ ...'
    : '每道错题之间用 --- 分隔，例如：\n题目：\n设函数 f(x)=x^2e^{-x}，求其极值点。\n\n答案：\n先求导，再根据导数符号变化判断极值类型。\n\n易错：\n容易漏掉乘积求导后的整理。'
))

const summary = computed(() => ({
  pending: chunkStates.value.filter((item) => item.status === 'pending').length,
  tagged: chunkStates.value.filter((item) => hasChunkTags(item)).length,
  success: chunkStates.value.filter((item) => item.status === 'success').length,
  failed: chunkStates.value.filter((item) => item.status === 'failed').length,
  untagged: chunkStates.value.filter((item) => item.canImport && !hasChunkTags(item)).length,
}))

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
    const text = await file.text()
    parseText(text)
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
  renderPreview.value = false
  chunkContents.value = []
  chunkStates.value = []

  const parsed = mode.value === 'point'
    ? parsePointChunks(text)
    : parseMistakeChunks(text)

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
    pitfallMd: '',
    recordedAt: getBatchRecordedAtIso(),
  }))
}

function parseMistakeChunks(text: string) {
  const rawChunks = splitChunks(text)
  return rawChunks.map((rawText, index) => {
    try {
      const content = parseMistakeChunk(rawText)

      return createChunkRecord({
        index: index + 1,
        rawText,
        contentMd: content.contentMd,
        answerMd: content.answerMd,
        pitfallMd: content.pitfallMd,
        recordedAt: getBatchRecordedAtIso(),
      })
    } catch (error) {
      const invalidChunk = createChunkRecord({
        index: index + 1,
        rawText,
        contentMd: rawText,
        answerMd: '',
        pitfallMd: '',
        recordedAt: getBatchRecordedAtIso(),
      })

      invalidChunk.state.canImport = false
      invalidChunk.state.tagging = false
      invalidChunk.state.status = 'failed'
      invalidChunk.state.tagStatus = 'failed'
      invalidChunk.state.tagMessage = '当前块格式不正确，不能执行 AI 标签或导入。'
      invalidChunk.state.resultTagIds = []

      return invalidChunk
    }
  })
}

function splitChunks(text: string) {
  return text
    .split(/\r?\n\s*---\s*\r?\n/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseMistakeChunk(rawText: string) {
  const normalized = rawText.replace(/\r\n/g, '\n').trim()

  if (!startsWithLabel(normalized, '题目')) {
    throw new Error('错题格式不正确：每一块都必须以“题目：”开头。')
  }

  const answerMatch = normalized.match(/\n答案(?:解析)?[:：]/)

  if (!answerMatch?.index) {
    throw new Error('错题格式不正确：每一块都必须包含“答案：”。')
  }

  const pitfallMatch = normalized.match(/\n易错[:：]/)
  const questionPrefixLength = getLabelPrefixLength(normalized, '题目')
  const answerPrefixLength = answerMatch[0].length
  const answerStart = answerMatch.index + answerPrefixLength
  const answerEnd = pitfallMatch?.index ?? normalized.length
  const pitfallPrefixLength = pitfallMatch?.[0].length ?? 0
  const pitfallStart = pitfallMatch && typeof pitfallMatch.index === 'number'
    ? pitfallMatch.index + pitfallPrefixLength
    : normalized.length
  const contentMd = normalized.slice(questionPrefixLength, answerMatch.index).trim()
  const answerMd = normalized.slice(answerStart, answerEnd).trim()
  const pitfallMd = normalized.slice(pitfallStart).trim()

  if (!contentMd) {
    throw new Error('错题格式不正确：题目内容不能为空。')
  }

  if (!answerMd) {
    throw new Error('错题格式不正确：答案不能为空。')
  }

  return { contentMd, answerMd, pitfallMd }
}

function createChunkRecord(input: {
  index: number
  rawText: string
  contentMd: string
  answerMd: string
  pitfallMd: string
  recordedAt: string
}): { content: ParsedChunkContent; state: ParsedChunkState } {
  return {
    content: {
      id: `${Date.now()}-${input.index}-${Math.random().toString(16).slice(2, 8)}`,
      index: input.index,
      rawText: input.rawText,
      contentMd: input.contentMd,
      answerMd: input.answerMd,
      pitfallMd: input.pitfallMd,
      recordedAt: input.recordedAt,
    },
    state: {
      canImport: true,
      tagging: false,
      status: 'pending',
      tagStatus: 'idle',
      tagMessage: '',
      renderContent: false,
      renderAnswer: false,
      resultTagIds: [],
      resultTagNames: [],
    },
  }
}

async function handlePreviewAiTags() {
  if (chunkContents.value.length === 0) {
    message.warning(inputSource.value === 'file' ? '请先上传并解析文件。' : '请先解析输入内容。')
    return
  }

  tagging.value = true

  try {
    let handledCount = 0

    for (let index = 0; index < chunkContents.value.length; index += 1) {
      const state = chunkStates.value[index]

      if (!state?.canImport || !needsAiTags(state)) {
        continue
      }

      await previewSingleChunkTags(index)
      handledCount += 1
    }

    if (handledCount === 0) {
      message.info('当前没有需要补全 AI 标签的内容。')
      return
    }

    if (autoImportAfterTagging.value) {
      await handleImport({ autoTriggered: true })
      return
    }

    message.success('未打标签内容已处理完成。')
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

  if (!state.canImport) {
    return
  }

  updateChunkState(index, {
    tagging: true,
    tagMessage: 'AI 正在推荐标签...',
    tagStatus: 'idle',
    resultTagIds: [],
    resultTagNames: [],
  })

  try {
    const result = await previewMathTagSuggestion({
      type: mode.value,
      contentMd: chunk.contentMd,
      answerMd: chunk.answerMd,
    })

    updateChunkState(index, {
      tagging: false,
      resultTagIds: result.tagIds,
      resultTagNames: result.tagNames,
      tagStatus: result.usedFallback ? 'failed' : 'ready',
      tagMessage: result.usedFallback
        ? 'AI 标签生成失败。'
        : result.tagNames.length === 0
          ? '未命中标签，也许不合适。'
          : 'AI 标签已更新。',
    })
  } catch (error) {
    updateChunkState(index, {
      tagging: false,
      tagStatus: 'failed',
      resultTagIds: [],
      resultTagNames: [],
      tagMessage: getErrorMessage(error, 'AI 标签失败。'),
    })
  }
}

async function handleImportClick() {
  await handleImport()
}

async function handleImport(options: { autoTriggered?: boolean } = {}) {
  if (chunkContents.value.length === 0) {
    message.warning(inputSource.value === 'file' ? '请先上传并解析文件。' : '请先解析输入内容。')
    return
  }

  if (batchRecordedAt.value == null) {
    message.warning('请先选择记录时间。')
    return
  }

  if (options.autoTriggered && !canAutoImportAfterTagging()) {
    message.warning('当前仍有未打标签或 AI 标签失败的内容，已跳过自动导入。')
    return
  }

  const importWarning = buildImportWarning()
  if (importWarning && !(await confirmImportWarning(importWarning))) {
    return
  }

  importing.value = true

  try {
    let importedCount = 0
    let failedCount = 0
    let blockedCount = 0

    for (let index = 0; index < chunkContents.value.length; index += 1) {
      const state = chunkStates.value[index]

      if (!state?.canImport) {
        blockedCount += 1
        continue
      }

      if (state.status === 'success') {
        continue
      }

      const ok = await importSingleChunk(index)
      if (ok) {
        importedCount += 1
      } else {
        failedCount += 1
      }
    }

    if (failedCount === 0 && blockedCount === 0) {
      handleClear()
      clearDraft()
      message.success(`批量导入完成，共导入 ${importedCount} 条。`)
      return
    }

    const notes: string[] = []

    if (failedCount > 0) {
      notes.push(`${failedCount} 条导入失败`)
    }

    if (blockedCount > 0) {
      notes.push(`${blockedCount} 条格式有误未导入`)
    }

    message.error(`批量导入完成，但仍有 ${notes.join('，')}。`)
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

  updateChunkState(index, {
    status: 'pending',
  })

  try {
    const item = mode.value === 'point'
      ? await createMathPoint({
          contentMd: chunk.contentMd,
          recordedAt: chunk.recordedAt,
          tagIds: state.resultTagIds,
          useAiTags: false,
        })
      : await createMathMistake({
          contentMd: chunk.contentMd,
          answerMd: chunk.answerMd,
          pitfallMd: chunk.pitfallMd,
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

function applyImportResult(index: number, item: MathItemRecord) {
  const resultTagNames = item.tags.map((tag) => tag.name)

  updateChunkState(index, {
    status: 'success',
    resultTagIds: item.tags.map((tag) => tag.id),
    resultTagNames,
    tagStatus: 'ready',
    tagMessage: resultTagNames.length > 0 ? '已按当前标签导入。' : '已导入，当前无标签。',
  })
}

function needsAiTags(state: ParsedChunkState) {
  return !hasChunkTags(state) && (state.tagStatus === 'idle' || state.tagStatus === 'failed')
}

function hasChunkTags(state: ParsedChunkState) {
  return state.resultTagIds.length > 0
}

function showNoTagBadge(state: ParsedChunkState | undefined) {
  return Boolean(state && state.tagStatus === 'ready' && !hasChunkTags(state))
}

function buildImportWarning() {
  const failedTagCount = chunkStates.value.filter((item) => item.canImport && item.tagStatus === 'failed').length
  const untaggedCount = chunkStates.value.filter((item) => item.canImport && item.tagStatus !== 'failed' && !hasChunkTags(item)).length
  const notes: string[] = []

  if (failedTagCount > 0) {
    notes.push(`${failedTagCount} 条 AI 标签失败`)
  }

  if (untaggedCount > 0) {
    notes.push(`${untaggedCount} 条将以无标签方式导入`)
  }

  return notes.length > 0 ? notes.join('，') : ''
}

function canAutoImportAfterTagging() {
  return chunkStates.value.every((item) => !item.canImport || (item.tagStatus !== 'failed' && hasChunkTags(item)))
}

function confirmImportWarning(content: string) {
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (value: boolean) => {
      if (settled) {
        return
      }

      settled = true
      resolve(value)
    }

    dialog.warning({
      title: '确认继续导入',
      content: `${content}。确认后仍会继续导入。`,
      positiveText: '继续导入',
      negativeText: '取消',
      onPositiveClick: () => {
        finish(true)
      },
      onNegativeClick: () => {
        finish(false)
      },
      onClose: () => {
        finish(false)
      },
    })
  })
}

function updateChunkState(index: number, patch: Partial<ParsedChunkState>) {
  const target = chunkStates.value[index]

  if (!target) {
    return
  }

  Object.assign(target, patch)
}

function handleClear() {
  batchRecordedAt.value = null
  selectedFileName.value = ''
  inputText.value = ''
  parseErrorMessage.value = ''
  renderPreview.value = false
  chunkContents.value = []
  chunkStates.value = []
}

function handleRemoveChunk(index: number) {
  chunkContents.value.splice(index, 1)
  chunkStates.value.splice(index, 1)
}

function shouldRenderContent(index: number) {
  return Boolean(chunkStates.value[index]?.renderContent)
}

function shouldRenderAnswer(index: number) {
  return Boolean(chunkStates.value[index]?.renderAnswer)
}

function setAllChunkRenderStates(enabled: boolean) {
  chunkStates.value.forEach((item) => {
    item.renderContent = enabled
    item.renderAnswer = enabled
  })
}

function startsWithLabel(text: string, label: string) {
  return text.startsWith(`${label}：`) || text.startsWith(`${label}:`)
}

function getLabelPrefixLength(text: string, label: string) {
  if (text.startsWith(`${label}：`)) {
    return `${label}：`.length
  }

  return `${label}:`.length
}

function getStatusLabel(status: ChunkStatus) {
  if (status === 'success') {
    return '导入成功'
  }

  if (status === 'failed') {
    return '导入失败'
  }

  return '待导入'
}

function getStatusType(status: ChunkStatus) {
  if (status === 'success') {
    return 'success' as const
  }

  if (status === 'failed') {
    return 'error' as const
  }

  return 'default' as const
}

function getBatchRecordedAtIso() {
  return toIsoDateTime(batchRecordedAt.value)
}

function syncChunkRecordedAt() {
  const recordedAt = getBatchRecordedAtIso()
  chunkContents.value = chunkContents.value.map((item) => ({
    ...item,
    recordedAt,
  }))
}

function persistDraft() {
  if (typeof window === 'undefined') {
    return
  }

  const draft: MathBatchRecordDraft = {
    mode: mode.value,
    inputSource: inputSource.value,
    batchRecordedAt: batchRecordedAt.value,
    autoImportAfterTagging: autoImportAfterTagging.value,
    selectedFileName: selectedFileName.value,
    inputText: inputText.value,
    parseErrorMessage: parseErrorMessage.value,
    chunkContents: chunkContents.value.map((item) => ({ ...item })),
    chunkStates: chunkStates.value.map((item) => ({
      ...item,
      resultTagIds: [...item.resultTagIds],
      resultTagNames: [...item.resultTagNames],
      tagging: false,
    })),
  }

  writeStorageValue(DRAFT_STORAGE_KEY, JSON.stringify(draft))
}

function restoreDraft() {
  if (typeof window === 'undefined') {
    return
  }

  const rawValue = readStorageValue(DRAFT_STORAGE_KEY)

  if (!rawValue) {
    return
  }

  try {
    const draft = JSON.parse(rawValue) as unknown

    if (!isValidDraft(draft)) {
      clearDraft()
      return
    }

    restoringDraft = true
    mode.value = draft.mode
    inputSource.value = draft.inputSource
    batchRecordedAt.value = draft.batchRecordedAt
    autoImportAfterTagging.value = draft.autoImportAfterTagging
    selectedFileName.value = draft.selectedFileName
    inputText.value = draft.inputText
    parseErrorMessage.value = draft.parseErrorMessage
    renderPreview.value = false
    chunkContents.value = draft.chunkContents.map((item) => ({ ...item }))
    chunkStates.value = draft.chunkStates.map((item) => ({
      ...item,
      resultTagIds: [...item.resultTagIds],
      resultTagNames: [...item.resultTagNames],
      tagging: false,
    }))
  } catch {
    clearDraft()
  } finally {
    restoringDraft = false
  }
}

function clearDraft() {
  if (typeof window === 'undefined') {
    return
  }

  removeStorageValue(DRAFT_STORAGE_KEY)
}

function isValidDraft(value: unknown): value is MathBatchRecordDraft {
  if (!value || typeof value !== 'object') {
    return false
  }

  const draft = value as Partial<MathBatchRecordDraft>

  return (
    isBatchMode(draft.mode) &&
    isInputSource(draft.inputSource) &&
    (typeof draft.batchRecordedAt === 'number' || draft.batchRecordedAt === null) &&
    typeof draft.autoImportAfterTagging === 'boolean' &&
    typeof draft.selectedFileName === 'string' &&
    typeof draft.inputText === 'string' &&
    typeof draft.parseErrorMessage === 'string' &&
    Array.isArray(draft.chunkContents) &&
    draft.chunkContents.every((item) => isParsedChunkContent(item)) &&
    Array.isArray(draft.chunkStates) &&
    draft.chunkStates.every((item) => isParsedChunkState(item)) &&
    draft.chunkContents.length === draft.chunkStates.length
  )
}

function isBatchMode(value: unknown): value is BatchMode {
  return value === 'point' || value === 'mistake'
}

function isInputSource(value: unknown): value is InputSource {
  return value === 'file' || value === 'text'
}

function isChunkStatus(value: unknown): value is ChunkStatus {
  return value === 'pending' || value === 'success' || value === 'failed'
}

function isTagStatus(value: unknown): value is TagStatus {
  return value === 'idle' || value === 'ready' || value === 'failed'
}

function isParsedChunkContent(value: unknown): value is ParsedChunkContent {
  if (!value || typeof value !== 'object') {
    return false
  }

  const item = value as Partial<ParsedChunkContent>

  return (
    typeof item.id === 'string' &&
    typeof item.index === 'number' &&
    typeof item.rawText === 'string' &&
    typeof item.contentMd === 'string' &&
    typeof item.answerMd === 'string' &&
    typeof item.pitfallMd === 'string' &&
    typeof item.recordedAt === 'string'
  )
}

function isParsedChunkState(value: unknown): value is ParsedChunkState {
  if (!value || typeof value !== 'object') {
    return false
  }

  const item = value as Partial<ParsedChunkState>

  return (
    typeof item.canImport === 'boolean' &&
    typeof item.tagging === 'boolean' &&
    isChunkStatus(item.status) &&
    isTagStatus(item.tagStatus) &&
    typeof item.tagMessage === 'string' &&
    typeof item.renderContent === 'boolean' &&
    typeof item.renderAnswer === 'boolean' &&
    Array.isArray(item.resultTagIds) &&
    item.resultTagIds.every((tagId) => typeof tagId === 'string') &&
    Array.isArray(item.resultTagNames) &&
    item.resultTagNames.every((tagName) => typeof tagName === 'string')
  )
}

restoreDraft()

</script>

<style scoped>
.math-batch-page {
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

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.source-panel,
.preview-panel {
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

.recorded-at-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.recorded-at-picker {
  width: 100%;
}

.mode-strip {
  display: flex;
  align-items: center;
}

.source-toggle {
  flex-wrap: wrap;
}

.upload-dragger-content {
  padding: 36px 12px;
  text-align: center;
}

.input-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.input-hint {
  margin: 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.upload-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.upload-description,
.upload-file-name {
  margin: 12px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.guide-text {
  margin: 0 0 14px;
  color: var(--upan-muted-text);
  line-height: 1.7;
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

.summary-grid :deep(.n-statistic) {
  --n-label-font-size: 12px;
  --n-value-font-size: 18px;
}

.summary-card {
  padding: 14px 16px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-surface-bg);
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

.chunk-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.chunk-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.chunk-subtitle {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--upan-soft-text);
}

.status-group {
  justify-content: flex-end;
}

.preview-block {
  margin-top: 16px;
  padding-top: 16px;
}

.preview-block + .preview-block {
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.preview-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.preview-inline-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.preview-label {
  display: inline-block;
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.preview-body,
.result-row {
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--upan-divider) 78%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-panel-bg) 84%, var(--upan-page-bg));
}

.result-text {
  display: block;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.plain-preview {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.7;
  color: var(--upan-strong-text);
}

.tag-list {
  margin-top: 10px;
}

.empty-tag-text {
  color: var(--upan-soft-text);
  line-height: 1.7;
}

@media (max-width: 960px) {
  .panel {
    padding: 20px;
  }

  .chunk-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .action-row {
    justify-content: flex-start;
    flex-wrap: wrap;
  }

  .status-group {
    justify-content: flex-start;
  }
}
</style>
