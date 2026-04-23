// 这个文件用于统一导出 AI 通用组件与共享类型。
// 业务优先使用这一层统一入口，不直接绑定具体文件路径。
export { default as AiChat } from './AiChat.vue'
export { default as AiContextMeter } from './AiContextMeter.vue'
export { default as AiModelSelector } from './AiModelSelector.vue'
export { default as AiSessionMenu } from './AiSessionMenu.vue'
export { default as AiSessionStatus } from './AiSessionStatus.vue'

export type { AIAttachmentItem, AIAttachmentStatus, AIFileUploader, AIImageUploader, AIModelOption, AISessionOption, AIUploadedFile } from './types'

// 下列导出主要服务于 AI 模块内部拼装；新增业务接入前，优先评估是否应继续复用 AiChat。
export { default as AiComposer } from './AiComposer.vue'
export { default as AiComposerAttachments } from './AiComposerAttachments.vue'
export { default as AiMessageParts } from './AiMessageParts.vue'
export { default as AiMessageShell } from './AiMessageShell.vue'
export { default as AiReasoningPart } from './AiReasoningPart.vue'
export { default as AiTextPart } from './AiTextPart.vue'
export { default as AiThread } from './AiThread.vue'
