// 这个文件用于定义 AI 通用组件共享的轻量类型。
export type AIAttachmentStatus = 'uploading' | 'ready' | 'error'

export type AIAttachmentItem = {
  id: string
  name: string
  previewUrl: string
  mediaType: string
  status: AIAttachmentStatus
  errorMessage?: string
}

export type AIModelOption = {
  value: string
  label: string
  provider?: string
  description?: string
  supportsVision?: boolean
  disabled?: boolean
  disabledReason?: string
}

export type AISessionOption = {
  value: string
  label: string
  disabled?: boolean
  deletable?: boolean
}

export type AIUploadedFile = {
  fileName?: string
  mediaType?: string
  url: string
}

export type AIImageUploader = (file: File) => Promise<AIUploadedFile>
export type AIFileUploader = (file: File) => Promise<AIUploadedFile>
