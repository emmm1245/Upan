<!-- 这个文件用于渲染独立宠物窗口里的气泡提示。 -->
<template>
  <div v-if="text" class="pet-bubble" :class="`is-${placement}`">
    {{ text }}
  </div>
</template>

<script setup lang="ts">
defineProps<{
  text: string
  placement: 'above' | 'below'
}>()
</script>

<style scoped>
.pet-bubble {
  max-width: min(292px, calc(100vw - 24px));
  padding: 10px 12px;
  border: 1px solid var(--pet-bubble-border, rgba(29, 50, 41, 0.16));
  background: var(--pet-bubble-bg, rgba(255, 252, 245, 0.96));
  color: var(--pet-bubble-text, #24352e);
  box-shadow: 0 14px 32px var(--pet-bubble-shadow, rgba(24, 40, 33, 0.18));
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  pointer-events: none;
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
