<!-- 这个文件用于统一渲染 AI 文本响应，并兼容流式态与完成态。 -->
<template>
  <div class="ai-response">
    <slot name="prefix"></slot>

    <pre v-if="streaming && normalizedContent" class="ai-response-stream">{{ normalizedContent }}</pre>
    <app-markdown-renderer
      v-else
      :content="content"
      :empty-text="emptyText"
    />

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
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--upan-strong-text);
  line-height: 1.9;
  font-family: inherit;
}
</style>
