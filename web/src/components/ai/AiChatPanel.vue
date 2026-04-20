<!-- 这个文件用于提供可复用的 AI 聊天面板，统一处理消息流、草稿和附件发送。 -->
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

      <AiConversation
        ref="conversationRef"
        class="workspace-thread"
        :empty="chat.messages.length === 0"
        :empty-text="emptyText"
      >
        <AiMessage
          v-for="message in chat.messages"
          :key="message.id"
          :role="message.role === 'assistant' ? 'assistant' : 'user'"
          :title="message.role === 'assistant' ? assistantTitle : userTitle"
          :variant="message.role === 'assistant' ? 'document' : 'bubble'"
        >
          <div v-if="message.role === 'assistant'" class="assistant-body">
            <template v-if="message.parts.length > 0">
              <template v-for="(part, index) in message.parts" :key="`${message.id}-part-${index}`">
                <div v-if="part.type === 'step-start'" class="assistant-step-start">
                  <span class="assistant-step-line" />
                </div>

                <AiReasoning
                  v-else-if="part.type === 'reasoning' && part.text.trim()"
                  :content="part.text"
                  :part-state="part.state"
                  :streaming="isStreamingAssistantMessage(message)"
                  :storage-key="`upan.ai.reasoning.${props.chatId}.${message.id}.${index}`"
                />

                <div v-else-if="part.type === 'text'" class="assistant-text-block">
                  <AiResponse
                    :content="part.text"
                    :streaming="isStreamingAssistantMessage(message)"
                    :empty-text="assistantEmptyText"
                  />
                </div>

                <div v-else-if="isRenderableToolPart(part)" class="assistant-tool-block">
                  <p class="assistant-tool-text">{{ getToolPartSummary(part) }}</p>
                </div>
              </template>
            </template>
            <AiResponse
              v-else
              content=""
              :empty-text="assistantEmptyText"
            />
          </div>

          <div v-else class="user-body">
            <p v-if="getUserText(message)" class="user-text">{{ getUserText(message) }}</p>

            <div v-if="getUserImages(message).length > 0" class="user-image-list">
              <img
                v-for="image in getUserImages(message)"
                :key="`${message.id}-${image.url}`"
                :src="image.url"
                :alt="image.filename || '用户上传图片'"
                class="user-image"
              >
            </div>

            <div v-if="getUserFiles(message).length > 0" class="user-file-list">
              <div
                v-for="file in getUserFiles(message)"
                :key="`${message.id}-${file.url}`"
                class="user-file-card"
              >
                <strong class="user-file-name">{{ file.filename || '附件' }}</strong>
                <span class="user-file-type">{{ file.mediaType }}</span>
              </div>
            </div>
          </div>
        </AiMessage>
      </AiConversation>

      <AiPromptInput
        class="workspace-input"
        v-model="inputValue"
        :disabled="disabled"
        :can-submit="canSubmit"
        :placeholder="inputPlaceholder"
        @submit="handleSubmit"
        @paste="handlePaste"
      >
        <template #attachments>
          <AiAttachmentTray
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
      </AiPromptInput>

    </div>
  </section>
</template>

<script setup lang="ts">
import type { DefaultChatTransport, FileUIPart, UIMessage } from 'ai'
import { Chat as VueChat } from '@ai-sdk/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { NAlert, NButton, NTag } from 'naive-ui'

import AiAttachmentTray from './AiAttachmentTray.vue'
import AiConversation from './AiConversation.vue'
import AiMessage from './AiMessage.vue'
import AiPromptInput from './AiPromptInput.vue'
import AiReasoning from './AiReasoning.vue'
import AiResponse from './AiResponse.vue'
import { readToolStatusSummary } from './tool-display'
import type { AIAttachmentItem, AIFileUploader, AIImageUploader } from './types'
import { readStorageValue, removeStorageValue, writeStorageValue } from '../../app/utils/storage'

type PendingAttachment = {
  id: string
  name: string
  previewUrl: string
  uploadedUrl: string
  mediaType: string
  uploading: boolean
  errorMessage: string
}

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
const conversationRef = ref<InstanceType<typeof AiConversation> | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const pendingFiles = ref<PendingAttachment[]>([])
const uploadingFiles = ref(false)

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
const attachmentItems = computed<AIAttachmentItem[]>(() =>
  pendingFiles.value.map((item) => ({
    id: item.id,
    name: item.name,
    previewUrl: item.previewUrl,
    mediaType: item.mediaType,
    status: item.errorMessage ? 'error' : item.uploading ? 'uploading' : 'ready',
    errorMessage: item.errorMessage || undefined,
  })),
)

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
  const index = pendingFiles.value.findIndex((item) => item.id === id)

  if (index < 0) {
    return
  }

  URL.revokeObjectURL(pendingFiles.value[index]!.previewUrl)
  pendingFiles.value.splice(index, 1)
}

function clearPendingFiles() {
  revokePendingPreviewUrls()
  pendingFiles.value = []

  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

function revokePendingPreviewUrls() {
  pendingFiles.value.forEach((item) => {
    URL.revokeObjectURL(item.previewUrl)
  })
}

async function addPendingFiles(files: File[]) {
  const uploader = props.uploadFile ?? props.uploadImage

  if (!uploader || files.length === 0) {
    return
  }

  const nextFiles = props.uploadFile
    ? files
    : files.filter((file) => file.type.startsWith('image/'))

  if (nextFiles.length === 0) {
    return
  }

  uploadingFiles.value = true

  try {
    for (const file of nextFiles) {
      const pendingId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const previewUrl = URL.createObjectURL(file)
      const pendingItem: PendingAttachment = {
        id: pendingId,
        name: file.name || 'clipboard-image.png',
        previewUrl,
        uploadedUrl: '',
        mediaType: file.type || 'application/octet-stream',
        uploading: true,
        errorMessage: '',
      }

      pendingFiles.value = [...pendingFiles.value, pendingItem]

      try {
        const uploaded = await uploader(file)
        const index = pendingFiles.value.findIndex((item) => item.id === pendingId)

        if (index >= 0) {
          pendingFiles.value[index] = {
            ...pendingFiles.value[index]!,
            name: uploaded.fileName || pendingFiles.value[index]!.name,
            uploadedUrl: uploaded.url,
            mediaType: uploaded.mediaType || pendingFiles.value[index]!.mediaType,
            uploading: false,
            errorMessage: '',
          }
        }
      } catch (error) {
        const index = pendingFiles.value.findIndex((item) => item.id === pendingId)

        if (index >= 0) {
          pendingFiles.value[index] = {
            ...pendingFiles.value[index]!,
            uploading: false,
            errorMessage: error instanceof Error ? error.message : '上传附件失败。',
          }
        }
      }
    }
  } finally {
    uploadingFiles.value = pendingFiles.value.some((item) => item.uploading)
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

function buildUploadedFileParts() {
  const parts = pendingFiles.value
    .filter((item) => item.uploadedUrl && !item.errorMessage)
    .map<FileUIPart>((item) => ({
      type: 'file',
      mediaType: item.mediaType,
      filename: item.name,
      url: item.uploadedUrl,
    }))

  return parts.length > 0 ? parts : undefined
}

function getUserText(message: UIMessage) {
  return message.parts
    .filter((part): part is Extract<UIMessage['parts'][number], { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join('\n')
}

function getUserImages(message: UIMessage) {
  return message.parts.filter((part): part is FileUIPart => part.type === 'file' && part.mediaType.startsWith('image/'))
}

function getUserFiles(message: UIMessage) {
  return message.parts.filter((part): part is FileUIPart => part.type === 'file' && !part.mediaType.startsWith('image/'))
}

function isRenderableToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
}

function getToolPartSummary(part: UIMessage['parts'][number]) {
  if (!isRenderableToolPart(part)) {
    return ''
  }

  const state = 'state' in part && typeof part.state === 'string' ? part.state : ''
  const toolName = part.type === 'dynamic-tool'
    ? ('toolName' in part && typeof part.toolName === 'string' ? part.toolName : '')
    : part.type.slice('tool-'.length)

  return readToolStatusSummary({
    toolName,
    state,
    displayNames: props.toolDisplayNames,
  })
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

.user-text {
  margin: 0;
  color: inherit;
  line-height: 1.8;
  white-space: pre-wrap;
}

.assistant-body {
  color: inherit;
}

.assistant-text-block + .assistant-text-block {
  margin-top: 12px;
}

.assistant-step-start {
  display: flex;
  align-items: center;
  padding: 6px 0;
}

.assistant-step-line {
  width: 100%;
  height: 1px;
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.assistant-tool-block {
  padding: 8px 0;
}

.assistant-tool-text {
  display: inline-flex;
  align-items: center;
  margin: 0;
  padding: 4px 10px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  font-size: 13px;
  line-height: 1.5;
  color: color-mix(in srgb, currentColor 76%, transparent);
  letter-spacing: 0.01em;
}

.user-image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.user-file-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}

.user-file-card {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 120px;
  max-width: 220px;
  padding: 10px 12px;
  border: 1px solid var(--upan-user-bubble-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-user-bubble-bg) 92%, var(--n-body-color));
}

.user-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--upan-user-bubble-text);
}

.user-file-type {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--upan-user-bubble-role);
}

.user-image {
  width: 140px;
  height: 140px;
  border-radius: 18px;
  object-fit: cover;
  border: 1px solid var(--upan-user-bubble-border);
  background: color-mix(in srgb, var(--upan-user-bubble-bg) 92%, var(--n-body-color));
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
