<!-- 这个文件用于统一渲染 AI 会话的运行状态与附加时间信息。 -->
<template>
  <span class="ai-session-status">
    <span class="ai-session-status-main">
      <n-spin v-if="status === 'running'" size="small" class="ai-session-status-loading" />
      <span>{{ resolvedLabel }}</span>
    </span>
    <span v-if="meta" class="ai-session-status-meta">{{ meta }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { NSpin } from 'naive-ui'

const props = withDefaults(defineProps<{
  status?: string
  meta?: string
}>(), {
  status: '',
  meta: '',
})

const resolvedLabel = computed(() => {
  if (props.status === 'running') {
    return '运行中'
  }

  if (props.status === 'completed') {
    return '已完成'
  }

  if (props.status === 'failed') {
    return '失败'
  }

  if (props.status === 'cancelled') {
    return '已停止'
  }

  if (props.status === 'queued') {
    return '排队中'
  }

  return '未运行'
})
</script>

<style scoped>
.ai-session-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--upan-muted-text);
}

.ai-session-status-main {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.ai-session-status-loading {
  display: inline-flex;
  transform: translateY(1px) scale(0.82);
  transform-origin: center;
}

.ai-session-status-meta {
  color: inherit;
}
</style>
