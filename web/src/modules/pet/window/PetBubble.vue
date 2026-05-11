<!-- 这个文件用于渲染独立宠物窗口里的气泡提示。 -->
<template>
  <div v-if="text" class="pet-bubble">
    {{ text }}
  </div>
</template>

<script setup lang="ts">
defineProps<{
  text: string
}>()
</script>

<style scoped>
.pet-bubble {
  max-width: min(292px, calc(100vw - 24px));
  padding: 10px 12px;
  border: 1px solid rgba(29, 50, 41, 0.16);
  border-radius: 20px 20px 20px 4px;
  background: rgba(255, 252, 245, 0.96);
  color: #24352e;
  box-shadow: 0 14px 32px rgba(24, 40, 33, 0.18);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
  pointer-events: none;
}
</style>
