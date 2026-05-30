<!-- 这个文件用于展示 AI 的思考状态与可展开的思考内容。 -->
<template>
  <section v-if="shouldShowReasoning" class="ai-reasoning">
    <button
      type="button"
      class="ai-reasoning-toggle"
      :aria-expanded="expanded"
      @click="toggleExpanded"
    >
      <span :class="isThinking ? 'btn-shine' : 'ai-reasoning-label'">{{ displayLabel }}</span>
    </button>

    <div v-if="expanded && normalizedContent" class="ai-reasoning-body">
      <pre class="ai-reasoning-text">{{ normalizedContent }}</pre>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'

const props = withDefaults(defineProps<{
  content: string
  streaming?: boolean
  partState?: 'streaming' | 'done'
  defaultExpanded?: boolean
  label?: string
  expandLabel?: string
  collapseLabel?: string
  storageKey?: string
}>(), {
  streaming: false,
  partState: undefined,
  defaultExpanded: false,
  label: '正在思考',
  expandLabel: '展开',
  collapseLabel: '收起',
  storageKey: '',
})

const emit = defineEmits<{
  toggle: [expanded: boolean]
}>()

const normalizedContent = computed(() => props.content.trim())
const isThinking = computed(() => props.partState === 'streaming' || (props.streaming && props.partState !== 'done'))
const shouldShowReasoning = computed(() => Boolean(normalizedContent.value) || isThinking.value)
const expanded = ref(props.defaultExpanded)
const startedAt = ref<number | null>(null)
const elapsedMs = ref(0)
let timerId: number | null = null

const displayLabel = computed(() => {
  if (isThinking.value) {
    return props.label
  }

  if (elapsedMs.value > 0) {
    return `已思考 ${formatElapsedSeconds(elapsedMs.value)} 秒`
  }

  return '已思考'
})

watch(isThinking, () => {
  syncTimerState()
}, { immediate: true })

watch(() => props.content, () => {
  syncTimerState()
})

watch(() => props.storageKey, () => {
  restoreElapsedMs()
}, { immediate: true })

function toggleExpanded() {
  expanded.value = !expanded.value
  emit('toggle', expanded.value)
}

function syncTimerState() {
  if (!normalizedContent.value) {
    stopTimer()
    startedAt.value = null
    elapsedMs.value = 0
    clearStoredElapsedMs()
    return
  }

  if (isThinking.value) {
    if (startedAt.value == null) {
      clearStoredElapsedMs()
      startedAt.value = Date.now()
      elapsedMs.value = 0
    }

    if (timerId == null && typeof window !== 'undefined') {
      timerId = window.setInterval(() => {
        if (startedAt.value != null) {
          elapsedMs.value = Date.now() - startedAt.value
        }
      }, 1000)
    }

    return
  }

  if (startedAt.value != null) {
    elapsedMs.value = Math.max(Date.now() - startedAt.value, 1000)
    persistElapsedMs()
  } else if (elapsedMs.value <= 0) {
    restoreElapsedMs()
  }

  stopTimer()
}

function stopTimer() {
  if (timerId != null && typeof window !== 'undefined') {
    window.clearInterval(timerId)
    timerId = null
  }
}

function formatElapsedSeconds(durationMs: number) {
  return Math.max(1, Math.round(durationMs / 1000))
}

function persistElapsedMs() {
  if (!props.storageKey || elapsedMs.value <= 0) {
    return
  }

  writeStorageValue(props.storageKey, String(elapsedMs.value))
}

function restoreElapsedMs() {
  if (!props.storageKey || isThinking.value) {
    return
  }

  const rawValue = readStorageValue(props.storageKey)
  const nextElapsedMs = rawValue ? Number(rawValue) : Number.NaN

  if (Number.isFinite(nextElapsedMs) && nextElapsedMs > 0) {
    elapsedMs.value = nextElapsedMs
  }
}

function clearStoredElapsedMs() {
  if (!props.storageKey) {
    return
  }

  removeStorageValue(props.storageKey)
}

watch(() => props.partState, syncTimerState, { immediate: true })

onBeforeUnmount(() => {
  stopTimer()
})
</script>

<style scoped>
.ai-reasoning {
  margin-bottom: 16px;
  max-width: 78ch;
}

.ai-reasoning-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  cursor: pointer;
  text-align: left;
}

.btn-shine {
  display: inline-block;
  padding: 10px 0;
  color: var(--upan-reasoning-shine-highlight);
  background:
    linear-gradient(
      to right,
      var(--upan-reasoning-shine-base) 0,
      var(--upan-reasoning-shine-highlight) 10%,
      var(--upan-reasoning-shine-tail) 20%
    );
  background-size: 180px auto;
  background-position: 0;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: shine 3s infinite linear;
  animation-fill-mode: forwards;
  -webkit-text-size-adjust: none;
  font-weight: 600;
  font-size: 16px;
  line-height: 1.2;
  white-space: nowrap;
  font-family: Poppins, "Segoe UI", sans-serif;
}

.ai-reasoning-label {
  display: inline-block;
  padding: 10px 0;
  color: var(--upan-reasoning-label);
  font-weight: 600;
  font-size: 14px;
  line-height: 1.2;
  white-space: nowrap;
  font-family: Poppins, "Segoe UI", sans-serif;
}

.ai-reasoning-body {
  padding: 10px 4px 0;
}

.ai-reasoning-text {
  margin: 0;
  color: var(--upan-reasoning-text);
  line-height: 1.8;
  white-space: pre-wrap;
  font-family: inherit;
}

@keyframes shine {
  0% {
    background-position: 0;
  }

  100% {
    background-position: 180px;
  }
}

@media (max-width: 640px) {
  .ai-reasoning-toggle {
    min-height: 36px;
  }

  .btn-shine {
    font-size: 15px;
  }

  .ai-reasoning-label {
    font-size: 13px;
  }

  .ai-reasoning-body {
    padding-top: 2px;
  }
}
</style>
