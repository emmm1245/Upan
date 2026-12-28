<!-- 这个文件用于渲染独立智能伙伴窗口里的气泡提示。 -->
<template>
  <button
    v-if="text"
    ref="bubbleRef"
    type="button"
    class="pet-bubble"
    :class="[`is-${placement}`, { 'is-expanded': expanded, 'is-clickable': expandable }]"
    @click="handleToggle"
  >
    <span class="pet-bubble-text">{{ text }}</span>
    <span v-if="status !== 'idle'" class="pet-bubble-status" :class="`is-${status}`" aria-hidden="true">
      <span v-if="status === 'running'" class="pet-bubble-spinner"></span>
      <span v-else-if="status === 'completed'" class="pet-bubble-check"></span>
      <span v-else class="pet-bubble-error">!</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const props = withDefaults(defineProps<{
  text: string
  placement: 'above' | 'below'
  expanded?: boolean
  expandable?: boolean
  status?: 'idle' | 'running' | 'completed' | 'failed'
}>(), {
  expanded: false,
  expandable: false,
  status: 'idle',
})

const emit = defineEmits<{
  toggle: []
}>()
const bubbleRef = ref<HTMLElement | null>(null)

defineExpose({
  element: bubbleRef,
})

function handleToggle() {
  if (!props.expandable) {
    return
  }

  emit('toggle')
}
</script>

<style scoped>
.pet-bubble {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  max-width: min(292px, calc(100vw - 24px));
  padding: 10px 12px;
  border: 1px solid var(--pet-bubble-border, rgba(29, 50, 41, 0.16));
  background: var(--pet-bubble-bg, rgba(255, 252, 245, 0.96));
  color: var(--pet-bubble-text, #24352e);
  box-shadow: 0 14px 32px var(--pet-bubble-shadow, rgba(24, 40, 33, 0.18));
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  text-align: left;
  pointer-events: auto;
}

.pet-bubble:not(.is-clickable) {
  pointer-events: none;
}

.pet-bubble.is-clickable {
  cursor: pointer;
}

.pet-bubble-text {
  min-width: 0;
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  white-space: pre-line;
  word-break: break-word;
}

.pet-bubble.is-expanded .pet-bubble-text {
  -webkit-line-clamp: 3;
}

.pet-bubble-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  flex: 0 0 auto;
}

.pet-bubble-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid color-mix(in srgb, currentColor 24%, transparent);
  border-top-color: currentColor;
  border-radius: 999px;
  animation: pet-bubble-spin 0.8s linear infinite;
}

.pet-bubble-check {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #2f9e44;
  color: white;
  position: relative;
}

.pet-bubble-check::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 3px;
  width: 4px;
  height: 8px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.pet-bubble-error {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #d9480f;
  color: white;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}

@keyframes pet-bubble-spin {
  to {
    transform: rotate(360deg);
  }
}

.pet-bubble.is-above {
  border-radius: 20px 20px 20px 4px;
}

.pet-bubble.is-below {
  border-radius: 4px 20px 20px;
}

@media (prefers-color-scheme: dark) {
  .pet-bubble {
    --pet-bubble-bg: rgba(34, 34, 34, 0.94);
    --pet-bubble-border: rgba(255, 255, 255, 0.14);
    --pet-bubble-text: rgba(255, 255, 255, 0.92);
    --pet-bubble-shadow: rgba(0, 0, 0, 0.32);
  }
}

:global(html[data-theme='dark']) .pet-bubble {
  --pet-bubble-bg: rgba(34, 34, 34, 0.94);
  --pet-bubble-border: rgba(255, 255, 255, 0.14);
  --pet-bubble-text: rgba(255, 255, 255, 0.92);
  --pet-bubble-shadow: rgba(0, 0, 0, 0.32);
}

:global(html[data-theme='light']) .pet-bubble {
  --pet-bubble-bg: rgba(255, 252, 245, 0.96);
  --pet-bubble-border: rgba(29, 50, 41, 0.16);
  --pet-bubble-text: #24352e;
  --pet-bubble-shadow: rgba(24, 40, 33, 0.18);
}
</style>
