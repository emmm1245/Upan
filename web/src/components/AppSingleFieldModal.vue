<!-- 这个文件用于提供一个可复用的单输入框确认弹窗组件。 -->
<template>
  <n-modal
    :show="show"
    preset="card"
    :title="title"
    class="modal-card"
    :style="{ width: `min(${width}px, calc(100vw - 32px))` }"
    @update:show="handleShowChange"
  >
    <div class="modal-body">
      <n-input
        :value="value"
        :placeholder="placeholder"
        :type="inputType"
        @update:value="handleValueChange"
        @keyup.enter="emit('confirm')"
      />
    </div>

    <template #action>
      <div class="modal-actions">
        <n-button @click="emit('update:show', false)">
          {{ cancelText }}
        </n-button>
        <n-button type="primary" :loading="loading" @click="emit('confirm')">
          {{ confirmText }}
        </n-button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { NButton, NInput, NModal } from 'naive-ui'

withDefaults(defineProps<{
  show: boolean
  title: string
  value: string
  placeholder?: string
  confirmText?: string
  cancelText?: string
  loading?: boolean
  inputType?: 'text' | 'textarea' | 'password'
  width?: number
}>(), {
  placeholder: '',
  confirmText: '保存',
  cancelText: '取消',
  loading: false,
  inputType: 'text',
  width: 520,
})

const emit = defineEmits<{
  'update:show': [value: boolean]
  'update:value': [value: string]
  confirm: []
}>()

function handleShowChange(value: boolean) {
  emit('update:show', value)
}

function handleValueChange(value: string) {
  emit('update:value', value)
}
</script>

<style scoped>
.modal-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
</style>
