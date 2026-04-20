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

  return rows.map(mapBookshelfBookRow)
}

export function getBookshelfBookById(id: string) {
  const db = getDatabase()
  const row = db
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

  return row ? mapBookshelfBookRow(row) : null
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
) {
  const db = getDatabase()
  const current = getBookshelfBookById(id)

  if (!current) {
    return null
  }

  const nextCurrentPage = clampPage(input.currentPage ?? current.currentPage, current.pageCount)
  const nextCoverOffset = input.coverOffset ?? current.coverOffset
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
    prefer_corrected_page_jump: Number(input.preferCorrectedPageJump ?? current.preferCorrectedPageJump),
    updated_at: updatedAt,
  })

  return getBookshelfBookById(id)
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

function mapBookshelfBookRow(row: BookshelfBookRow): BookshelfBookRecord {
  const runtimePaths = getRuntimePaths()

  return {
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    pageCount: row.page_count,
    currentPage: clampPage(row.current_page, row.page_count),
    coverOffset: Math.max(0, row.cover_offset),
    answerPage: row.answer_page,
    preferCorrectedPageJump: Boolean(row.prefer_corrected_page_jump),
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
