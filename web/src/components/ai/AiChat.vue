<!-- 这个文件用于提供可复用的 AI 聊天壳组件，并负责编排消息线程、输入区与发送流程。 -->
<template>
  <section class="chat-panel">
    <n-alert v-if="localError" type="error" :show-icon="false">
      {{ localError }}
    </n-alert>

    <div class="workspace-shell">
      <slot v-if="!visibleMessages.length && $slots.welcome" name="welcome" :set-draft="(text: string) => inputValue = text" />
      <AiThread
        v-else
        ref="conversationRef"
        class="workspace-thread"
        :class="{ 'workspace-thread--no-composer': !showComposer }"
        :empty="visibleMessages.length === 0"
        :empty-text="emptyText"
        @near-bottom-change="handleNearBottomChange"
      >
        <AiMessageShell
          v-for="message in visibleMessages"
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
            :auto-collapse-intermediate-parts="autoCollapseIntermediateParts"
            :is-presentation-part="isPresentationPart"
          />
          <slot
            v-if="message.role === 'assistant'"
            name="assistant-results"
            :message="message"
            :streaming="isStreamingAssistantMessage(message)"
            :send="sendReply"
            :busy="disabled || chat.status === 'streaming' || chat.status === 'submitted'"
          />
        </AiMessageShell>
      </AiThread>

      <div v-if="showComposer" class="workspace-controls">
        <button
          v-if="showScrollToBottomButton"
          type="button"
          class="scroll-to-bottom-button"
          aria-label="回到底部"
          @click="handleScrollToBottom"
        >
          <span class="scroll-to-bottom-icon" aria-hidden="true" v-html="arrowDownIcon"></span>
        </button>

        <slot name="composer-toolbar"></slot>

        <AiComposer
          class="workspace-input"
          v-model="inputValue"
          :disabled="disabled"
          :can-submit="canSubmit"
          :stop-mode="chat.status === 'streaming' || chat.status === 'submitted'"
          :placeholder="inputPlaceholder"
          @submit="handleSubmit"
          @stop="handleStop"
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
            <slot name="input-leading" />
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
    </div>
  </section>
</template>

<script setup lang="ts">
import type { DefaultChatTransport, UIMessage } from 'ai'
import { Chat as VueChat } from '@ai-sdk/vue'
import { computed, nextTick, onBeforeUnmount, ref, unref, watch } from 'vue'
import { NAlert } from 'naive-ui'
import arrowDownIcon from '../../assets/ArrowDown.svg?raw'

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
  uploadImage?: AIImageUploader
  uploadFile?: AIFileUploader
  draftStorageKey?: string
  emptyText?: string
  inputPlaceholder?: string
  assistantTitle?: string
  userTitle?: string
  assistantEmptyText?: string
  toolDisplayNames?: Record<string, string>
  autoCollapseIntermediateParts?: boolean
  isPresentationPart?: (part: UIMessage['parts'][number]) => boolean
  autoScroll?: boolean
  acceptedFileTypes?: string
  attachmentTriggerTooltip?: string
  hiddenMessageIds?: string[]
  showComposer?: boolean
  stopRequest?: () => Promise<void> | void
}>(), {
  chatInstance: undefined,
  disabled: false,
  disabledReason: '',
  uploadImage: undefined,
  uploadFile: undefined,
  draftStorageKey: '',
  emptyText: '请输入您的问题~',
  inputPlaceholder: 'Ctrl+Enter发送',
  assistantTitle: '',
  userTitle: '',
  assistantEmptyText: '正在组织回答~',
  toolDisplayNames: () => ({}),
  autoCollapseIntermediateParts: false,
  autoScroll: false,
  acceptedFileTypes: 'image/*',
  attachmentTriggerTooltip: '添加图片',
  hiddenMessageIds: () => [],
  showComposer: true,
  stopRequest: undefined,
})

const emit = defineEmits<{
  requestStart: [request: Promise<void>]
  persisted: []
}>()

const inputValue = ref(readDraftValue())
const localError = ref(props.disabledReason)
const conversationRef = ref<InstanceType<typeof AiThread> | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const shouldStickToBottom = ref(true)
const nearBottom = ref(true)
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

const canUseFileInput = computed(() => Boolean(props.uploadFile || props.uploadImage))
const disabled = computed(() => Boolean(props.disabled) || uploadingFiles.value)
const hiddenMessageIdSet = computed(() => new Set(props.hiddenMessageIds))
const visibleMessages = computed(() => chat.messages.filter((message) => !hiddenMessageIdSet.value.has(message.id)))
const canSubmit = computed(() => {
  const uploadedFileCount = pendingFiles.value.filter((item) => item.uploadedUrl && !item.errorMessage).length
  return inputValue.value.trim().length > 0 || uploadedFileCount > 0
})
const showScrollToBottomButton = computed(() => visibleMessages.value.length > 0 && !nearBottom.value)
let typewriterScrollFrameId: number | null = null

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
  () => ({
    messages: chat.messages.length,
    status: chat.status,
    streamingTextLength: readStreamingAssistantTextLength(),
  }),
  async ({ messages, status }, { messages: oldMessages }) => {
    await nextTick()

    conversationRef.value?.syncScrollState()

    if (!props.autoScroll) {
      shouldStickToBottom.value = readIsNearBottom()
      return
    }

    const isNearBottom = readIsNearBottom()

    if (messages !== oldMessages) {
      if (oldMessages === 0 || shouldStickToBottom.value || isNearBottom) {
        conversationRef.value?.scrollToBottom(oldMessages === 0 ? 'auto' : 'smooth')
      }
    } else if (status === 'streaming' || status === 'submitted') {
      if (shouldStickToBottom.value || isNearBottom) {
        conversationRef.value?.scrollToBottom(status === 'submitted' ? 'smooth' : 'auto')
      }
    }

    shouldStickToBottom.value = readIsNearBottom()
  },
  { immediate: false },
)

onBeforeUnmount(() => {
  stopTypewriterScrollLoop()
  revokePendingPreviewUrls()
})

watch(
  () => ({ status: chat.status, autoScroll: props.autoScroll }),
  ({ status, autoScroll }) => {
    if (autoScroll && (status === 'streaming' || status === 'submitted')) {
      startTypewriterScrollLoop()
      return
    }

    stopTypewriterScrollLoop()
  },
  { immediate: true },
)

// 卡片回复不带走输入框的草稿和待发送附件。
async function sendReply(text: string) {
  if (disabled.value || chat.status === 'streaming' || chat.status === 'submitted') return
  try {
    localError.value = ''
    shouldStickToBottom.value = props.autoScroll
    const request = chat.sendMessage({ text })
    emit('requestStart', request)
    await request
  } catch (error) {
    localError.value = error instanceof Error ? error.message : '发送失败，请稍后重试。'
  }
}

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
    shouldStickToBottom.value = props.autoScroll

    if (props.draftStorageKey) {
      removeStorageValue(props.draftStorageKey)
    }

    clearPendingFiles()

    const request = files && text
      ? chat.sendMessage({ text, files })
      : files
        ? chat.sendMessage({ files })
        : chat.sendMessage({ text })

    emit('requestStart', request)
    await request
  } catch (error) {
    localError.value = error instanceof Error ? error.message : '发送失败，请稍后重试。'
  }
}

async function handleStop() {
  await Promise.allSettled([
    Promise.resolve(props.stopRequest?.()),
    chat.stop(),
  ])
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

  const lastMessage = chat.messages[chat.messages.length - 1]

  return lastMessage?.role === 'assistant' && lastMessage.id === message.id
}

function readStreamingAssistantTextLength() {
  if (chat.status !== 'streaming' && chat.status !== 'submitted') {
    return 0
  }

  const lastMessage = chat.messages[chat.messages.length - 1]

  if (lastMessage?.role !== 'assistant') {
    return 0
  }

  return lastMessage.parts
    .filter((part): part is Extract<UIMessage['parts'][number], { type: 'text' }> => part.type === 'text')
    .reduce((total, part) => total + part.text.length, 0)
}

function readDraftValue() {
  if (!props.draftStorageKey) {
    return ''
  }

  return readStorageValue(props.draftStorageKey) ?? ''
}

function readIsNearBottom() {
  const exposedValue = conversationRef.value?.isNearBottom
  return exposedValue == null ? true : Boolean(unref(exposedValue))
}

function handleNearBottomChange(value: boolean) {
  nearBottom.value = value
  shouldStickToBottom.value = value
}

function handleScrollToBottom() {
  shouldStickToBottom.value = true
  nearBottom.value = true
  conversationRef.value?.scrollToBottom('smooth')
}

function startTypewriterScrollLoop() {
  if (typewriterScrollFrameId !== null) {
    return
  }

  typewriterScrollFrameId = window.requestAnimationFrame(syncTypewriterScroll)
}

function syncTypewriterScroll() {
  typewriterScrollFrameId = null

  if (!props.autoScroll || (chat.status !== 'streaming' && chat.status !== 'submitted')) {
    return
  }

  if (shouldStickToBottom.value || readIsNearBottom()) {
    conversationRef.value?.scrollToBottom('auto')
  }

  startTypewriterScrollLoop()
}

function stopTypewriterScrollLoop() {
  if (typewriterScrollFrameId === null) {
    return
  }

  window.cancelAnimationFrame(typewriterScrollFrameId)
  typewriterScrollFrameId = null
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
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  min-height: 0;
}

.workspace-thread {
  min-height: 0;
  height: 100%;
  padding-bottom: 116px;
}

.workspace-thread--no-composer {
  padding-bottom: 0;
}

.workspace-controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}

.workspace-input {
  width: 100%;
  min-height: 0;
  pointer-events: auto;
}

.scroll-to-bottom-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-right: 12px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--upan-ai-conversation-border) 78%, #ffffff 22%);
  border-radius: 999px;
  background: color-mix(in srgb, var(--upan-ai-conversation-bg) 88%, #ffffff 12%);
  color: var(--upan-strong-text);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.12);
  backdrop-filter: blur(8px);
  cursor: pointer;
  pointer-events: auto;
  transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
}

.scroll-to-bottom-button:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 28px rgba(15, 23, 42, 0.16);
}

.scroll-to-bottom-button:focus-visible {
  outline: 2px solid var(--upan-primary, #2563eb);
  outline-offset: 2px;
}

.scroll-to-bottom-icon {
  display: inline-flex;
  width: 18px;
  height: 18px;
  align-items: center;
  justify-content: center;
}

.scroll-to-bottom-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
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
