<!-- 这个文件用于按消息 part 类型渲染 AI 对话内容，并统一处理文本、思考、工具与附件展示。 -->
<template>
  <div v-if="message.role === 'assistant'" class="assistant-body">
    <template v-if="message.parts.length > 0">
      <div v-if="shouldShowIntermediateToggle" class="assistant-intermediate">
        <button
          type="button"
          class="assistant-intermediate-toggle"
          :aria-expanded="isIntermediateExpanded"
          @click="isIntermediateExpanded = !isIntermediateExpanded"
        >
          {{ isIntermediateExpanded ? '收起上 ' : '上 ' }}{{ intermediateVisiblePartCount }} 条消息
        </button>
      </div>

      <template v-for="item in visibleAssistantPartItems" :key="`${message.id}-part-${item.index}`">
        <div v-if="item.part.type === 'step-start'" class="assistant-step-start" />

        <AiReasoningPart
          v-else-if="item.part.type === 'reasoning' && shouldRenderReasoningPart(item.part)"
          :content="item.part.text"
          :part-state="item.part.state"
          :streaming="streaming"
          :storage-key="`upan.ai.reasoning.${chatId}.${message.id}.${item.index}`"
        />

        <div v-else-if="item.part.type === 'text' && shouldRenderTextPart(item.part, item.index)" class="assistant-text-block">
          <AiTextPart
            :content="item.part.text"
            :streaming="shouldStreamTextPart(item.index)"
            :empty-text="assistantEmptyText"
          />
        </div>

        <div v-else-if="isSubagentToolPart(item.part)" class="assistant-subagent-block">
          <template v-if="isSubagentBatchToolPart(item.part)">
            <div
              v-for="subagent in getSubagentBatchPanelItems(item.part, item.index)"
              :key="subagent.key"
              class="assistant-subagent-item"
            >
              <button
                type="button"
                class="assistant-subagent-toggle"
                :class="{ 'assistant-subagent-toggle-active': shouldHighlightToolPart(item.index) }"
                :aria-expanded="isSubagentExpanded(subagent.key)"
                @click="toggleSubagentPanel(subagent.key)"
              >
                <span class="assistant-subagent-title">{{ subagent.title }}</span>
                <span class="assistant-subagent-meta">{{ subagent.meta }}</span>
              </button>

              <div
                v-if="isSubagentExpanded(subagent.key)"
                :ref="(element) => setSubagentPanelRef(subagent.key, element)"
                class="assistant-subagent-panel"
              >
                <p class="assistant-subagent-content">{{ subagent.content }}</p>
              </div>
            </div>
          </template>

          <button
            v-else
            type="button"
            class="assistant-subagent-toggle"
            :class="{ 'assistant-subagent-toggle-active': shouldHighlightToolPart(item.index) }"
            :aria-expanded="isSubagentExpanded(String(item.index))"
            @click="toggleSubagentPanel(String(item.index))"
          >
            <span class="assistant-subagent-title">{{ getSubagentTitle(item.part) }}</span>
            <span class="assistant-subagent-meta">{{ getSubagentMeta(item.part) }}</span>
          </button>

          <div
            v-if="isSubagentExpanded(String(item.index))"
            :ref="(element) => setSubagentPanelRef(String(item.index), element)"
            class="assistant-subagent-panel"
          >
            <p class="assistant-subagent-content">{{ getSubagentContent(item.part) }}</p>
          </div>
        </div>

        <div v-else-if="isRenderableToolPart(item.part)" class="assistant-tool-block">
          <p class="assistant-tool-text" :class="{ 'assistant-tool-text-active': shouldHighlightToolPart(item.index) }">
            {{ getToolPartSummary(item.part) }}
          </p>
        </div>
      </template>

      <AiReasoningPart
        v-if="shouldShowAssistantThinkingPlaceholder"
        content=""
        :streaming="true"
      />
    </template>

    <AiReasoningPart
      v-else-if="streaming"
      content=""
      :streaming="true"
    />

    <AiTextPart
      v-else
      content=""
      :empty-text="assistantEmptyText"
    />
  </div>

  <div v-else class="user-body">
    <div v-if="userText" class="user-text-wrap">
      <p
        ref="userTextRef"
        class="user-text"
        :class="{ 'user-text-collapsed': shouldClampUserText && !isUserTextExpanded }"
      >
        {{ userText }}
      </p>

      <n-button
        v-if="shouldClampUserText"
        text
        size="small"
        class="user-text-toggle"
        @click="isUserTextExpanded = !isUserTextExpanded"
      >
        {{ isUserTextExpanded ? '收起' : '展开' }}
      </n-button>
    </div>

    <div v-if="userImages.length > 0" class="user-image-list">
      <img
        v-for="image in userImages"
        :key="`${message.id}-${image.url}`"
        :src="image.url"
        :alt="image.filename || '用户上传图片'"
        class="user-image"
      >
    </div>

    <div v-if="userFiles.length > 0" class="user-file-list">
      <div
        v-for="file in userFiles"
        :key="`${message.id}-${file.url}`"
        class="user-file-card"
      >
        <strong class="user-file-name">{{ file.filename || '附件' }}</strong>
        <span class="user-file-type">{{ file.mediaType }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FileUIPart, UIMessage } from 'ai'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type ComponentPublicInstance } from 'vue'
import { NButton } from 'naive-ui'

import AiReasoningPart from './AiReasoningPart.vue'
import AiTextPart from './AiTextPart.vue'
import { readToolStatusSummary } from './tool-display'

type AssistantPartItem = {
  part: UIMessage['parts'][number]
  index: number
}

const props = withDefaults(defineProps<{
  chatId: string
  message: UIMessage
  streaming?: boolean
  assistantEmptyText?: string
  toolDisplayNames?: Record<string, string>
  autoCollapseIntermediateParts?: boolean
  isPresentationPart?: (part: UIMessage['parts'][number]) => boolean
}>(), {
  streaming: false,
  assistantEmptyText: '正在组织回答~',
  toolDisplayNames: () => ({}),
  autoCollapseIntermediateParts: false,
})

const userText = computed(() =>
  props.message.parts
    .filter((part): part is Extract<UIMessage['parts'][number], { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join('\n'),
)
const userTextRef = ref<HTMLElement | null>(null)
const isUserTextExpanded = ref(false)
const shouldClampUserText = ref(false)
const isIntermediateExpanded = ref(false)
const expandedSubagentPartKeys = ref(new Set<string>())
const subagentPanelRefs = new Map<string, HTMLElement>()
let resizeObserver: ResizeObserver | null = null

const userImages = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && part.mediaType.startsWith('image/')),
)

const userFiles = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && !part.mediaType.startsWith('image/')),
)

const assistantPartItems = computed<AssistantPartItem[]>(() =>
  props.message.parts
    .map((part, index) => ({ part, index }))
    .filter(({ part }) => !props.isPresentationPart?.(part)),
)

// 卡片由结果区渲染，卡片前后的文字都属于正文。
const hasPresentation = computed(() => assistantPartItems.value.length !== props.message.parts.length)

function isIntermediateItem({ part, index }: AssistantPartItem) {
  if (hasPresentation.value) return part.type !== 'text'
  return index < finalTextPartIndex.value
}

const finalTextPartIndex = computed(() => {
  for (let index = props.message.parts.length - 1; index >= 0; index -= 1) {
    const part = props.message.parts[index]

    if (part?.type === 'text' && part.text.trim()) {
      return index
    }
  }

  return -1
})

const shouldCollapseIntermediateParts = computed(() =>
  props.autoCollapseIntermediateParts
  && props.message.role === 'assistant'
  && !props.streaming
  && (hasPresentation.value || finalTextPartIndex.value > 0)
  && intermediateVisiblePartCount.value > 0,
)

const visibleAssistantPartItems = computed(() => {
  if (!shouldCollapseIntermediateParts.value || isIntermediateExpanded.value) {
    return assistantPartItems.value
  }

  return assistantPartItems.value.filter((item) => !isIntermediateItem(item))
})

const intermediateVisiblePartCount = computed(() =>
  assistantPartItems.value
    .filter((item) => isIntermediateItem(item) && isVisibleIntermediatePart(item.part))
    .length,
)

const shouldShowIntermediateToggle = computed(() =>
  shouldCollapseIntermediateParts.value && (hasPresentation.value || intermediateVisiblePartCount.value > 1),
)
const hasVisibleAssistantContent = computed(() =>
  visibleAssistantPartItems.value.some((item) => shouldRenderAssistantPartItem(item)),
)
const shouldShowAssistantThinkingPlaceholder = computed(() =>
  props.streaming && !hasPresentation.value && !hasVisibleAssistantContent.value,
)

function isRenderableToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
}

function isSubagentToolPart(part: UIMessage['parts'][number]) {
  const toolName = readToolPartName(part)

  return toolName === 'subagent_tool' || toolName === 'subagent_batch_tool'
}

function isSubagentBatchToolPart(part: UIMessage['parts'][number]) {
  return readToolPartName(part) === 'subagent_batch_tool'
}

function isVisibleIntermediatePart(part: UIMessage['parts'][number]) {
  if (part.type === 'text') {
    return Boolean(part.text.trim())
  }

  if (part.type === 'reasoning') {
    return Boolean(part.text.trim())
  }

  return isRenderableToolPart(part)
}

function shouldRenderAssistantPartItem(item: AssistantPartItem) {
  if (item.part.type === 'text') {
    return shouldRenderTextPart(item.part, item.index)
  }

  if (item.part.type === 'reasoning') {
    return shouldRenderReasoningPart(item.part)
  }

  return isRenderableToolPart(item.part)
}

function shouldRenderReasoningPart(part: Extract<UIMessage['parts'][number], { type: 'reasoning' }>) {
  return Boolean(part.text.trim()) || (props.streaming && part.state !== 'done')
}

function shouldRenderTextPart(part: Extract<UIMessage['parts'][number], { type: 'text' }>, index: number) {
  return Boolean(part.text.trim()) || shouldStreamTextPart(index)
}

function getToolPartSummary(part: UIMessage['parts'][number]) {
  if (!isRenderableToolPart(part)) {
    return ''
  }

  const state = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const toolName = readToolPartName(part)

  return readToolStatusSummary({
    toolName,
    state,
    displayNames: props.toolDisplayNames,
  })
}

function readToolPartName(part: UIMessage['parts'][number]) {
  if (!isRenderableToolPart(part)) {
    return ''
  }

  return part.type === 'dynamic-tool'
    ? ('toolName' in part && typeof part.toolName === 'string' ? part.toolName : '')
    : part.type.slice('tool-'.length)
}

function getSubagentTitle(part: UIMessage['parts'][number]) {
  if (readToolPartName(part) === 'subagent_batch_tool') {
    return 'subAgent'
  }

  const input = readRecord('input' in part ? part.input : undefined)
  const output = readRecord('output' in part ? part.output : undefined)
  const role = readString(output.role) || readString(input.role) || 'research'

  return `subAgent · ${role}`
}

function getSubagentMeta(part: UIMessage['parts'][number]) {
  const state = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const output = readRecord('output' in part ? part.output : undefined)

  const stepCount = typeof output.stepCount === 'number' && output.stepCount > 0 ? ` · ${output.stepCount} 步` : ''
  const nestedPartCount = readNestedSubagentPartCount(output.message)
  const progressCount = nestedPartCount > 0 ? ` · ${nestedPartCount} 条` : ''

  if (state === 'output-error' || output.ok === false) {
    return `失败${stepCount}${progressCount}`
  }

  if (state === 'output-available') {
    if ('preliminary' in part && part.preliminary === true) {
      return `执行中${stepCount}${progressCount}`
    }

    return `完成${stepCount}${progressCount}`
  }

  return `执行中${stepCount}${progressCount}`
}

function getSubagentContent(part: UIMessage['parts'][number]) {
  if (readToolPartName(part) === 'subagent_batch_tool') {
    return 'subAgent 已提交，等待执行记录同步。'
  }

  const input = readRecord('input' in part ? part.input : undefined)
  const output = readRecord('output' in part ? part.output : undefined)
  const lines = [
    readString(input.task) ? `任务：${readString(input.task)}` : '',
    readString(output.summary) ? `结果：${readString(output.summary)}` : '',
    readString(output.errorMessage) ? `错误：${readString(output.errorMessage)}` : '',
    ...readNestedSubagentMessageLines(output.message),
    Array.isArray(output.toolNames) && output.toolNames.length > 0 ? `工具：${output.toolNames.join('、')}` : '',
    ...readSubagentToolCallLines(output.toolCalls),
    output.stoppedByStepLimit === true ? '提示：已达到子 Agent 步数上限。' : '',
  ].filter(Boolean)

  return lines.join('\n') || 'subAgent 已启动，等待进度更新。'
}

function getSubagentBatchPanelItems(part: UIMessage['parts'][number], partIndex: number) {
  const input = readRecord('input' in part ? part.input : undefined)
  const output = readRecord('output' in part ? part.output : undefined)
  const inputTasks = readSubagentBatchInputTasks(input.tasks)
  const outputResults = Array.isArray(output.results) ? output.results : []
  const itemCount = Math.max(inputTasks.length, outputResults.length, 1)
  const parentState = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const parentPreliminary = 'preliminary' in part && part.preliminary === true

  return Array.from({ length: itemCount }, (_, index) => {
    const inputTask = inputTasks[index] ?? {}
    const outputRecord = readRecord(outputResults[index])
    const record = {
      ...inputTask,
      ...outputRecord,
    }

    return {
      key: `${partIndex}:${index}`,
      title: getSubagentRecordTitle(record, index),
      meta: getSubagentRecordMeta(record, parentState, parentPreliminary, outputResults.length > index),
      content: getSubagentRecordContent(record, outputResults.length > index),
    }
  })
}

function readSubagentBatchInputTasks(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.map((item) => readRecord(item))
}

function getSubagentRecordTitle(record: Record<string, unknown>, index: number) {
  const role = readString(record.role) || 'research'

  return `subAgent ${index + 1} · ${role}`
}

function getSubagentRecordMeta(
  record: Record<string, unknown>,
  parentState: string,
  parentPreliminary: boolean,
  hasOutputRecord: boolean,
) {
  const stepCount = typeof record.stepCount === 'number' && record.stepCount > 0 ? ` · ${record.stepCount} 步` : ''
  const nestedPartCount = readNestedSubagentPartCount(record.message)
  const progressCount = nestedPartCount > 0 ? ` · ${nestedPartCount} 条` : ''

  if (!hasOutputRecord) {
    if (parentState === 'output-available' && !parentPreliminary) {
      return '记录同步中'
    }

    if (parentState === 'input-streaming' || parentState === 'input-available') {
      return '等待启动'
    }

    return '执行中'
  }

  if (record.limitExceeded === true) {
    return `超限${stepCount}${progressCount}`
  }

  if (record.finishedAt) {
    return `${record.ok === false ? '失败' : '完成'}${stepCount}${progressCount}`
  }

  if (record.finishReason === 'queued') {
    return '排队'
  }

  return `执行中${stepCount}${progressCount}`
}

function getSubagentRecordContent(record: Record<string, unknown>, hasOutputRecord: boolean) {
  const lines = [
    readString(record.task) ? `任务：${readString(record.task)}` : '',
    readString(record.summary) ? `结果：${readString(record.summary)}` : '',
    readString(record.errorMessage) ? `错误：${readString(record.errorMessage)}` : '',
    ...readNestedSubagentMessageLines(record.message),
    Array.isArray(record.toolNames) && record.toolNames.length > 0 ? `工具：${record.toolNames.join('、')}` : '',
    ...readSubagentToolCallLines(record.toolCalls),
    record.stoppedByStepLimit === true ? '提示：已达到子 Agent 步数上限。' : '',
  ].filter(Boolean)

  if (lines.length > 0) {
    return lines.join('\n')
  }

  return hasOutputRecord ? 'subAgent 已启动，等待进度更新。' : 'subAgent 已提交，等待执行记录同步。'
}

function readNestedSubagentPartCount(value: unknown) {
  const message = readNestedSubagentMessage(value)

  return message ? message.parts.filter((part) => isVisibleIntermediatePart(part)).length : 0
}

function readNestedSubagentMessageLines(value: unknown) {
  const message = readNestedSubagentMessage(value)

  if (!message) {
    return []
  }

  const lines = message.parts.flatMap((part, index) => {
    if (part.type === 'text') {
      const text = part.text.trim()
      return text ? [`内部消息 ${index + 1}：${text}`] : []
    }

    if (part.type === 'reasoning') {
      const text = part.text.trim()
      return text ? [`内部思考 ${index + 1}：${text}`] : []
    }

    if (isRenderableToolPart(part)) {
      return [`内部工具 ${index + 1}：${getNestedToolPartSummary(part)}`]
    }

    return []
  })

  return lines.length > 0 ? ['内部进度：', ...lines] : []
}

function readNestedSubagentMessage(value: unknown): UIMessage | null {
  const record = readRecord(value)

  if (typeof record.id !== 'string' || typeof record.role !== 'string' || !Array.isArray(record.parts)) {
    return null
  }

  return {
    id: record.id,
    role: record.role as UIMessage['role'],
    parts: record.parts as UIMessage['parts'],
  }
}

function getNestedToolPartSummary(part: UIMessage['parts'][number]) {
  const state = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const toolName = readToolPartName(part)
  const output = readRecord('output' in part ? part.output : undefined)
  const errorText = readString('errorText' in part ? part.errorText : undefined)
  const outputPreview = Object.keys(output).length > 0 ? `；结果 ${truncateText(JSON.stringify(output), 220)}` : ''
  const errorPreview = errorText ? `；错误 ${errorText}` : ''

  return `${readToolStatusSummary({
    toolName,
    state,
    displayNames: props.toolDisplayNames,
  })}${errorPreview}${outputPreview}`
}

function readSubagentToolCallLines(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    return []
  }

  return [
    '工具调用：',
    ...value.flatMap((item, index) => {
      const record = readRecord(item)
      const name = readString(record.name)

      if (!name) {
        return []
      }

      const status = record.status === 'failed' ? '失败' : '完成'
      const inputPreview = readString(record.inputPreview)
      const outputPreview = readString(record.outputPreview)
      const errorMessage = readString(record.errorMessage)
      const details = [
        inputPreview ? `入参 ${inputPreview}` : '',
        errorMessage ? `错误 ${errorMessage}` : '',
        outputPreview && !errorMessage ? `结果 ${outputPreview}` : '',
      ].filter(Boolean).join('；')

      return `${index + 1}. ${name}：${status}${details ? `；${details}` : ''}`
    }),
  ]
}

function isSubagentExpanded(key: string) {
  return expandedSubagentPartKeys.value.has(key)
}

function toggleSubagentPanel(key: string) {
  const next = new Set(expandedSubagentPartKeys.value)

  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }

  expandedSubagentPartKeys.value = next

  if (next.has(key)) {
    void scrollSubagentPanelToBottom(key)
  }
}

function setSubagentPanelRef(key: string, element: Element | ComponentPublicInstance | null) {
  if (element instanceof HTMLElement) {
    subagentPanelRefs.set(key, element)
    return
  }

  subagentPanelRefs.delete(key)
}

function readRecord(value: unknown) {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}

function readString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value
}

function shouldStreamTextPart(index: number) {
  if (!props.streaming) {
    return false
  }

  const lastActiveIndex = findLastActivePartIndex()

  return lastActiveIndex === index && props.message.parts[index]?.type === 'text'
}

function shouldHighlightToolPart(index: number) {
  if (!props.streaming || !isRenderableToolPart(props.message.parts[index]!)) {
    return false
  }

  return findLastActivePartIndex() === index
}

function findLastActivePartIndex() {
  for (let index = props.message.parts.length - 1; index >= 0; index -= 1) {
    const part = props.message.parts[index]

    if (!part) {
      continue
    }

    if (part.type === 'text' && part.text.trim()) {
      return index
    }

    if (part.type === 'reasoning' && part.text.trim()) {
      return index
    }

    if (isRenderableToolPart(part)) {
      return index
    }
  }

  return -1
}

function updateUserTextClampState() {
  const element = userTextRef.value

  if (!element) {
    shouldClampUserText.value = false
    isUserTextExpanded.value = false
    return
  }

  const computedStyle = window.getComputedStyle(element)
  const lineHeight = Number.parseFloat(computedStyle.lineHeight)

  if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
    shouldClampUserText.value = false
    return
  }

  const maxCollapsedHeight = lineHeight * 3 + 1
  const isOverflowing = element.scrollHeight > maxCollapsedHeight

  shouldClampUserText.value = isOverflowing

  if (!isOverflowing) {
    isUserTextExpanded.value = false
  }
}

async function syncUserTextClampState() {
  await nextTick()
  updateUserTextClampState()
}

onMounted(() => {
  void syncUserTextClampState()

  if (typeof ResizeObserver === 'undefined') {
    return
  }

  resizeObserver = new ResizeObserver(() => {
    updateUserTextClampState()
  })

  if (userTextRef.value) {
    resizeObserver.observe(userTextRef.value)
  }
})

watch(userText, () => {
  isUserTextExpanded.value = false

  if (resizeObserver && userTextRef.value) {
    resizeObserver.disconnect()
  }

  void syncUserTextClampState().then(() => {
    if (resizeObserver && userTextRef.value) {
      resizeObserver.observe(userTextRef.value)
    }
  })
})

watch(
  () => `${props.message.id}:${props.streaming}:${props.message.parts.length}:${finalTextPartIndex.value}`,
  () => {
    isIntermediateExpanded.value = false
    expandedSubagentPartKeys.value = new Set()
  },
)

watch(
  () => subagentContentSignature(),
  () => {
    if (!props.streaming) {
      return
    }

    for (const key of expandedSubagentPartKeys.value) {
      void scrollSubagentPanelToBottom(key)
    }
  },
)

function subagentContentSignature() {
  return props.message.parts
    .map((part, index) => {
      if (!isSubagentToolPart(part)) {
        return ''
      }

      const output = readRecord('output' in part ? part.output : undefined)
      return `${index}:${readString(output.summary)}:${readString(output.errorMessage)}:${JSON.stringify(output.message ?? null)}:${JSON.stringify(output.toolCalls ?? null)}:${JSON.stringify(output.results ?? null)}`
    })
    .join('|')
}

async function scrollSubagentPanelToBottom(key: string) {
  await nextTick()
  const panel = subagentPanelRefs.get(key)

  if (panel) {
    panel.scrollTop = panel.scrollHeight
  }
}

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
})
</script>

<style scoped>
.assistant-body {
  color: inherit;
}

.assistant-text-block + .assistant-text-block {
  margin-top: 12px;
}

.assistant-intermediate {
  padding: 2px 0 10px;
}

.assistant-intermediate-toggle {
  display: inline-flex;
  align-items: center;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--upan-ai-tool-border);
  border-radius: 999px;
  background: var(--upan-ai-tool-bg);
  color: var(--upan-ai-tool-text);
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
}

.assistant-intermediate-toggle:hover {
  color: var(--upan-ai-tool-text-active);
  border-color: var(--upan-ai-tool-border-active);
  background: var(--upan-ai-tool-bg-active);
}

.assistant-step-start {
  display: none;
}

.assistant-tool-block {
  padding: 8px 0;
}

.assistant-tool-text {
  display: inline-flex;
  align-items: center;
  margin: 0;
  padding: 4px 10px;
  border: 1px solid var(--upan-ai-tool-border);
  border-radius: 999px;
  background: var(--upan-ai-tool-bg);
  font-size: 13px;
  line-height: 1.5;
  color: var(--upan-ai-tool-text);
  letter-spacing: 0.01em;
}

.assistant-tool-text-active {
  color: var(--upan-ai-tool-text-active);
  border-color: var(--upan-ai-tool-border-active);
  background: var(--upan-ai-tool-bg-active);
}

.assistant-subagent-block {
  padding: 8px 0;
}

.assistant-subagent-item + .assistant-subagent-item {
  margin-top: 8px;
}

.assistant-subagent-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid var(--upan-ai-tool-border);
  border-radius: 8px;
  background: var(--upan-ai-tool-bg);
  color: var(--upan-ai-tool-text);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
}

.assistant-subagent-toggle:hover,
.assistant-subagent-toggle-active {
  color: var(--upan-ai-tool-text-active);
  border-color: var(--upan-ai-tool-border-active);
  background: var(--upan-ai-tool-bg-active);
}

.assistant-subagent-title,
.assistant-subagent-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-subagent-meta {
  color: inherit;
  opacity: 0.72;
}

.assistant-subagent-panel {
  max-height: calc(1.6em * 4 + 10px);
  max-width: min(100%, 680px);
  margin-top: 6px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 8px 10px;
  border: 1px solid var(--upan-ai-tool-border);
  border-radius: 8px;
  background: color-mix(in srgb, var(--upan-ai-tool-bg) 82%, var(--n-body-color));
}

.assistant-subagent-content {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.6;
  font-size: 13px;
  color: var(--upan-ai-tool-text);
}

.user-text-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.user-text {
  margin: 0;
  color: inherit;
  line-height: 1.8;
  white-space: pre-wrap;
}

.user-text-collapsed {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.user-text-toggle {
  margin-top: 6px;
  padding: 0;
  color: inherit;
  opacity: 0.76;
}

.user-image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.user-file-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}

.user-file-card {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 120px;
  max-width: 220px;
  padding: 10px 12px;
  border: 1px solid var(--upan-user-bubble-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-user-bubble-bg) 92%, var(--n-body-color));
}

.user-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--upan-user-bubble-text);
}

.user-file-type {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--upan-user-bubble-role);
}

.user-image {
  width: 140px;
  height: 140px;
  border-radius: 18px;
  object-fit: cover;
  border: 1px solid var(--upan-user-bubble-border);
  background: color-mix(in srgb, var(--upan-user-bubble-bg) 92%, var(--n-body-color));
}
</style>
