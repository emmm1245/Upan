// 这个文件用于封装书架模块的前端接口请求。
import { getServerOrigin } from '../config/runtime'
import { apiClient } from './client'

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
}) {
  const formData = new FormData()
  formData.append('name', input.name)
  formData.append('pageCount', String(input.pageCount))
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
