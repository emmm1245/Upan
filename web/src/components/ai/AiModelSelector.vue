<!-- 这个文件用于以标准下拉框展示 AI 模型选项并提供选择交互。 -->
<template>
  <div class="ai-model-selector" :class="{ 'ai-model-selector-compact': compact }">
    <div v-if="label || $slots.label" class="ai-model-selector-header">
      <slot name="label">
        <span class="ai-model-selector-label">{{ label }}</span>
      </slot>
    </div>

    <n-select
      :value="value || null"
      :options="selectOptions"
      :disabled="disabled"
      :consistent-menu-width="false"
      :fallback-option="false"
      placeholder="选择模型"
      @update:value="handleUpdate"
    />

    <span class="ai-model-selector-meta">
      {{ currentMetaText }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { NSelect } from 'naive-ui'

import type { AIModelOption } from './types'

const props = withDefaults(defineProps<{
  value?: string
  options: AIModelOption[]
  disabled?: boolean
  label?: string
  unresolvedLabel?: string
  unresolvedMeta?: string
  compact?: boolean
}>(), {
  value: '',
  disabled: false,
  label: '选择模型',
  unresolvedLabel: '当前模型不可用',
  unresolvedMeta: '请重新选择',
  compact: false,
})

const emit = defineEmits<{
  select: [value: string]
  'update:value': [value: string]
}>()

const currentOption = computed(() => props.options.find((option) => option.value === props.value) ?? null)

const selectOptions = computed(() =>
  props.options.map((option) => ({
    label: buildOptionLabel(option),
    value: option.value,
    disabled: option.disabled,
  })),
)

const currentMetaText = computed(() => {
  if (!currentOption.value) {
    return `${props.unresolvedLabel} · ${props.unresolvedMeta}`
  }

  return [
    buildMeta(currentOption.value),
    currentOption.value.supportsVision ? '支持图片' : '纯文本',
  ].filter(Boolean).join(' · ')
})

function handleUpdate(nextValue: string | null) {
  if (!nextValue) {
    return
  }

  emit('update:value', nextValue)
  emit('select', nextValue)
}

function buildMeta(option: AIModelOption) {
  return [option.provider, option.description].filter(Boolean).join(' · ')
}

function buildOptionLabel(option: AIModelOption) {
  const meta = buildMeta(option)

  if (!meta) {
    return option.label
  }

  return `${option.label} · ${meta}`
}
</script>

<style scoped>
.ai-model-selector {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.ai-model-selector-compact {
  margin-top: 0;
}

.ai-model-selector-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ai-model-selector-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.ai-model-selector-meta {
  color: var(--upan-muted-text);
  font-size: 12px;
  line-height: 1.5;
}
</style>
