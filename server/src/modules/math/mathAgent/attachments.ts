// 这个文件用于处理数学解题助手图片附件的路径、落盘引用和模型读取。
import fs from 'node:fs'
import path from 'node:path'

import type { ImagePart, UIMessage } from 'ai'

import { getRuntimePaths, resolveFlatUploadFilePath } from '../../../config/paths'
import type { MathSolverAttachmentRecord } from '../solver-repository'
import type { MathSolverChatInput } from '../solver-validation'

export const MATH_AGENT_UPLOAD_PUBLIC_PREFIX = '/assets/math-solver/uploads/'

export function persistMathAgentImageAttachment(part: Extract<MathSolverChatInput['message']['parts'][number], { type: 'file' }>) {
  const runtimePaths = getRuntimePaths()
  const relativeFilePath = normalizeMathAgentUploadedAssetPath(part.url)
  const absoluteFilePath = resolveFlatUploadFilePath(runtimePaths.mathSolverUploadsDir, relativeFilePath)

  if (!absoluteFilePath || !fs.existsSync(absoluteFilePath)) {
    throw new Error('图片附件不存在，无法继续提问。')
  }

  const stat = fs.statSync(absoluteFilePath)
  const fileName = part.filename || path.basename(relativeFilePath)

  return {
    fileName,
    filePath: relativeFilePath,
    fileSize: stat.size,
  }
}

export function buildMathAgentPublicAttachmentUrl(relativePath: string) {
  return `${MATH_AGENT_UPLOAD_PUBLIC_PREFIX}${relativePath.replace(/^\/+/, '')}`
}

export function readMathAgentImagePart(attachment: MathSolverAttachmentRecord): ImagePart | null {
  const absolutePath = resolveFlatUploadFilePath(getRuntimePaths().mathSolverUploadsDir, attachment.filePath)

  if (!absolutePath || !fs.existsSync(absolutePath)) {
    return null
  }

  return {
    type: 'image',
    image: fs.readFileSync(absolutePath),
    mediaType: attachment.mimeType,
  }
}

export function removeMathAgentSessionUploadedFiles(attachments: MathSolverAttachmentRecord[]) {
  const runtimePaths = getRuntimePaths()

  for (const attachment of attachments) {
    const absolutePath = resolveFlatUploadFilePath(runtimePaths.mathSolverUploadsDir, attachment.filePath)

    if (absolutePath && fs.existsSync(absolutePath)) {
      fs.rmSync(absolutePath, { force: true })
    }
  }
}

export function messageHasMathAgentFilePart(message: UIMessage) {
  return message.role === 'user' && message.parts.some((part) => part.type === 'file')
}

export function normalizeMathAgentUploadedAssetPath(url: string) {
  if (url.startsWith(MATH_AGENT_UPLOAD_PUBLIC_PREFIX)) {
    return url.slice(MATH_AGENT_UPLOAD_PUBLIC_PREFIX.length)
  }

  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)

      if (
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
        && parsed.pathname.startsWith(MATH_AGENT_UPLOAD_PUBLIC_PREFIX)
      ) {
        return parsed.pathname.slice(MATH_AGENT_UPLOAD_PUBLIC_PREFIX.length)
      }
    } catch {
      // 忽略 URL 解析失败，后续按非本地上传路径处理。
    }
  }

  return ''
}
