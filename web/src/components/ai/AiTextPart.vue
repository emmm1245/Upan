<!-- 这个文件用于统一渲染 AI 文本响应，并兼容流式态与完成态。 -->
<template>
  <div class="ai-response">
    <slot name="prefix"></slot>

    <div class="ai-response-content" :class="{ 'ai-response-content-streaming': streaming }">
      <app-markdown-renderer :content="renderedText" :empty-text="emptyText" :final="!streaming" />
      <span v-if="streaming" class="ai-response-cursor" aria-hidden="true">
        <span class="ai-response-cursor-dot" />
      </span>
    </div>

    <slot name="suffix"></slot>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'

import AppMarkdownRenderer from '../AppMarkdownRenderer.vue'
import { useTypewriterText } from './useTypewriterText'

const props = withDefaults(defineProps<{
  content: string
  streaming?: boolean
  emptyText?: string
}>(), {
  streaming: false,
  emptyText: '助手正在组织答案。',
})

const contentRef = toRef(props, 'content')
const streamingRef = computed(() => props.streaming)
const { renderedText } = useTypewriterText(contentRef, streamingRef)
</script>

<style scoped>
.ai-response {
  display: flex;
  flex-direction: column;
  max-width: 78ch;
}

.ai-response-content {
  min-height: 1.9em;
  max-width: 78ch;
}

.ai-response-content-streaming {
  position: relative;
}

.ai-response-cursor {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  min-width: 12px;
  height: 1.9em;
  margin-top: 2px;
}

.ai-response-cursor-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--upan-strong-text) 90%, transparent);
  animation: ai-response-breathe 1.1s infinite alternate;
}

@keyframes ai-response-breathe {
  0% {
    opacity: 0.14;
    transform: scale(0.9);
  }

  100% {
    opacity: 0.92;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ai-response-cursor-dot {
    animation: none;
    opacity: 0.72;
    transform: none;
  }
}
</style>
