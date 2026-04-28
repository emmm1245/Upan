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
          v-else-if="item.part.type === 'reasoning' && item.part.text.trim()"
          :content="item.part.text"
          :part-state="item.part.state"
          :streaming="streaming"
          :storage-key="`upan.ai.reasoning.${chatId}.${message.id}.${item.index}`"
        />

        <div v-else-if="item.part.type === 'text'" class="assistant-text-block">
          <AiTextPart
            :content="item.part.text"
            :streaming="shouldStreamTextPart(item.index)"
            :empty-text="assistantEmptyText"
          />
        </div>

        <div v-else-if="isRenderableToolPart(item.part)" class="assistant-tool-block">
          <p class="assistant-tool-text" :class="{ 'assistant-tool-text-active': shouldHighlightToolPart(item.index) }">
            {{ getToolPartSummary(item.part) }}
          </p>
        </div>
      </template>
    </template>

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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
let resizeObserver: ResizeObserver | null = null

const userImages = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && part.mediaType.startsWith('image/')),
)

const userFiles = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && !part.mediaType.startsWith('image/')),
)

const assistantPartItems = computed<AssistantPartItem[]>(() =>
  props.message.parts.map((part, index) => ({ part, index })),
)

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
  && finalTextPartIndex.value > 0
  && intermediateVisiblePartCount.value > 0,
)

const visibleAssistantPartItems = computed(() => {
  if (!shouldCollapseIntermediateParts.value || isIntermediateExpanded.value) {
    return assistantPartItems.value
  }

  return assistantPartItems.value.filter((item) => item.index >= finalTextPartIndex.value)
})

const intermediateVisiblePartCount = computed(() =>
  assistantPartItems.value
    .filter((item) => item.index < finalTextPartIndex.value && isVisibleIntermediatePart(item.part))
    .length,
)

const shouldShowIntermediateToggle = computed(() => shouldCollapseIntermediateParts.value)

function isRenderableToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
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

function getToolPartSummary(part: UIMessage['parts'][number]) {
  if (!isRenderableToolPart(part)) {
    return ''
  }

  const state = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const toolName = part.type === 'dynamic-tool'
    ? ('toolName' in part && typeof part.toolName === 'string' ? part.toolName : '')
    : part.type.slice('tool-'.length)

  return readToolStatusSummary({
    toolName,
    state,
    displayNames: props.toolDisplayNames,
  })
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
  },
)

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
  padding: 6px 0;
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
