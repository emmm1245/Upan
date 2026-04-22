<!-- 这个文件用于提供可复用的 AI 聊天壳组件，并负责编排消息线程、输入区与发送流程。 -->
<template>
  <section class="chat-panel">
    <n-alert v-if="localError" type="error" :show-icon="false">
      {{ localError }}
    </n-alert>

    <div class="workspace-shell">
      <div v-if="chat.status === 'streaming' || chat.status === 'submitted'" class="workspace-status">
        <n-tag size="small" type="warning">
          {{ chat.status === 'streaming' ? '回答中' : '提交中' }}
        </n-tag>
        <n-button secondary size="small" @click="handleStop">
          停止生成
        </n-button>
      </div>

      <AiThread
        ref="conversationRef"
        class="workspace-thread"
        :empty="chat.messages.length === 0"
        :empty-text="emptyText"
      >
        <AiMessageShell
          v-for="message in chat.messages"
          :key="message.id"
          :role="message.role === 'assistant' ? 'assistant' : 'user'"
          :title="message.role === 'assistant' ? assistantTitle : userTitle"
          :variant="message.role === 'assistant' ? 'document' : 'bubble'"
        >
          <AiMessageParts
            :chat-id="props.chatId"
            :message="message"
            :streaming="isStreamingAssistantMessage(message)"
            :assistant-empty-text="assistantEmptyText"
            :tool-display-names="toolDisplayNames"
          />
        </AiMessageShell>
      </AiThread>

      <AiComposer
        class="workspace-input"
        v-model="inputValue"
        :disabled="disabled"
        :can-submit="canSubmit"
        :placeholder="inputPlaceholder"
        @submit="handleSubmit"
        @paste="handlePaste"
      >
        <template #attachments>
          <AiComposerAttachments
            :items="attachmentItems"
            :show-trigger="canUseFileInput"
            :trigger-tooltip="attachmentTriggerTooltip"
            :disabled="disabled"
            @remove="removePendingFile"
            @trigger="handlePickFiles"
          />
        </template>

        <template #secondary>
          <slot name="input-secondary"></slot>
        </template>

        <template #footer>
          <input
            v-if="canUseFileInput"
            ref="fileInputRef"
            type="file"
            :accept="acceptedFileTypes"
            multiple
            class="hidden-input"
            @change="handleFilesChange"
          >
        </template>
      </AiComposer>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { DefaultChatTransport, UIMessage } from 'ai'
import { Chat as VueChat } from '@ai-sdk/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { NAlert, NButton, NTag } from 'naive-ui'

import AiComposer from './AiComposer.vue'
import AiComposerAttachments from './AiComposerAttachments.vue'
import AiMessageParts from './AiMessageParts.vue'
import AiMessageShell from './AiMessageShell.vue'
import AiThread from './AiThread.vue'
import type { AIFileUploader, AIImageUploader } from './types'
import { useAiAttachmentQueue } from './useAiAttachmentQueue'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'

const props = withDefaults(defineProps<{
  chatInstance?: VueChat<UIMessage>
  chatId: string
  initialMessages: UIMessage[]
  transport: DefaultChatTransport<UIMessage>
  disabled?: boolean
  disabledReason?: string
  supportsVision?: boolean
  uploadImage?: AIImageUploader
  uploadFile?: AIFileUploader
  draftStorageKey?: string
  emptyText?: string
  inputPlaceholder?: string
  assistantTitle?: string
  userTitle?: string
  assistantEmptyText?: string
  toolDisplayNames?: Record<string, string>
  acceptedFileTypes?: string
  attachmentTriggerTooltip?: string
}>(), {
  chatInstance: undefined,
  disabled: false,
  disabledReason: '',
  supportsVision: false,
  uploadImage: undefined,
  uploadFile: undefined,
  draftStorageKey: '',
  emptyText: '请输入您的问题。',
  inputPlaceholder: 'Ctrl+Enter发送。',
  assistantTitle: '',
  userTitle: '',
  assistantEmptyText: '正在组织回答~',
  toolDisplayNames: () => ({}),
  acceptedFileTypes: 'image/*',
  attachmentTriggerTooltip: '添加图片',
})

const emit = defineEmits<{
  persisted: []
}>()

const inputValue = ref(readDraftValue())
const localError = ref(props.disabledReason)
const conversationRef = ref<InstanceType<typeof AiThread> | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const {
  pendingFiles,
  uploadingFiles,
  attachmentItems,
  addPendingFiles,
  removePendingFile: removeAttachment,
  clearPendingFiles: clearAttachments,
  revokePendingPreviewUrls,
  buildUploadedFileParts,
} = useAiAttachmentQueue({
  uploadFile: props.uploadFile,
  uploadImage: props.uploadImage,
})

const chat = props.chatInstance ?? new VueChat({
  id: props.chatId,
  messages: props.initialMessages,
  transport: props.transport,
  onError: (error) => {
    localError.value = error instanceof Error ? error.message : '助手响应失败。'
    emit('persisted')
  },
  onFinish: () => {
    localError.value = ''
    emit('persisted')
  },
})

const canUseFileInput = computed(() => Boolean(props.uploadFile || (props.supportsVision && props.uploadImage)))
const disabled = computed(() => Boolean(props.disabled) || uploadingFiles.value || chat.status === 'streaming')
const canSubmit = computed(() => {
  const uploadedFileCount = pendingFiles.value.filter((item) => item.uploadedUrl && !item.errorMessage).length
  return inputValue.value.trim().length > 0 || uploadedFileCount > 0
})

watch(() => props.disabledReason, (value) => {
  localError.value = value
}, { immediate: true })

watch(() => chat.error, (value) => {
  if (!value) {
    return
  }

  localError.value = value.message
}, { immediate: true })

watch(inputValue, (value) => {
  if (!props.draftStorageKey) {
    return
  }

  if (!value.trim()) {
    removeStorageValue(props.draftStorageKey)
    return
  }

  writeStorageValue(props.draftStorageKey, value)
}, { immediate: true })

watch(
  () => ({ messages: chat.messages.length, status: chat.status }),
  async ({ messages, status }, { messages: oldMessages }) => {
    await nextTick()

    if (messages !== oldMessages) {
      conversationRef.value?.scrollToBottom(oldMessages === 0 ? 'auto' : 'smooth')
    } else if (status === 'streaming' || status === 'submitted') {
      conversationRef.value?.scrollToBottom(status === 'submitted' ? 'smooth' : 'auto')
    }
  },
  { immediate: false },
)

onBeforeUnmount(() => {
  revokePendingPreviewUrls()
})

async function handleSubmit() {
  if (props.disabled || !canSubmit.value) {
    if (props.disabledReason) {
      localError.value = props.disabledReason
    }
    return
  }

  try {
    localError.value = ''
    const files = buildUploadedFileParts()
    const text = inputValue.value.trim()

    if (pendingFiles.value.some((item) => item.uploading)) {
      throw new Error('附件仍在上传中，请稍后再发送。')
    }

    if (pendingFiles.value.some((item) => item.errorMessage)) {
      throw new Error('有附件上传失败，请移除失败项后再发送。')
    }

    inputValue.value = ''

    if (props.draftStorageKey) {
      removeStorageValue(props.draftStorageKey)
    }

    clearPendingFiles()

    if (files && text) {
      await chat.sendMessage({ text, files })
    } else if (files) {
      await chat.sendMessage({ files })
    } else {
      await chat.sendMessage({ text })
    }
  } catch (error) {
    localError.value = error instanceof Error ? error.message : '发送失败，请稍后重试。'
  }
}

async function handleStop() {
  await chat.stop()
}

function handlePickFiles() {
  fileInputRef.value?.click()
}

function handleFilesChange(event: Event) {
  const target = event.target as HTMLInputElement | null

  if (!target?.files) {
    return
  }

  void addPendingFiles(Array.from(target.files))
}

function removePendingFile(id: string) {
  removeAttachment(id)
}

function clearPendingFiles() {
  clearAttachments()

  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

function handlePaste(event: ClipboardEvent) {
  if (!canUseFileInput.value) {
    return
  }

  const files = Array.from(event.clipboardData?.items ?? [])
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file instanceof File)

  if (files.length === 0) {
    return
  }

  event.preventDefault()
  void addPendingFiles(files)
}

function isStreamingAssistantMessage(message: UIMessage) {
  if (message.role !== 'assistant') {
    return false
  }

  if (chat.status !== 'streaming' && chat.status !== 'submitted') {
    return false
  }

  const assistantMessages = chat.messages.filter((item) => item.role === 'assistant')
  const lastAssistantMessage = assistantMessages[assistantMessages.length - 1]

  return lastAssistantMessage?.id === message.id
}

function readDraftValue() {
  if (!props.draftStorageKey) {
    return ''
  }

  return readStorageValue(props.draftStorageKey) ?? ''
}
</script>

<style scoped>
.chat-panel {
  min-height: 0;
  height: 100%;
}

.workspace-shell {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 14px;
  height: 100%;
  min-height: 0;
}

.workspace-status {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-content: flex-end;
  padding: 0 4px;
}

.workspace-thread {
  min-height: 0;
  height: 100%;
  padding-bottom: 116px;
}

.workspace-input {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
}

.hidden-input {
  display: none;
}

@media (max-width: 960px) {
  .workspace-status {
    justify-content: flex-start;
  }
}
</style>
