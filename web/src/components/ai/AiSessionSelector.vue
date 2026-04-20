<!-- 这个文件用于提供 AI 场景通用的会话选择与删除下拉菜单。 -->
<template>
  <div ref="rootRef" class="ai-session-selector-root">
    <n-popover
      v-model:show="menuVisible"
      trigger="click"
      placement="bottom-start"
      :disabled="disabled"
      :width="resolvedMenuWidth"
      raw
    >
      <template #trigger>
        <button type="button" class="ai-session-selector-trigger" :disabled="disabled">
          <span class="ai-session-selector-trigger-text">{{ currentLabel }}</span>
          <n-icon class="ai-session-selector-trigger-icon" :size="16">
            <ChevronDownOutline />
          </n-icon>
        </button>
      </template>

      <div class="ai-session-selector-menu">
        <n-scrollbar style="max-height: 320px">
          <div v-if="options.length > 0" class="ai-session-selector-list">
            <div
              v-for="option in options"
              :key="option.value"
              class="ai-session-selector-item"
              :class="{
                'ai-session-selector-item-active': option.value === value,
                'ai-session-selector-item-disabled': option.disabled,
              }"
              @click="handleSelect(option)"
              @keydown.enter.prevent="handleSelect(option)"
              @keydown.space.prevent="handleSelect(option)"
              :tabindex="option.disabled ? -1 : 0"
              role="button"
              :aria-disabled="option.disabled ? 'true' : 'false'"
            >
              <span class="ai-session-selector-item-label">{{ option.label }}</span>

              <span class="ai-session-selector-item-action">
                <n-icon v-if="option.value === value" :size="18" class="ai-session-selector-check">
                  <CheckmarkOutline />
                </n-icon>

                <n-popconfirm
                  v-else-if="option.deletable !== false"
                  :disabled="Boolean(option.disabled) || Boolean(deletingValue)"
                  @positive-click="handleDelete(option)"
                >
                  <template #trigger>
                    <n-button
                      quaternary
                      circle
                      size="tiny"
                      type="error"
                      :loading="deletingValue === option.value"
                      @mousedown.stop.prevent
                      @click.stop.prevent
                    >
                      <template #icon>
                        <n-icon>
                          <TrashOutline />
                        </n-icon>
                      </template>
                    </n-button>
                  </template>
                  {{ deleteConfirmText }}
                </n-popconfirm>
              </span>
            </div>
          </div>

          <div v-else class="ai-session-selector-empty">
            <n-empty size="small" :description="emptyText" />
          </div>
        </n-scrollbar>
      </div>
    </n-popover>
  </div>
</template>

<script setup lang="ts">
import { CheckmarkOutline, ChevronDownOutline, TrashOutline } from '@vicons/ionicons5'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { NButton, NEmpty, NIcon, NPopover, NPopconfirm, NScrollbar } from 'naive-ui'

import type { AISessionOption } from './types'

const props = withDefaults(defineProps<{
  value?: string
  options: AISessionOption[]
  disabled?: boolean
  placeholder?: string
  emptyText?: string
  deleteConfirmText?: string
  deletingValue?: string
  menuWidth?: number
}>(), {
  value: '',
  disabled: false,
  placeholder: '选择会话',
  emptyText: '还没有可用会话。',
  deleteConfirmText: '删除后，这个会话和其中的附件都会一起清除。确认继续？',
  deletingValue: '',
  menuWidth: 0,
})

const emit = defineEmits<{
  select: [value: string]
  delete: [value: string]
  'update:value': [value: string]
}>()

const rootRef = ref<HTMLElement | null>(null)
const menuVisible = ref(false)
const measuredWidth = ref(0)
let resizeObserver: ResizeObserver | null = null

const currentLabel = computed(() => {
  const currentOption = props.options.find((option) => option.value === props.value)
  return currentOption?.label ?? props.placeholder
})

const resolvedMenuWidth = computed(() => {
  if (props.menuWidth > 0) {
    return props.menuWidth
  }

  return measuredWidth.value > 0 ? measuredWidth.value : 240
})

onMounted(() => {
  syncMeasuredWidth()

  if (typeof ResizeObserver === 'undefined' || !rootRef.value) {
    return
  }

  resizeObserver = new ResizeObserver(() => {
    syncMeasuredWidth()
  })
  resizeObserver.observe(rootRef.value)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
})

function handleSelect(option: AISessionOption) {
  if (option.disabled || option.value === props.value) {
    menuVisible.value = false
    return
  }

  emit('update:value', option.value)
  emit('select', option.value)
  menuVisible.value = false
}

function handleDelete(option: AISessionOption) {
  emit('delete', option.value)
}

function syncMeasuredWidth() {
  measuredWidth.value = rootRef.value?.offsetWidth ?? 0
}
</script>

<style scoped>
.ai-session-selector-root {
  width: 100%;
}

.ai-session-selector-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 40px;
  padding: 0 14px;
  color: var(--upan-strong-text);
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--upan-surface-border);
  border-radius: 10px;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.ai-session-selector-trigger:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.2);
}

.ai-session-selector-trigger:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.ai-session-selector-trigger-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.ai-session-selector-trigger-icon {
  flex: 0 0 auto;
  color: var(--upan-muted-text);
}

.ai-session-selector-menu {
  overflow: hidden;
  border: 1px solid var(--upan-surface-border);
  border-radius: 14px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
  backdrop-filter: blur(14px);
}

.ai-session-selector-list {
  display: flex;
  flex-direction: column;
  padding: 6px;
}

.ai-session-selector-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 0 10px;
  color: var(--upan-strong-text);
  background: transparent;
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.ai-session-selector-item:hover:not(.ai-session-selector-item-disabled),
.ai-session-selector-item:focus-visible,
.ai-session-selector-item-active {
  background: rgba(255, 255, 255, 0.08);
  outline: none;
}

.ai-session-selector-item-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.ai-session-selector-item-label {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.ai-session-selector-item-action {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 28px;
  flex: 0 0 28px;
}

.ai-session-selector-check {
  color: var(--upan-strong-text);
}

.ai-session-selector-empty {
  padding: 18px 12px;
}
</style>
