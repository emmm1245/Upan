// 这个文件用于集中管理 AI 输入区的附件上传队列、预览地址和待发送文件 part。
import type { FileUIPart } from 'ai'
import { computed, ref } from 'vue'

import type { AIAttachmentItem, AIFileUploader, AIImageUploader } from './types'

type PendingAttachment = {
  id: string
  name: string
  previewUrl: string
  uploadedUrl: string
  mediaType: string
  uploading: boolean
  errorMessage: string
}

export function useAiAttachmentQueue(input: {
  uploadFile?: AIFileUploader
  uploadImage?: AIImageUploader
}) {
  const pendingFiles = ref<PendingAttachment[]>([])
  const uploadingFiles = ref(false)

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
  }

  function revokePendingPreviewUrls() {
    pendingFiles.value.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl)
    })
  }

  async function addPendingFiles(files: File[]) {
    const uploader = input.uploadFile ?? input.uploadImage

    if (!uploader || files.length === 0) {
      return
    }

    const nextFiles = input.uploadFile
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

  return {
    pendingFiles,
    uploadingFiles,
    attachmentItems,
    addPendingFiles,
    removePendingFile,
    clearPendingFiles,
    revokePendingPreviewUrls,
    buildUploadedFileParts,
  }
}
