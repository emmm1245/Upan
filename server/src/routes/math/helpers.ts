// 这个文件用于封装数学路由拆分后共用的辅助函数。
import type { MultipartFile } from '@fastify/multipart'

import type { RuntimeMode } from '../../config/runtime-mode'

export function normalizeQueryTagIds(query: unknown) {
  if (typeof query !== 'object' || query === null) {
    return {}
  }

  const record = query as Record<string, unknown>
  const tagIds = Array.isArray(record.tagIds)
    ? record.tagIds
    : typeof record.tagIds === 'string'
      ? record.tagIds.split(',').map((item) => item.trim()).filter(Boolean)
      : []

  return {
    ...record,
    tagIds,
  }
}

export function buildUiMessageStreamHeaders(runtimeMode: RuntimeMode, requestOrigin?: string) {
  if (runtimeMode === 'embedded') {
    return {}
  }

  return {
    'Access-Control-Allow-Origin': requestOrigin || '*',
    Vary: 'Origin',
  }
}

export function validateMathSolverImage(file: MultipartFile) {
  const mimeType = file.mimetype.toLowerCase()

  if (!mimeType.startsWith('image/')) {
    throw new Error('当前只支持上传图片附件。')
  }
}

export function resolveImageExtensionByMimeType(mimeType: string) {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return '.png'
    case 'image/jpeg':
      return '.jpg'
    case 'image/webp':
      return '.webp'
    case 'image/gif':
      return '.gif'
    default:
      return '.bin'
  }
}
