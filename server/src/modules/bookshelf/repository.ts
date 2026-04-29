// 这个文件用于封装书架模块的书籍数据读写逻辑。
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'
import { getDatabase } from '../../db/database'
import type {
  BookshelfBookCreateInput,
  BookshelfBookReadingUpdateInput,
  BookshelfBookRenameInput,
} from './validation'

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

export type BookshelfBookAssetRecord = {
  id: string
  filePath: string
  thumbnailPath: string
}

export type BookshelfReadingSlot = 'main' | 'copy'

type BookshelfBookRow = {
  id: string
  name: string
  file_name: string
  file_path: string
  thumbnail_path: string
  page_count: number
  current_page: number
  cover_offset: number
  answer_page: number | null
  prefer_corrected_page_jump: number
  created_at: string
  updated_at: string
}

type BookshelfBookReadingSessionRow = {
  book_id: string
  slot: BookshelfReadingSlot
  current_page: number
  cover_offset: number
  prefer_corrected_page_jump: number
  created_at: string
  updated_at: string
}

export function createBookshelfBook(
  id: string,
  input: BookshelfBookCreateInput & {
    fileName: string
    filePath: string
    thumbnailPath: string
  },
  createdAt: string,
) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO bookshelf_books (
        id,
        name,
        file_name,
        file_path,
        thumbnail_path,
        page_count,
        current_page,
        cover_offset,
        answer_page,
        prefer_corrected_page_jump,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @name,
        @file_name,
        @file_path,
        @thumbnail_path,
        @page_count,
        1,
        0,
        NULL,
        0,
        @created_at,
        @updated_at
      )
    `,
  ).run({
    id,
    name: input.name,
    file_name: input.fileName,
    file_path: toStoragePath(input.filePath, getRuntimePaths().bookshelfFilesDir),
    thumbnail_path: toStoragePath(input.thumbnailPath, getRuntimePaths().bookshelfThumbnailsDir),
    page_count: input.pageCount,
    created_at: createdAt,
    updated_at: createdAt,
  })

  ensureMainReadingSession(id, createdAt)
  return getBookshelfBookById(id)
}

export function listBookshelfBooks() {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT
          id,
          name,
          file_name,
          file_path,
          thumbnail_path,
          page_count,
          current_page,
          cover_offset,
          answer_page,
          prefer_corrected_page_jump,
          created_at,
          updated_at
        FROM bookshelf_books
        ORDER BY updated_at DESC, created_at DESC, id DESC
      `,
    )
    .all() as BookshelfBookRow[]

  return rows.map((row) => mapBookshelfBookRow(row))
}

export function getBookshelfBookById(id: string, slot: BookshelfReadingSlot = 'main') {
  const row = getBookshelfBookRowById(id)

  if (!row) {
    return null
  }

  return mapBookshelfBookRow(row, ensureReadingSession(row, slot))
}

export function renameBookshelfBook(id: string, input: BookshelfBookRenameInput, updatedAt: string) {
  const db = getDatabase()

  db.prepare(
    `
      UPDATE bookshelf_books
      SET name = @name, updated_at = @updated_at
      WHERE id = @id
    `,
  ).run({
    id,
    name: input.name,
    updated_at: updatedAt,
  })

  return getBookshelfBookById(id)
}

export function updateBookshelfBookReading(
  id: string,
  input: BookshelfBookReadingUpdateInput,
  updatedAt: string,
  slot: BookshelfReadingSlot = 'main',
) {
  const db = getDatabase()
  const currentRow = getBookshelfBookRowById(id)

  if (!currentRow) {
    return null
  }

  const current = mapBookshelfBookRow(currentRow, ensureReadingSession(currentRow, slot))
  const nextCurrentPage = clampPage(input.currentPage ?? current.currentPage, current.pageCount)
  const nextCoverOffset = input.coverOffset ?? current.coverOffset
  const nextPreferCorrectedPageJump = input.preferCorrectedPageJump ?? current.preferCorrectedPageJump

  db.prepare(
    `
      UPDATE bookshelf_book_reading_sessions
      SET
        current_page = @current_page,
        cover_offset = @cover_offset,
        prefer_corrected_page_jump = @prefer_corrected_page_jump,
        updated_at = @updated_at
      WHERE book_id = @book_id AND slot = @slot
    `,
  ).run({
    book_id: id,
    slot,
    current_page: nextCurrentPage,
    cover_offset: nextCoverOffset,
    prefer_corrected_page_jump: Number(nextPreferCorrectedPageJump),
    updated_at: updatedAt,
  })

  if (slot === 'main') {
    const nextAnswerPage = input.answerPage === undefined
      ? current.answerPage
      : input.answerPage == null
        ? null
        : clampPage(input.answerPage, current.pageCount)

    db.prepare(
      `
        UPDATE bookshelf_books
        SET
          current_page = @current_page,
          cover_offset = @cover_offset,
          answer_page = @answer_page,
          prefer_corrected_page_jump = @prefer_corrected_page_jump,
          updated_at = @updated_at
        WHERE id = @id
      `,
    ).run({
      id,
      current_page: nextCurrentPage,
      cover_offset: nextCoverOffset,
      answer_page: nextAnswerPage,
      prefer_corrected_page_jump: Number(nextPreferCorrectedPageJump),
      updated_at: updatedAt,
    })
  }

  return getBookshelfBookById(id, slot)
}

export function deleteBookshelfBook(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM bookshelf_books WHERE id = ?').run(id)

  return result.changes > 0
}

export function getBookshelfBookAssetsById(id: string): BookshelfBookAssetRecord | null {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, file_path, thumbnail_path
        FROM bookshelf_books
        WHERE id = ?
      `,
    )
    .get(id) as Pick<BookshelfBookRow, 'id' | 'file_path' | 'thumbnail_path'> | undefined

  if (!row) {
    return null
  }

  return {
    id: row.id,
    filePath: toAbsoluteAssetPath(row.file_path, getRuntimePaths().bookshelfFilesDir),
    thumbnailPath: toAbsoluteAssetPath(row.thumbnail_path, getRuntimePaths().bookshelfThumbnailsDir),
  }
}

function getBookshelfBookRowById(id: string) {
  const db = getDatabase()

  return db
    .prepare(
      `
        SELECT
          id,
          name,
          file_name,
          file_path,
          thumbnail_path,
          page_count,
          current_page,
          cover_offset,
          answer_page,
          prefer_corrected_page_jump,
          created_at,
          updated_at
        FROM bookshelf_books
        WHERE id = ?
      `,
    )
    .get(id) as BookshelfBookRow | undefined
}

function ensureMainReadingSession(bookId: string, now: string) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT OR IGNORE INTO bookshelf_book_reading_sessions (
        book_id,
        slot,
        current_page,
        cover_offset,
        prefer_corrected_page_jump,
        created_at,
        updated_at
      )
      VALUES (@book_id, 'main', 1, 0, 0, @created_at, @updated_at)
    `,
  ).run({
    book_id: bookId,
    created_at: now,
    updated_at: now,
  })
}

function ensureReadingSession(row: BookshelfBookRow, slot: BookshelfReadingSlot): BookshelfBookReadingSessionRow {
  const existing = getReadingSession(row.id, slot)

  if (existing) {
    return existing
  }

  const source = slot === 'copy'
    ? ensureReadingSession(row, 'main')
    : {
        current_page: row.current_page,
        cover_offset: row.cover_offset,
        prefer_corrected_page_jump: row.prefer_corrected_page_jump,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }
  const db = getDatabase()

  db.prepare(
    `
      INSERT OR IGNORE INTO bookshelf_book_reading_sessions (
        book_id,
        slot,
        current_page,
        cover_offset,
        prefer_corrected_page_jump,
        created_at,
        updated_at
      )
      VALUES (
        @book_id,
        @slot,
        @current_page,
        @cover_offset,
        @prefer_corrected_page_jump,
        @created_at,
        @updated_at
      )
    `,
  ).run({
    book_id: row.id,
    slot,
    current_page: source.current_page,
    cover_offset: source.cover_offset,
    prefer_corrected_page_jump: source.prefer_corrected_page_jump,
    created_at: source.created_at,
    updated_at: source.updated_at,
  })

  const created = getReadingSession(row.id, slot)

  if (!created) {
    throw new Error('阅读状态初始化失败。')
  }

  return created
}

function getReadingSession(bookId: string, slot: BookshelfReadingSlot) {
  const db = getDatabase()

  return db
    .prepare(
      `
        SELECT
          book_id,
          slot,
          current_page,
          cover_offset,
          prefer_corrected_page_jump,
          created_at,
          updated_at
        FROM bookshelf_book_reading_sessions
        WHERE book_id = @book_id AND slot = @slot
      `,
    )
    .get({
      book_id: bookId,
      slot,
    }) as BookshelfBookReadingSessionRow | undefined
}

function mapBookshelfBookRow(
  row: BookshelfBookRow,
  readingSession?: BookshelfBookReadingSessionRow,
): BookshelfBookRecord {
  const runtimePaths = getRuntimePaths()
  const reading = readingSession ?? {
    current_page: row.current_page,
    cover_offset: row.cover_offset,
    prefer_corrected_page_jump: row.prefer_corrected_page_jump,
  }

  return {
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    pageCount: row.page_count,
    currentPage: clampPage(reading.current_page, row.page_count),
    coverOffset: Math.max(0, reading.cover_offset),
    answerPage: row.answer_page,
    preferCorrectedPageJump: Boolean(reading.prefer_corrected_page_jump),
    pdfUrl: mapAssetPathToUrl(row.file_path, runtimePaths.bookshelfFilesDir, '/assets/bookshelf/files'),
    thumbnailUrl: mapAssetPathToUrl(row.thumbnail_path, runtimePaths.bookshelfThumbnailsDir, '/assets/bookshelf/thumbnails'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function clampPage(page: number, pageCount: number) {
  return Math.min(Math.max(page, 1), Math.max(pageCount, 1))
}

function mapAssetPathToUrl(targetPath: string, baseDirectory: string, prefix: string) {
  const relativePath = toStoragePath(targetPath, baseDirectory)
  return `${prefix}/${relativePath}`
}

function toStoragePath(targetPath: string, baseDirectory: string) {
  if (!targetPath) {
    return ''
  }

  if (!path.isAbsolute(targetPath)) {
    return normalizePathSeparators(targetPath)
  }

  const relativePath = path.relative(baseDirectory, targetPath)

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return normalizePathSeparators(targetPath)
  }

  return normalizePathSeparators(relativePath)
}

function toAbsoluteAssetPath(targetPath: string, baseDirectory: string) {
  if (path.isAbsolute(targetPath)) {
    return targetPath
  }

  return path.resolve(baseDirectory, targetPath)
}

function normalizePathSeparators(targetPath: string) {
  return targetPath.split(path.sep).join('/').replace(/^\/+/, '')
}
