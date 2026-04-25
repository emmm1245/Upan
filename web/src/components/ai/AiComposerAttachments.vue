<!-- 这个文件用于展示待发送的 AI 附件列表，并提供紧凑的上传入口与状态预览。 -->
<template>
  <div v-if="showTrigger || items.length > 0" class="ai-attachment-tray">
    <button
      v-if="showTrigger"
      type="button"
      class="ai-attachment-trigger"
      :disabled="disabled"
      @click="emit('trigger')"
    >
      <svg viewBox="0 0 337 337" aria-hidden="true" class="ai-attachment-trigger-icon">
        <circle cx="168.5" cy="168.5" r="158.5" fill="none" stroke="currentColor" stroke-width="20" />
        <path d="M167.759 79V259" stroke="currentColor" stroke-linecap="round" stroke-width="25" />
        <path d="M79 167.138H259" stroke="currentColor" stroke-linecap="round" stroke-width="25" />
      </svg>
      <span v-if="triggerTooltip" class="ai-attachment-trigger-tooltip">{{ triggerTooltip }}</span>
    </button>

    <div v-for="item in items" :key="item.id" class="ai-attachment-item">
      <img
        v-if="showImagePreview && item.mediaType.startsWith('image/')"
        :src="item.previewUrl"
        :alt="item.name"
        class="ai-attachment-image"
      >
      <div v-else class="ai-attachment-file">
        <strong class="ai-attachment-file-name">{{ item.name }}</strong>
        <span class="ai-attachment-file-type">{{ item.mediaType || fallbackFileTypeLabel }}</span>
      </div>

      <div class="ai-attachment-meta">
        <span
          class="ai-attachment-status"
          :class="{
            'ai-attachment-status-ready': item.status === 'ready',
            'ai-attachment-status-error': item.status === 'error',
          }"
        >
          {{ getStatusLabel(item) }}
        </span>
      </div>

      <button
        v-if="removable"
        type="button"
        class="ai-attachment-remove"
        @click="emit('remove', item.id)"
      >
        {{ removeLabel }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AIAttachmentItem } from './types'

const props = withDefaults(defineProps<{
  items: AIAttachmentItem[]
  showTrigger?: boolean
  triggerTooltip?: string
  disabled?: boolean
  removable?: boolean
  removeLabel?: string
  uploadingLabel?: string
  readyLabel?: string
  errorFallbackLabel?: string
  fallbackFileTypeLabel?: string
  showImagePreview?: boolean
}>(), {
  showTrigger: false,
  triggerTooltip: '',
  disabled: false,
  removable: true,
  removeLabel: '移除',
  uploadingLabel: '上传中...',
  readyLabel: '已就绪',
  errorFallbackLabel: '上传失败',
  fallbackFileTypeLabel: '文件',
  showImagePreview: true,
})

const emit = defineEmits<{
  remove: [id: string]
  trigger: []
}>()

function getStatusLabel(item: AIAttachmentItem) {
  if (item.status === 'uploading') {
    return props.uploadingLabel
  }

  if (item.status === 'error') {
    return item.errorMessage || props.errorFallbackLabel
  }

  return props.readyLabel
}
</script>

<style scoped>
.ai-attachment-tray {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ai-attachment-trigger {
  position: relative;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  color: #7a7a7a;
  cursor: pointer;
}

.ai-attachment-trigger:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.ai-attachment-trigger:hover:not(:disabled) {
  color: #7a7a7a;
}

.ai-attachment-trigger:hover:not(:disabled) .ai-attachment-trigger-tooltip {
  opacity: 0;
  transform: translate(-50%, 4px);
}

.ai-attachment-trigger-icon {
  width: 18px;
  height: 18px;
}

.ai-attachment-trigger-tooltip {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  padding: 6px 10px;
  border: 1px solid #d9d9d4;
  border-radius: 8px;
  background: #ffffff;
  color: #3c3c3c;
  font-size: 10px;
  white-space: nowrap;
  box-shadow: 0 8px 18px rgba(17, 17, 17, 0.08);
  opacity: 0;
  transform: translate(-50%, 4px);
  transition: opacity 0.2s ease, transform 0.2s ease;
  pointer-events: none;
}

.ai-attachment-item {
  position: relative;
}

.ai-attachment-image {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  object-fit: cover;
  border: 1px solid #dfdfd7;
  background: #ffffff;
}

.ai-attachment-file {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 72px;
  max-width: 160px;
  height: 36px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid #dfdfd7;
  background: #ffffff;
}

.ai-attachment-file-name {
  color: #2f2d28;
  font-size: 12px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-attachment-file-type {
  color: #7f7b71;
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
}

.ai-attachment-meta {
  position: absolute;
  left: 4px;
  bottom: -6px;
  max-width: 100%;
}

.ai-attachment-status {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(28, 28, 28, 0.78);
  color: #fff;
  font-size: 10px;
}

.ai-attachment-status-ready {
  background: rgba(38, 95, 56, 0.86);
}

.ai-attachment-status-error {
  background: rgba(162, 49, 49, 0.88);
}

.ai-attachment-remove {
  position: absolute;
  right: -6px;
  top: -6px;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: rgba(28, 28, 28, 0.78);
  color: #fff;
  cursor: pointer;
  font-size: 0;
}

.ai-attachment-remove::before {
  content: '×';
  font-size: 12px;
  line-height: 1;
}
</style>
