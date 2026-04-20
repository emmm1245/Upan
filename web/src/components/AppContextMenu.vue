<!-- 这个文件用于渲染可复用的轻量右键菜单浮层。 -->
<template>
  <div
    v-if="visible"
    class="context-menu"
    :style="{ left: `${x}px`, top: `${y}px` }"
  >
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="context-menu-item"
      @click="handleSelect(item.key)"
    >
      {{ item.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
export type AppContextMenuItem = {
  key: string
  label: string
}

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  items: AppContextMenuItem[]
}>()

const emit = defineEmits<{
  select: [key: string]
}>()

function handleSelect(key: string) {
  emit('select', key)
}
</script>

<style scoped>
.context-menu {
  position: fixed;
  z-index: 30;
  min-width: 148px;
  padding: 8px;
  border: 1px solid color-mix(in srgb, var(--n-border-color) 84%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--n-card-color) 94%, black);
  box-shadow: 0 20px 48px rgba(15, 23, 42, 0.18);
  backdrop-filter: blur(18px);
}

.context-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--n-text-color);
  text-align: left;
  cursor: pointer;
}

.context-menu-item:hover {
  background: color-mix(in srgb, var(--n-primary-color) 10%, transparent);
}
</style>
