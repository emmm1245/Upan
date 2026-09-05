// 这个文件用于封装 PDF 文字批注的书籍级数据库读写。
import { getDatabase } from '../../db/database'
import type {
  BookshelfTextAnnotationColor,
  BookshelfTextAnnotationFontSize,
  BookshelfTextAnnotationUpsertInput,
} from './text-annotation-validation'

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

type BookshelfTextAnnotationRow = {
  id: string
  book_id: string
  page_number: number
  x_ratio: number
  y_ratio: number
  content: string
  font_size: BookshelfTextAnnotationFontSize
  color: BookshelfTextAnnotationColor
  created_at: string
  updated_at: string
}

export function listBookshelfTextAnnotations(bookId: string, pages: number[]) {
  const placeholders = pages.map(() => '?').join(', ')
  const rows = getDatabase().prepare(`
      SELECT
        id,
        book_id,
        page_number,
        x_ratio,
        y_ratio,
        content,
        font_size,
        color,
        created_at,
        updated_at
      FROM bookshelf_pdf_text_annotations
      WHERE book_id = ? AND page_number IN (${placeholders})
      ORDER BY page_number ASC, created_at ASC, id ASC
    `).all(bookId, ...pages) as BookshelfTextAnnotationRow[]

  return rows.map(mapBookshelfTextAnnotationRow)
}

export function upsertBookshelfTextAnnotation(
  id: string,
  bookId: string,
  input: BookshelfTextAnnotationUpsertInput,
  updatedAt: string,
) {
  const db = getDatabase()
  const existing = db.prepare(`
      SELECT created_at
      FROM bookshelf_pdf_text_annotations
      WHERE id = @id AND book_id = @book_id
    `).get({ id, book_id: bookId }) as { created_at: string } | undefined
  const createdAt = existing?.created_at ?? updatedAt

  db.prepare(`
      INSERT INTO bookshelf_pdf_text_annotations (
        id,
        book_id,
        page_number,
        x_ratio,
        y_ratio,
        content,
        font_size,
        color,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @book_id,
        @page_number,
        @x_ratio,
        @y_ratio,
        @content,
        @font_size,
        @color,
        @created_at,
        @updated_at
      )
      ON CONFLICT(id) DO UPDATE SET
        page_number = excluded.page_number,
        x_ratio = excluded.x_ratio,
        y_ratio = excluded.y_ratio,
        content = excluded.content,
        font_size = excluded.font_size,
        color = excluded.color,
        updated_at = excluded.updated_at
      WHERE bookshelf_pdf_text_annotations.book_id = excluded.book_id
    `).run({
    id,
    book_id: bookId,
    page_number: input.pageNumber,
    x_ratio: input.xRatio,
    y_ratio: input.yRatio,
    content: input.content,
    font_size: input.fontSize,
    color: input.color,
    created_at: createdAt,
    updated_at: updatedAt,
  })

  return getBookshelfTextAnnotationById(id, bookId)
}

export function deleteBookshelfTextAnnotation(id: string, bookId: string) {
  const result = getDatabase().prepare(`
      DELETE FROM bookshelf_pdf_text_annotations
      WHERE id = @id AND book_id = @book_id
    `).run({ id, book_id: bookId })

  return result.changes > 0
}

function getBookshelfTextAnnotationById(id: string, bookId: string) {
  const row = getDatabase().prepare(`
      SELECT
        id,
        book_id,
        page_number,
        x_ratio,
        y_ratio,
        content,
        font_size,
        color,
        created_at,
        updated_at
      FROM bookshelf_pdf_text_annotations
      WHERE id = @id AND book_id = @book_id
    `).get({ id, book_id: bookId }) as BookshelfTextAnnotationRow | undefined

  return row ? mapBookshelfTextAnnotationRow(row) : null
}

function mapBookshelfTextAnnotationRow(row: BookshelfTextAnnotationRow): BookshelfTextAnnotationRecord {
  return {
    id: row.id,
    bookId: row.book_id,
    pageNumber: row.page_number,
    xRatio: row.x_ratio,
    yRatio: row.y_ratio,
    content: row.content,
    fontSize: row.font_size,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
