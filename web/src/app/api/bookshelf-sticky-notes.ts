// 封装便利贴摘要、正文和位置的独立请求。
import { apiClient } from './client'

export type StickyNoteSummary = {
  id: string
  bookId: string
  pageNumber: number
  xRatio: number
  yRatio: number
  color: 'red' | 'yellow' | 'blue' | 'green'
  preview: string
}
export type StickyNote = StickyNoteSummary & { content: string }
const url = (bookId: string, id?: string) => `/bookshelf/books/${bookId}/sticky-notes${id ? `/${id}` : ''}`

export async function fetchStickyNotes(bookId: string, page: number) {
  return (await apiClient.get<{ items: StickyNoteSummary[] }>(url(bookId), { params: { page } })).data.items
}

export async function fetchStickyNote(note: StickyNoteSummary) {
  return (await apiClient.get<{ item: StickyNote }>(url(note.bookId, note.id))).data.item
}

export async function saveStickyNote(note: StickyNote) {
  return (await apiClient.put<{ item: StickyNote }>(url(note.bookId, note.id), note)).data.item
}

export async function moveStickyNote(note: StickyNoteSummary) {
  await apiClient.patch(url(note.bookId, note.id), { xRatio: note.xRatio, yRatio: note.yRatio })
}

export async function deleteStickyNote(note: StickyNoteSummary) {
  await apiClient.delete(url(note.bookId, note.id))
}
