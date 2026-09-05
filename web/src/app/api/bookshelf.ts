// 这个文件用于封装书架模块的前端接口请求。
import { getServerOrigin } from '../config/runtime'
import { apiClient } from './client'
import type { UIMessage } from 'ai'

export type BookshelfBookRecord = {
  id: string
  name: string
  fileName: string
  pageCount: number
  currentPage: number
  coverOffset: number
  answerPage: number | null
  preferCorrectedPageJump: boolean
  pdfUrl: string
  thumbnailUrl: string
  createdAt: string
  updatedAt: string
}

export type BookshelfReadingSlot = 'main' | 'copy'

export type BookshelfTextAnnotationFontSize = 'small' | 'medium' | 'large'
export type BookshelfTextAnnotationColor = 'black' | 'red' | 'blue'

export type BookshelfTextAnnotationRecord = {
  id: string
  bookId: string
  pageNumber: number
  xRatio: number
  yRatio: number
  content: string
  fontSize: BookshelfTextAnnotationFontSize
  color: BookshelfTextAnnotationColor
  createdAt: string
  updatedAt: string
}

export type BookshelfMineruJobState =
  | 'idle'
  | 'uploading'
  | 'waiting-file'
  | 'pending'
  | 'converting'
  | 'running'
  | 'downloading'
  | 'post-processing'
  | 'done'
  | 'failed'

export type BookshelfMineruJobChunkRecord = {
  chunkIndex: number
  pageStart: number
  pageEnd: number
  state: BookshelfMineruJobState
  errorMessage: string
  extractedPages: number
  totalPages: number
}

export type BookshelfMineruJobRecord = {
  bookId: string
  state: BookshelfMineruJobState
  totalPages: number
  completedPages: number
  totalChunks: number
  completedChunks: number
  errorMessage: string
  updatedAt: string
  finishedAt: string
  chunks: BookshelfMineruJobChunkRecord[]
}

export type BookshelfAssistantReasoningEffort = 'minimal' | 'low' | 'medium' | 'high'

export type BookshelfAssistantRuntimeRecord = {
  featureKey: string
  templateId: string
  templateName: string
  model: string
  contextWindowTokens: number
  providerType: string
  tools: Array<{
    name: string
    displayName: string
    description: string
  }>
  reasoningControl: {
    mode: 'none' | 'toggle' | 'effort'
    defaultEnabled?: boolean
    defaultEffort?: BookshelfAssistantReasoningEffort
    efforts?: BookshelfAssistantReasoningEffort[]
  }
}

export type BookshelfReaderAssistantSessionRecord = {
  sessionId: string
  messages: UIMessage[]
}

export type BookshelfPageMarkdownRecord = {
  markdown: string
  pages: Array<{
    page: number
    current: boolean
  }>
}

export type BookshelfNotebookRecord = {
  id: string
  name: string
  rootPath: string
  uagentReadable: boolean
  noteCount: number
  createdAt: string
  updatedAt: string
}

export type BookshelfNoteNodeRecord = {
  id: string
  notebookId: string
  parentId: string | null
  type: 'folder' | 'note'
  name: string
  relativePath: string
  createdAt: string
  updatedAt: string
  children: BookshelfNoteNodeRecord[]
}

export async function fetchBookshelfBooks() {
  const response = await apiClient.get<{ items: BookshelfBookRecord[] }>('/bookshelf/books')

  return response.data.items.map(normalizeBookRecord)
}

export async function fetchBookshelfBook(bookId: string, slot: BookshelfReadingSlot = 'main') {
  const response = await apiClient.get<{ item: BookshelfBookRecord }>(`/bookshelf/books/${bookId}`, {
    params: { slot },
  })

  return normalizeBookRecord(response.data.item)
}

export async function importBookshelfBook(input: {
  file: File
  thumbnail: Blob
  name: string
  pageCount: number
  enableMineru?: boolean
}) {
  const formData = new FormData()
  formData.append('name', input.name)
  formData.append('pageCount', String(input.pageCount))
  formData.append('enableMineru', input.enableMineru ? 'true' : 'false')
  formData.append('file', input.file)
  formData.append('thumbnail', input.thumbnail, `${input.file.name.replace(/\.pdf$/i, '') || 'cover'}.png`)

  const response = await apiClient.post<{ item: BookshelfBookRecord }>('/bookshelf/books', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return normalizeBookRecord(response.data.item)
}

export async function renameBookshelfBook(bookId: string, input: { name: string }) {
  const response = await apiClient.patch<{ item: BookshelfBookRecord }>(`/bookshelf/books/${bookId}`, input)

  return normalizeBookRecord(response.data.item)
}

export async function updateBookshelfBookReading(bookId: string, input: {
  currentPage?: number
  coverOffset?: number
  answerPage?: number | null
  preferCorrectedPageJump?: boolean
}, slot: BookshelfReadingSlot = 'main') {
  const response = await apiClient.patch<{ item: BookshelfBookRecord }>(`/bookshelf/books/${bookId}/reading`, input, {
    params: { slot },
  })

  return normalizeBookRecord(response.data.item)
}

export async function fetchBookshelfTextAnnotations(bookId: string, pages: number[]) {
  const response = await apiClient.get<{ items: BookshelfTextAnnotationRecord[] }>(
    `/bookshelf/books/${bookId}/text-annotations`,
    { params: { pages: pages.join(',') } },
  )

  return response.data.items
}

export async function saveBookshelfTextAnnotation(
  bookId: string,
  annotationId: string,
  input: Pick<
    BookshelfTextAnnotationRecord,
    'pageNumber' | 'xRatio' | 'yRatio' | 'content' | 'fontSize' | 'color'
  >,
) {
  const response = await apiClient.put<{ item: BookshelfTextAnnotationRecord }>(
    `/bookshelf/books/${bookId}/text-annotations/${annotationId}`,
    input,
  )

  return response.data.item
}

export async function deleteBookshelfTextAnnotation(bookId: string, annotationId: string) {
  await apiClient.delete(`/bookshelf/books/${bookId}/text-annotations/${annotationId}`)
}

export async function fetchBookshelfMineruJob(bookId: string) {
  const response = await apiClient.get<{ item: BookshelfMineruJobRecord | null }>(`/bookshelf/books/${bookId}/mineru`)

  return response.data.item
}

export async function startBookshelfMineruJob(bookId: string) {
  const response = await apiClient.post<{ item: BookshelfMineruJobRecord | null }>(`/bookshelf/books/${bookId}/mineru`)

  return response.data.item
}

export async function retryBookshelfMineruChunk(bookId: string, chunkIndex: number) {
  const response = await apiClient.post<{ item: BookshelfMineruJobRecord | null }>(
    `/bookshelf/books/${bookId}/mineru/chunks/${chunkIndex}/retry`,
  )

  return response.data.item
}

export async function fetchBookshelfPageMarkdownAvailability(bookId: string) {
  const response = await apiClient.get<{ available: boolean }>(
    `/bookshelf/books/${bookId}/pages/markdown/availability`,
  )

  return response.data.available
}

export async function fetchBookshelfPageMarkdown(
  bookId: string,
  input: {
    page?: number
    startPage?: number
    endPage?: number
    includeNearby?: boolean
    slot?: BookshelfReadingSlot
  },
) {
  const response = await apiClient.get<BookshelfPageMarkdownRecord>(`/bookshelf/books/${bookId}/pages/markdown`, {
    params: {
      page: input.page,
      startPage: input.startPage,
      endPage: input.endPage,
      includeNearby: input.includeNearby ? 'true' : 'false',
      slot: input.slot ?? 'main',
    },
  })

  return response.data
}

export async function fetchBookshelfAssistantRuntime(bookId: string) {
  const response = await apiClient.get<{ item: BookshelfAssistantRuntimeRecord }>(`/bookshelf/books/${bookId}/assistant/runtime`)

  return response.data.item
}

export async function fetchBookshelfReaderAssistantSession(
  bookId: string,
  slot: BookshelfReadingSlot = 'main',
) {
  const response = await apiClient.get<BookshelfReaderAssistantSessionRecord>(
    `/bookshelf/books/${bookId}/assistant/session`,
    { params: { slot } },
  )

  return response.data
}

export async function saveBookshelfReaderAssistantSession(
  bookId: string,
  input: BookshelfReaderAssistantSessionRecord,
  slot: BookshelfReadingSlot = 'main',
) {
  const response = await apiClient.put<BookshelfReaderAssistantSessionRecord>(
    `/bookshelf/books/${bookId}/assistant/session`,
    input,
    { params: { slot } },
  )

  return response.data
}

export async function deleteBookshelfReaderAssistantSession(
  bookId: string,
  slot: BookshelfReadingSlot = 'main',
) {
  await apiClient.delete(`/bookshelf/books/${bookId}/assistant/session`, {
    params: { slot },
  })
}

export async function deleteBookshelfBook(bookId: string) {
  await apiClient.delete(`/bookshelf/books/${bookId}`)
}

export async function fetchBookshelfNotebooks() {
  const response = await apiClient.get<{ items: BookshelfNotebookRecord[] }>('/bookshelf/notebooks')
  return response.data.items
}

export async function createBookshelfNotebook(input: { name: string }) {
  const response = await apiClient.post<{ item: BookshelfNotebookRecord }>('/bookshelf/notebooks', input)
  return response.data.item
}

export async function renameBookshelfNotebook(notebookId: string, input: { name: string }) {
  const response = await apiClient.patch<{ item: BookshelfNotebookRecord }>(`/bookshelf/notebooks/${notebookId}`, input)
  return response.data.item
}

export async function fetchBookshelfNotebook(notebookId: string) {
  const response = await apiClient.get<{ item: BookshelfNotebookRecord }>(`/bookshelf/notebooks/${notebookId}`)
  return response.data.item
}

export async function deleteBookshelfNotebook(notebookId: string) {
  await apiClient.delete(`/bookshelf/notebooks/${notebookId}`)
}

export async function fetchBookshelfNotebookTree(notebookId: string) {
  const response = await apiClient.get<{ items: BookshelfNoteNodeRecord[] }>(`/bookshelf/notebooks/${notebookId}/tree`)
  return response.data.items
}

export async function createBookshelfFolder(notebookId: string, input: { parentId?: string | null; name: string }) {
  const response = await apiClient.post<{ item: BookshelfNoteNodeRecord }>(`/bookshelf/notebooks/${notebookId}/folders`, input)
  return response.data.item
}

export async function createBookshelfNote(notebookId: string, input: { parentId?: string | null; name: string }) {
  const response = await apiClient.post<{ item: BookshelfNoteNodeRecord }>(`/bookshelf/notebooks/${notebookId}/notes`, input)
  return response.data.item
}

export async function renameBookshelfNode(nodeId: string, input: { name: string }) {
  const response = await apiClient.patch<{ item: BookshelfNoteNodeRecord }>(`/bookshelf/nodes/${nodeId}`, input)
  return response.data.item
}

export async function deleteBookshelfNode(nodeId: string) {
  await apiClient.delete(`/bookshelf/nodes/${nodeId}`)
}

export async function moveBookshelfNode(nodeId: string, input: { parentId?: string | null }) {
  const response = await apiClient.patch<{ item: BookshelfNoteNodeRecord }>(`/bookshelf/nodes/${nodeId}/move`, input)
  return response.data.item
}

export async function fetchBookshelfNoteContent(nodeId: string) {
  const response = await apiClient.get<{ item: BookshelfNoteNodeRecord; content: string }>(`/bookshelf/notes/${nodeId}/content`)
  return response.data
}

export async function updateBookshelfNoteContent(nodeId: string, input: { content: string }) {
  const response = await apiClient.put<{ item: BookshelfNoteNodeRecord }>(`/bookshelf/notes/${nodeId}/content`, input)
  return response.data.item
}

export async function updateBookshelfNotebookUAgentAccess(notebookId: string, input: { enabled: boolean }) {
  const response = await apiClient.patch<{ item: BookshelfNotebookRecord }>(`/bookshelf/notebooks/${notebookId}/uagent-access`, input)
  return response.data.item
}

function normalizeBookRecord(item: BookshelfBookRecord): BookshelfBookRecord {
  return {
    ...item,
    pdfUrl: toServerAssetUrl(item.pdfUrl),
    thumbnailUrl: toServerAssetUrl(item.thumbnailUrl),
  }
}

function toServerAssetUrl(url: string) {
  if (/^https?:\/\//i.test(url)) {
    return url
  }

  return new URL(url.replace(/^\//, ''), getServerOrigin()).toString()
}
