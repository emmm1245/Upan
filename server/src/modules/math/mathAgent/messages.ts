// 这个文件用于转换数学解题助手的持久化消息、用户输入和模型消息。
import { convertToModelMessages, type ImagePart, type ModelMessage, type TextPart, type UIMessage } from 'ai'

import {
  createMathSolverAttachment,
  createMathSolverMessage,
  listMathSolverAttachmentsBySessionId,
  listMathSolverMessages,
  type MathSolverAttachmentRecord,
} from '../solver-repository'
import type { MathSolverChatInput } from '../solver-validation'
import {
  buildMathAgentPublicAttachmentUrl,
  messageHasMathAgentFilePart,
  persistMathAgentImageAttachment,
  readMathAgentImagePart,
} from './attachments'

export function listMathAgentStoredUiMessages(sessionId: string): UIMessage[] {
  return listMathSolverMessages(sessionId).map((message) => ({
    id: message.id,
    role: message.role,
    parts: message.parts as UIMessage['parts'],
  }))
}

export async function convertMathAgentMessagesToModelMessages(sessionId: string, messages: UIMessage[]) {
  const attachmentMap = buildAttachmentMap(sessionId)
  const modelMessages: ModelMessage[] = []

  for (const message of messages) {
    if (messageHasMathAgentFilePart(message)) {
      const converted = convertMathAgentUserMessageToModelMessage(message, attachmentMap)

      if (converted) {
        modelMessages.push(converted)
      }
      continue
    }

    const converted = await convertToModelMessages([message], {
      ignoreIncompleteToolCalls: true,
    })

    modelMessages.push(...converted)
  }

  return modelMessages
}

export function persistMathAgentIncomingUserMessage(
  sessionId: string,
  message: MathSolverChatInput['message'],
) {
  const createdAt = new Date().toISOString()
  const storedParts: Array<Record<string, unknown>> = []
  const pendingAttachments: Array<{
    id: string
    fileName: string
    mimeType: string
    filePath: string
    fileSize: number
  }> = []

  message.parts.forEach((part, index) => {
    if (part.type === 'text') {
      storedParts.push({
        type: 'text',
        text: part.text,
      })
      return
    }

    if (!part.mediaType.startsWith('image/')) {
      throw new Error('解题助手当前只支持图片附件。')
    }

    const persistedAttachment = persistMathAgentImageAttachment(part)
    pendingAttachments.push({
      id: `${message.id}-${index + 1}`,
      fileName: persistedAttachment.fileName,
      mimeType: part.mediaType,
      filePath: persistedAttachment.filePath,
      fileSize: persistedAttachment.fileSize,
    })
    storedParts.push({
      type: 'file',
      mediaType: part.mediaType,
      filename: persistedAttachment.fileName,
      url: buildMathAgentPublicAttachmentUrl(persistedAttachment.filePath),
    })
  })

  createMathSolverMessage({
    id: message.id,
    sessionId,
    role: 'user',
    parts: storedParts,
    status: 'done',
    createdAt,
    updatedAt: createdAt,
  })

  pendingAttachments.forEach((attachment) => {
    createMathSolverAttachment({
      id: attachment.id,
      sessionId,
      messageId: message.id,
      type: 'image',
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      filePath: attachment.filePath,
      fileSize: attachment.fileSize,
      createdAt,
    })
  })

  return {
    id: message.id,
    role: 'user',
    parts: storedParts as UIMessage['parts'],
  } satisfies UIMessage
}

function buildAttachmentMap(sessionId: string) {
  const attachmentMap = new Map<string, MathSolverAttachmentRecord[]>()

  for (const attachment of listMathSolverAttachmentsBySessionId(sessionId)) {
    const current = attachmentMap.get(attachment.messageId) ?? []
    current.push(attachment)
    attachmentMap.set(attachment.messageId, current)
  }

  return attachmentMap
}

function convertMathAgentUserMessageToModelMessage(
  message: UIMessage,
  attachmentMap: Map<string, MathSolverAttachmentRecord[]>,
): ModelMessage | null {
  const currentAttachments = [...(attachmentMap.get(message.id) ?? [])]
  const content: Array<TextPart | ImagePart> = []

  for (const part of message.parts) {
    if (part.type === 'text' && part.text.trim()) {
      content.push({
        type: 'text',
        text: part.text,
      })
      continue
    }

    if (part.type === 'file') {
      const attachment = currentAttachments.shift()

      if (!attachment) {
        continue
      }

      const imagePart = readMathAgentImagePart(attachment)

      if (imagePart) {
        content.push(imagePart)
      }
    }
  }

  return content.length > 0
    ? {
        role: 'user',
        content,
      }
    : null
}
