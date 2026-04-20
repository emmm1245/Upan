// 这个文件用于处理数学解题助手会话与聊天接口的输入校验。
type UnknownRecord = Record<string, unknown>

export type MathSolverSessionCreateInput = {
  title: string
}

export type MathSolverChatInput = {
  id: string
  message: {
    id: string
    role: 'user'
    parts: Array<
      | {
        type: 'text'
        text: string
      }
      | {
        type: 'file'
        mediaType: string
        filename?: string
        url: string
      }
    >
  }
}

export function normalizeMathSolverSessionCreateInput(input: unknown): MathSolverSessionCreateInput {
  if (!isRecord(input)) {
    return { title: '' }
  }

  return {
    title: typeof input.title === 'string' ? input.title.trim() : '',
  }
}

export function normalizeMathSolverChatInput(input: unknown): MathSolverChatInput {
  if (!isRecord(input)) {
    throw new Error('解题助手请求数据格式不正确。')
  }

  const id = readRequiredString(input.id, '会话 id 无效。')
  const message = normalizeUserMessage(input.message)

  return {
    id,
    message,
  }
}

function normalizeUserMessage(value: unknown): MathSolverChatInput['message'] {
  if (!isRecord(value)) {
    throw new Error('消息内容格式不正确。')
  }

  const id = readRequiredString(value.id, '消息 id 无效。')
  const role = value.role

  if (role !== 'user') {
    throw new Error('当前只允许提交用户消息。')
  }

  const parts = normalizeMessageParts(value.parts)

  if (parts.length === 0) {
    throw new Error('消息不能为空。')
  }

  return {
    id,
    role: 'user',
    parts,
  }
}

function normalizeMessageParts(value: unknown): MathSolverChatInput['message']['parts'] {
  if (!Array.isArray(value)) {
    throw new Error('消息内容格式不正确。')
  }

  const parts: MathSolverChatInput['message']['parts'] = []

  for (const item of value) {
    if (!isRecord(item) || typeof item.type !== 'string') {
      continue
    }

    if (item.type === 'text') {
      const text = typeof item.text === 'string' ? item.text : ''

      if (text) {
        parts.push({
          type: 'text',
          text,
        })
      }

      continue
    }

    if (item.type === 'file') {
      const mediaType = typeof item.mediaType === 'string' ? item.mediaType.trim() : ''
      const url = typeof item.url === 'string' ? item.url.trim() : ''

      if (!mediaType || !url) {
        continue
      }

      parts.push({
        type: 'file',
        mediaType,
        filename: typeof item.filename === 'string' ? item.filename.trim() : '',
        url,
      })
    }
  }

  return parts
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string') {
    throw new Error(message)
  }

  const trimmed = value.trim()

  if (!trimmed) {
    throw new Error(message)
  }

  return trimmed
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}
