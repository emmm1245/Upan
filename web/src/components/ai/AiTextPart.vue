<!-- 这个文件用于统一渲染 AI 文本响应，并兼容流式态与完成态。 -->
<template>
  <div class="ai-response">
    <slot name="prefix"></slot>

    <div v-if="streaming" class="ai-response-stream-shell" :class="{ 'ai-response-stream-shell-empty': !normalizedContent }">
      <span v-if="normalizedContent" class="ai-response-stream">{{ normalizedContent }}</span>
      <span class="ai-response-cursor" aria-hidden="true">
        <span class="ai-response-cursor-dot" />
      </span>
    </div>
    <app-markdown-renderer v-else :content="content" :empty-text="emptyText" />

    <slot name="suffix"></slot>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import AppMarkdownRenderer from '../AppMarkdownRenderer.vue'

const props = withDefaults(defineProps<{
  content: string
  streaming?: boolean
  emptyText?: string
}>(), {
  streaming: false,
  emptyText: '助手正在组织答案。',
})

const normalizedContent = computed(() => props.content.trim())
</script>

<style scoped>
.ai-response {
  display: flex;
  flex-direction: column;
  max-width: 78ch;
}

.ai-response-stream {
  display: inline;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--upan-strong-text);
  line-height: 1.9;
  font-family: inherit;
}

.ai-response-stream-shell {
  display: inline;
  min-height: 1.9em;
  max-width: 78ch;
  color: var(--upan-strong-text);
}

.ai-response-stream-shell-empty {
  display: inline-flex;
  align-items: center;
}

.ai-response-cursor {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  min-width: 12px;
  height: 1.9em;
  vertical-align: middle;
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
