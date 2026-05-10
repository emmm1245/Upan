<!-- 这个文件用于统一渲染适合 AI 流式输出的 Markdown 内容。 -->
<template>
  <div class="markdown-shell" :class="{ 'markdown-shell-empty': !hasContent }">
    <MarkdownRender
      v-if="hasContent"
      class="markdown-body"
      :content="normalizedContent"
      :final="final"
      :is-dark="uiStore.isDarkMode"
      :viewport-priority="true"
      :code-block-stream="true"
      :render-code-blocks-as-pre="true"
      :show-tooltips="false"
      :max-live-nodes="0"
      custom-id="upan-markdown"
    />
    <p v-else class="markdown-empty">{{ emptyText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import MarkdownRender, { enableKatex, enableMermaid } from 'markstream-vue'
import 'markstream-vue/index.css'
import 'katex/dist/katex.min.css'

import { useUiStore } from '../app/store/ui'

enableMermaid(() => import('mermaid'))
enableKatex(() => import('katex'))

const props = withDefaults(defineProps<{
  content: string
  emptyText?: string
  final?: boolean
}>(), {
  emptyText: '暂无内容。',
  final: true,
})

const uiStore = useUiStore()
const normalizedContent = computed(() => props.content.trim())
const hasContent = computed(() => normalizedContent.value.length > 0)
</script>

<style scoped>
.markdown-shell {
  min-height: 0;
}

.markdown-shell-empty {
  display: flex;
  align-items: center;
  min-height: 88px;
}

.markdown-empty {
  margin: 0;
  color: var(--upan-soft-text);
  line-height: 1.7;
}

.markdown-body {
  color: var(--upan-strong-text);
  line-height: 1.8;
}

.markdown-body:deep(.markstream-vue) {
  color: inherit;
  font-family: inherit;
  line-height: inherit;
}

.markdown-body:deep(h1),
.markdown-body:deep(h2),
.markdown-body:deep(h3),
.markdown-body:deep(h4) {
  margin: 0 0 12px;
  line-height: 1.4;
}

.markdown-body:deep(p),
.markdown-body:deep(ul),
.markdown-body:deep(ol),
.markdown-body:deep(blockquote),
.markdown-body:deep(pre) {
  margin: 0 0 14px;
}

.markdown-body:deep(p:last-child),
.markdown-body:deep(ul:last-child),
.markdown-body:deep(ol:last-child),
.markdown-body:deep(blockquote:last-child),
.markdown-body:deep(pre:last-child) {
  margin-bottom: 0;
}

.markdown-body:deep(ul),
.markdown-body:deep(ol) {
  padding-left: 20px;
}

.markdown-body:deep(code) {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--upan-code-bg);
  font-size: 0.92em;
}

.markdown-body:deep(pre) {
  overflow-x: auto;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--upan-pre-bg);
}

.markdown-body:deep(pre code) {
  padding: 0;
  background: transparent;
}

.markdown-body:deep(blockquote) {
  padding-left: 14px;
  border-left: 3px solid var(--upan-quote-border);
  color: var(--upan-muted-text);
}

.markdown-body:deep(hr) {
  border: 0;
  border-top: 1px solid var(--upan-divider);
  margin: 18px 0;
}

.markdown-body:deep(table) {
  width: 100%;
  border-collapse: collapse;
}

.markdown-body:deep(.katex-display) {
  display: block;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 6px 0;
}

.markdown-body:deep(th),
.markdown-body:deep(td) {
  padding: 8px 10px;
  border: 1px solid var(--upan-divider);
  text-align: left;
}
</style>
