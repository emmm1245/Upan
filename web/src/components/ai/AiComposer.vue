<!-- 这个文件用于承载紧凑型 AI 输入器骨架，并保留多行输入与快捷提交能力。 -->
<template>
  <div class="ai-prompt-input" @paste.capture="handlePaste">
    <div class="ai-prompt-input-bar">
      <div class="ai-prompt-input-leading">
        <slot name="attachments"></slot>
      </div>

      <textarea
        ref="textareaRef"
        class="ai-prompt-input-field"
        :value="modelValue"
        :disabled="disabled"
        :placeholder="placeholder"
        rows="1"
        @input="handleInput"
        @keydown="handleKeydown"
      ></textarea>

      <div class="ai-prompt-input-trailing">
        <slot name="secondary"></slot>

        <slot name="actions">
          <button
            type="button"
            class="ai-prompt-input-send"
            :disabled="resolvedActionDisabled"
            :aria-label="resolvedActionLabel"
            @click="handleActionClick"
          >
            <span class="ai-prompt-input-send-icon" aria-hidden="true" v-html="resolvedActionIcon"></span>
            <span class="ai-prompt-input-send-text">{{ resolvedActionLabel }}</span>
          </button>
        </slot>
      </div>
    </div>

    <slot name="footer"></slot>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import sendIcon from '../../assets/Send.svg?raw'
import stopIcon from '../../assets/PlayerStop.svg?raw'

const props = withDefaults(defineProps<{
  modelValue: string
  disabled?: boolean
  canSubmit?: boolean
  placeholder?: string
  submitLabel?: string
  stopLabel?: string
  submitOnEnter?: boolean
  submitOnCtrlEnter?: boolean
  capturePaste?: boolean
  stopMode?: boolean
}>(), {
  disabled: false,
  canSubmit: false,
  placeholder: '',
  submitLabel: '发送',
  stopLabel: '停止生成',
  submitOnEnter: false,
  submitOnCtrlEnter: true,
  capturePaste: true,
  stopMode: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: []
  stop: []
  paste: [event: ClipboardEvent]
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const resolvedActionLabel = computed(() => (props.stopMode ? props.stopLabel : props.submitLabel))
const resolvedActionIcon = computed(() => (props.stopMode ? stopIcon : sendIcon))
const resolvedActionDisabled = computed(() => {
  if (props.stopMode) {
    return props.disabled
  }

  return props.disabled || !props.canSubmit
})

onMounted(() => {
  void syncTextareaHeight()
})

watch(() => props.modelValue, () => {
  void syncTextareaHeight()
})

function handlePaste(event: ClipboardEvent) {
  if (!props.capturePaste) {
    return
  }

  emit('paste', event)
}

function handleInput(event: Event) {
  const target = event.target as HTMLTextAreaElement | null
  syncTextareaHeight(target)
  emit('update:modelValue', target?.value ?? '')
}

function handleActionClick() {
  if (props.stopMode) {
    emit('stop')
    return
  }

  emit('submit')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter') {
    return
  }

  if (event.isComposing) {
    return
  }

  if (props.submitOnCtrlEnter && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
    event.preventDefault()
    if (props.stopMode) {
      emit('stop')
      return
    }

    emit('submit')
    return
  }

  if (props.stopMode) {
    return
  }

  if (!props.submitOnEnter) {
    return
  }

  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
    return
  }

  event.preventDefault()
  emit('submit')
}

async function syncTextareaHeight(target?: HTMLTextAreaElement | null) {
  await nextTick()

  const element = target ?? textareaRef.value

  if (!element) {
    return
  }

  element.style.height = '24px'
  element.style.height = `${Math.min(element.scrollHeight, 140)}px`
}
</script>

<style scoped>
.ai-prompt-input {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid var(--upan-ai-input-border);
  border-radius: 22px;
  background: var(--upan-ai-input-bg);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  box-shadow: var(--upan-ai-input-shadow);
}

.ai-prompt-input:focus-within {
  border-color: var(--upan-ai-input-focus-border);
  box-shadow: var(--upan-ai-input-focus-shadow);
}

.ai-prompt-input-bar {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 10px;
}

.ai-prompt-input-leading,
.ai-prompt-input-trailing {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.ai-prompt-input-field {
  flex: 1;
  min-width: 0;
  max-height: 140px;
  min-height: 24px;
  padding: 6px 2px;
  border: none;
  background: transparent;
  color: var(--upan-page-text);
  font: inherit;
  line-height: 1.5;
  resize: none;
  outline: none;
}

.ai-prompt-input-field::placeholder {
  color: var(--upan-soft-text);
}

.ai-prompt-input-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--upan-ai-input-border);
  border-radius: 999px;
  background: var(--upan-ai-send-bg);
  color: var(--upan-ai-send-color);
  cursor: pointer;
  transition: color 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}

.ai-prompt-input-send:hover:not(:disabled) {
  color: var(--upan-ai-send-color-hover);
  border-color: var(--upan-ai-input-focus-border);
  background: var(--upan-ai-send-bg-hover);
}

.ai-prompt-input-send:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.ai-prompt-input-send-icon {
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ai-prompt-input-send-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}

.ai-prompt-input-send-text {
  display: none;
}

@media (max-width: 960px) {
  .ai-prompt-input-bar {
    align-items: flex-end;
  }
}
</style>
