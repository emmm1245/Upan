<!-- 这个文件用于承载 AI 消息卡片的通用外壳与头部布局。 -->
<template>
  <article
    class="ai-message"
    :class="[
      role === 'assistant' ? 'ai-message-assistant' : 'ai-message-user',
      resolvedVariant === 'document' ? 'ai-message-document' : 'ai-message-bubble',
    ]"
  >
    <div v-if="$slots.header || shouldShowTitle" class="ai-message-head">
      <slot name="header">
        <span class="ai-message-role">{{ resolvedTitle }}</span>
      </slot>
    </div>

    <div class="ai-message-body">
      <slot></slot>
    </div>

    <div v-if="$slots.actions" class="ai-message-actions">
      <slot name="actions"></slot>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  role: 'assistant' | 'user'
  title?: string
  variant?: 'bubble' | 'document'
}>(), {
  variant: undefined,
})

const shouldShowTitle = computed(() => Boolean(props.title?.trim()))
const resolvedTitle = computed(() => props.title?.trim() ?? '')
const resolvedVariant = computed(() => props.variant ?? (props.role === 'assistant' ? 'document' : 'bubble'))
</script>

<style scoped>
.ai-message {
  padding: 16px 18px;
}

.ai-message-assistant {
  align-self: flex-start;
  width: min(880px, 100%);
  padding: 8px 6px 8px 8px;
  border: none;
  background: transparent;
  box-shadow: none;
}

.ai-message-user {
  align-self: flex-end;
  width: fit-content;
  max-width: min(680px, 72%);
  border: 1px solid var(--upan-user-bubble-border);
  background: var(--upan-user-bubble-bg);
  color: var(--upan-user-bubble-text);
  border-radius: 24px;
  border-bottom-right-radius: 10px;
  box-shadow: 0 12px 30px rgba(36, 29, 20, 0.06);
}

.ai-message-document {
  padding: 8px 6px 8px 8px;
}

.ai-message-bubble {
  padding: 10px 12px;
}

.ai-message-head {
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}

.ai-message-role {
  font-size: 12px;
  font-weight: 600;
  color: var(--upan-soft-text);
  letter-spacing: 0.03em;
}

.ai-message-user .ai-message-role {
  color: var(--upan-user-bubble-role);
}

.ai-message-actions {
  margin-top: 12px;
}
</style>
