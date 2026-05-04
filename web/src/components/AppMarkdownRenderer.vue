<!-- 这个文件用于统一渲染支持 latex 的 markdown 内容，并在 Markdown 解析前先抽离数学片段。 -->
<template>
  <div class="markdown-shell" :class="{ 'markdown-shell-empty': !hasContent }">
    <div
      v-if="hasContent"
      class="markdown-body"
      v-html="renderedHtml"
    ></div>
    <p v-else class="markdown-empty">{{ emptyText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import katex from 'katex'
import MarkdownIt from 'markdown-it'
import 'katex/dist/katex.min.css'

const props = withDefaults(defineProps<{
  content: string
  emptyText?: string
}>(), {
  emptyText: '暂无内容。',
})

const markdown = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
})

const normalizedContent = computed(() => props.content.trim())
const hasContent = computed(() => normalizedContent.value.length > 0)
const renderedHtml = computed(() => renderMarkdownWithLatex(normalizedContent.value))

function renderMarkdownWithLatex(content: string) {
  if (!content) {
    return ''
  }

  const { markdownText, placeholders } = extractMathPlaceholders(content)
  let html = markdown.render(markdownText)

  for (const [token, renderedMath] of placeholders) {
    html = html.split(token).join(renderedMath)
  }

  return html
}

function extractMathPlaceholders(content: string) {
  let markdownText = ''
  const placeholders = new Map<string, string>()
  let index = 0
  let mathIndex = 0

  while (index < content.length) {
    const matched = readMathExpression(content, index)

    if (!matched) {
      markdownText += content[index]
      index += 1
      continue
    }

    const token = `UPAN_MATH_${mathIndex}_TOKEN`
    placeholders.set(token, renderMath(matched.expression, matched.displayMode))
    markdownText += token
    index = matched.end
    mathIndex += 1
  }

  return {
    markdownText,
    placeholders,
  }
}

function readMathExpression(content: string, start: number) {
  const dollarBlock = readDelimitedMath(content, start, '$$', '$$', true)

  if (dollarBlock) {
    return dollarBlock
  }

  const bracketBlock = readDelimitedMath(content, start, '\\[', '\\]', true)

  if (bracketBlock) {
    return bracketBlock
  }

  const bracketInline = readDelimitedMath(content, start, '\\(', '\\)', false)

  if (bracketInline) {
    return bracketInline
  }

  return readInlineDollarMath(content, start)
}

function readDelimitedMath(
  content: string,
  start: number,
  open: string,
  close: string,
  displayMode: boolean,
) {
  if (!content.startsWith(open, start)) {
    return null
  }

  const end = findClosingDelimiter(content, start + open.length, close)

  if (end < 0) {
    return null
  }

  return {
    expression: content.slice(start + open.length, end).trim(),
    displayMode,
    end: end + close.length,
  }
}

function readInlineDollarMath(content: string, start: number) {
  if (content[start] !== '$' || content.startsWith('$$', start) || isEscaped(content, start)) {
    return null
  }

  const end = findClosingDollar(content, start + 1)

  if (end < 0) {
    return null
  }

  return {
    expression: content.slice(start + 1, end).trim(),
    displayMode: false,
    end: end + 1,
  }
}

function findClosingDelimiter(content: string, from: number, delimiter: string) {
  for (let index = from; index <= content.length - delimiter.length; index += 1) {
    if (content.startsWith(delimiter, index) && !isEscaped(content, index)) {
      return index
    }
  }

  return -1
}

function findClosingDollar(content: string, from: number) {
  for (let index = from; index < content.length; index += 1) {
    if (content[index] !== '$' || content.startsWith('$$', index) || isEscaped(content, index)) {
      continue
    }

    return index
  }

  return -1
}

function isEscaped(content: string, index: number) {
  let backslashCount = 0
  let cursor = index - 1

  while (cursor >= 0 && content[cursor] === '\\') {
    backslashCount += 1
    cursor -= 1
  }

  return backslashCount % 2 === 1
}

function renderMath(expression: string, displayMode: boolean) {
  return katex.renderToString(expression, {
    displayMode,
    throwOnError: false,
  })
}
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
