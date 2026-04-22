<!-- 这个文件用于显示 AI 上下文占用的紧凑环形提示组件。 -->
<template>
  <div class="context-widget" :aria-label="tooltipSummary">
    <svg class="ring-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle class="ring-bg" cx="12" cy="12" r="10" />
      <circle
        class="ring-progress"
        :class="{ 'ring-progress-empty': usedPercent == null }"
        cx="12"
        cy="12"
        r="10"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="dashOffset"
      />
    </svg>

    <div class="tooltip">
      <div class="tt-header">背景信息窗口</div>
      <div class="tt-body">
        <div class="tt-model">{{ modelId }}</div>
        <div>已用 {{ usedTokensText }}，共 {{ totalTokensText }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  modelId: string
  usedTokensText: string
  totalTokensText: string
  usedPercent: number | null
}>()

const radius = 10
const circumference = 2 * Math.PI * radius

const ratio = computed(() => Math.min(Math.max((props.usedPercent ?? 0) / 100, 0), 1))
const dashOffset = computed(() => circumference - (ratio.value * circumference))
const tooltipSummary = computed(() =>
  `${props.modelId}，已用 ${props.usedTokensText}，共 ${props.totalTokensText}`,
)
</script>

<style scoped>
.context-widget {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid color-mix(in srgb, var(--upan-header-action-border) 78%, transparent);
  border-radius: 999px;
  background: var(--upan-header-action-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
  cursor: default;
  flex-shrink: 0;
}

.ring-icon {
  width: 18px;
  height: 18px;
  transform: rotate(-90deg);
  display: block;
}

.ring-bg {
  fill: none;
  stroke: color-mix(in srgb, var(--upan-muted-text) 44%, transparent);
  stroke-width: 3;
}

.ring-progress {
  fill: none;
  stroke: var(--upan-page-text);
  stroke-width: 3;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.2s ease;
}

.ring-progress-empty {
  opacity: 0;
}

.tooltip {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  min-width: 196px;
  max-width: 260px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--upan-panel-border) 88%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--upan-panel-bg) 94%, black 6%);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.16);
  opacity: 0;
  visibility: hidden;
  transform: translateY(-4px);
  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease;
  pointer-events: none;
  z-index: 10;
  backdrop-filter: blur(12px);
}

.context-widget:hover .tooltip,
.context-widget:focus-within .tooltip {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}

.tt-header {
  margin: 0 0 6px;
  color: var(--upan-soft-text);
  font-size: 12px;
  line-height: 1.4;
}

.tt-body {
  color: var(--upan-page-text);
  font-size: 13px;
  line-height: 1.55;
}

.tt-model {
  margin-bottom: 2px;
  font-weight: 600;
  word-break: break-all;
}
</style>
