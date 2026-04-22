<!-- 这个文件用于按消息 part 类型渲染 AI 对话内容，并统一处理文本、思考、工具与附件展示。 -->
<template>
  <div v-if="message.role === 'assistant'" class="assistant-body">
    <template v-if="message.parts.length > 0">
      <template v-for="(part, index) in message.parts" :key="`${message.id}-part-${index}`">
        <div v-if="part.type === 'step-start'" class="assistant-step-start">
          <span class="assistant-step-line" />
        </div>

        <AiReasoningPart
          v-else-if="part.type === 'reasoning' && part.text.trim()"
          :content="part.text"
          :part-state="part.state"
          :streaming="streaming"
          :storage-key="`upan.ai.reasoning.${chatId}.${message.id}.${index}`"
        />

        <div v-else-if="part.type === 'text'" class="assistant-text-block">
          <AiTextPart
            :content="part.text"
            :streaming="shouldStreamTextPart(index)"
            :empty-text="assistantEmptyText"
          />
        </div>

        <div v-else-if="isRenderableToolPart(part)" class="assistant-tool-block">
          <p class="assistant-tool-text" :class="{ 'assistant-tool-text-active': shouldHighlightToolPart(index) }">
            {{ getToolPartSummary(part) }}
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
    <p v-if="userText" class="user-text">{{ userText }}</p>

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
import { computed } from 'vue'

import AiReasoningPart from './AiReasoningPart.vue'
import AiTextPart from './AiTextPart.vue'
import { readToolStatusSummary } from './tool-display'

const props = withDefaults(defineProps<{
  chatId: string
  message: UIMessage
  streaming?: boolean
  assistantEmptyText?: string
  toolDisplayNames?: Record<string, string>
}>(), {
  streaming: false,
  assistantEmptyText: '正在组织回答~',
  toolDisplayNames: () => ({}),
})

const userText = computed(() =>
  props.message.parts
    .filter((part): part is Extract<UIMessage['parts'][number], { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join('\n'),
)

const userImages = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && part.mediaType.startsWith('image/')),
)

const userFiles = computed(() =>
  props.message.parts.filter((part): part is FileUIPart => part.type === 'file' && !part.mediaType.startsWith('image/')),
)

function isRenderableToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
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
</script>

<style scoped>
.assistant-body {
  color: inherit;
}

.assistant-text-block + .assistant-text-block {
  margin-top: 12px;
}

.assistant-step-start {
  display: flex;
  align-items: center;
  padding: 6px 0;
}

.assistant-step-line {
  width: 100%;
  height: 1px;
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.assistant-tool-block {
  padding: 8px 0;
}

.assistant-tool-text {
  display: inline-flex;
  align-items: center;
  margin: 0;
  padding: 4px 10px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  font-size: 13px;
  line-height: 1.5;
  color: color-mix(in srgb, currentColor 76%, transparent);
  letter-spacing: 0.01em;
}

.assistant-tool-text-active {
  color: var(--upan-strong-text);
  border-color: color-mix(in srgb, currentColor 16%, transparent);
  background: color-mix(in srgb, currentColor 7%, transparent);
}

.user-text {
  margin: 0;
  color: inherit;
  line-height: 1.8;
  white-space: pre-wrap;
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
