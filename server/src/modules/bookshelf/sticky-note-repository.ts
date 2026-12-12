// 管理按书籍和真实页码保存的便利贴，列表只读取摘要。
import { getDatabase } from '../../db/database'

export type StickyNote = {
  id: string
  bookId: string
  pageNumber: number
  xRatio: number
  yRatio: number
  color: 'red' | 'yellow' | 'blue' | 'green'
  preview: string
  content: string
}

const summaryColumns = `id, book_id AS bookId, page_number AS pageNumber,
  x_ratio AS xRatio, y_ratio AS yRatio, color, preview`

export function listStickyNotes(bookId: string, page: number) {
  return getDatabase().prepare(`SELECT ${summaryColumns} FROM bookshelf_pdf_sticky_notes
    WHERE book_id = ? AND page_number = ? ORDER BY created_at, id`).all(bookId, page)
}

export function getStickyNote(bookId: string, id: string) {
  return getDatabase().prepare(`SELECT ${summaryColumns}, content FROM bookshelf_pdf_sticky_notes
    WHERE book_id = ? AND id = ?`).get(bookId, id) as StickyNote | undefined
}

export function saveStickyNote(note: Omit<StickyNote, 'preview'>) {
  const plain = note.content.trim()
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-+*]\s+|\d+[.)]\s+)/gm, '')
    .replace(/[`*_~]/g, '').replace(/\s+/g, '')
  const preview = note.content.trim() ? `${Array.from(plain || note.content.trim()).slice(0, 3).join('')}..` : '便利贴'
  getDatabase().prepare(`INSERT INTO bookshelf_pdf_sticky_notes
    (id, book_id, page_number, x_ratio, y_ratio, color, content, preview, created_at, updated_at)
    VALUES (@id, @bookId, @pageNumber, @xRatio, @yRatio, @color, @content, @preview, @now, @now)
    ON CONFLICT(id) DO UPDATE SET content = excluded.content, preview = excluded.preview,
      x_ratio = excluded.x_ratio, y_ratio = excluded.y_ratio, updated_at = excluded.updated_at
    WHERE bookshelf_pdf_sticky_notes.book_id = excluded.book_id`).run({ ...note, preview, now: new Date().toISOString() })
  return getStickyNote(note.bookId, note.id)
}

export function moveStickyNote(bookId: string, id: string, x: number, y: number) {
  return getDatabase().prepare(`UPDATE bookshelf_pdf_sticky_notes
    SET x_ratio = ?, y_ratio = ?, updated_at = ? WHERE book_id = ? AND id = ?`)
    .run(x, y, new Date().toISOString(), bookId, id).changes > 0
}

export function deleteStickyNote(bookId: string, id: string) {
  return getDatabase().prepare('DELETE FROM bookshelf_pdf_sticky_notes WHERE book_id = ? AND id = ?')
    .run(bookId, id).changes > 0
}
