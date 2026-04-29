// 这个文件用于处理书架笔记本、目录和 Markdown 文件的输入校验。
export type BookshelfNotebookCreateInput = {
  name: string
}

export type BookshelfNotebookRenameInput = {
  name: string
}

export type BookshelfNoteNodeCreateInput = {
  parentId: string | null
  name: string
}

export type BookshelfNoteNodeRenameInput = {
  name: string
}

export type BookshelfNoteContentUpdateInput = {
  content: string
}

export type BookshelfNotebookUAgentAccessInput = {
  enabled: boolean
}

export type BookshelfNoteNodeMoveInput = {
  parentId: string | null
}

const windowsReservedNames = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
])

export function normalizeBookshelfNotebookCreateInput(input: unknown): BookshelfNotebookCreateInput {
  return {
    name: normalizeWindowsName(input, '笔记本名称无效。'),
  }
}

export function normalizeBookshelfNotebookRenameInput(input: unknown): BookshelfNotebookRenameInput {
  if (!isRecord(input)) {
    throw new Error('笔记本名称无效。')
  }

  return {
    name: normalizeWindowsName(input.name, '笔记本名称无效。'),
  }
}

export function normalizeBookshelfFolderCreateInput(input: unknown): BookshelfNoteNodeCreateInput {
  if (!isRecord(input)) {
    throw new Error('目录信息无效。')
  }

  return {
    parentId: normalizeOptionalString(input.parentId),
    name: normalizeWindowsName(input.name, '目录名称无效。'),
  }
}

export function normalizeBookshelfNoteCreateInput(input: unknown): BookshelfNoteNodeCreateInput {
  if (!isRecord(input)) {
    throw new Error('笔记信息无效。')
  }

  return {
    parentId: normalizeOptionalString(input.parentId),
    name: ensureMarkdownFileName(normalizeWindowsName(input.name, '笔记名称无效。')),
  }
}

export function normalizeBookshelfNodeRenameInput(input: unknown, type: 'folder' | 'note'): BookshelfNoteNodeRenameInput {
  if (!isRecord(input)) {
    throw new Error(type === 'folder' ? '目录名称无效。' : '笔记名称无效。')
  }

  const normalizedName = normalizeWindowsName(
    input.name,
    type === 'folder' ? '目录名称无效。' : '笔记名称无效。',
  )

  return {
    name: type === 'note' ? ensureMarkdownFileName(normalizedName) : normalizedName,
  }
}

export function normalizeBookshelfNoteContentUpdateInput(input: unknown): BookshelfNoteContentUpdateInput {
  if (!isRecord(input) || typeof input.content !== 'string') {
    throw new Error('笔记内容无效。')
  }

  return {
    content: input.content,
  }
}

export function normalizeBookshelfNotebookUAgentAccessInput(input: unknown): BookshelfNotebookUAgentAccessInput {
  if (!isRecord(input) || typeof input.enabled !== 'boolean') {
    throw new Error('UAgent 读取授权状态无效。')
  }

  return {
    enabled: input.enabled,
  }
}

export function normalizeBookshelfNodeMoveInput(input: unknown): BookshelfNoteNodeMoveInput {
  if (!isRecord(input)) {
    throw new Error('移动目标无效。')
  }

  return {
    parentId: normalizeOptionalString(input.parentId),
  }
}

function ensureMarkdownFileName(name: string) {
  return name.toLowerCase().endsWith('.md') ? name : `${name}.md`
}

function normalizeWindowsName(value: unknown, errorMessage: string) {
  if (typeof value !== 'string') {
    throw new Error(errorMessage)
  }

  const name = value.trim()

  if (!name) {
    throw new Error(errorMessage)
  }

  if (name.length > 120) {
    throw new Error('名称过长，请控制在 120 个字符以内。')
  }

  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
    throw new Error('名称包含 Windows 不支持的字符。')
  }

  if (/[. ]$/.test(name)) {
    throw new Error('名称不能以空格或句点结尾。')
  }

  const bareName = name.replace(/\.[^.]+$/, '').toUpperCase()

  if (windowsReservedNames.has(bareName)) {
    throw new Error('名称不能使用 Windows 保留字。')
  }

  if (name === '.' || name === '..') {
    throw new Error(errorMessage)
  }

  return name
}

function normalizeOptionalString(value: unknown) {
  if (typeof value !== 'string') {
    return null
  }

  const nextValue = value.trim()
  return nextValue || null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
