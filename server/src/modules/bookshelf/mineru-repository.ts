// 这个文件用于封装书架 MinerU 解析任务和分片状态的数据读写。
import { getDatabase } from '../../db/database'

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

export type BookshelfMineruJobRecord = {
  bookId: string
  state: BookshelfMineruJobState
  pagesJsonPath: string
  errorMessage: string
  totalPages: number
  completedPages: number
  totalChunks: number
  completedChunks: number
  startedAt: string
  updatedAt: string
  finishedAt: string
}

export type BookshelfMineruJobChunkRecord = {
  id: string
  bookId: string
  chunkIndex: number
  pageStart: number
  pageEnd: number
  state: BookshelfMineruJobState
  batchId: string
  uploadUrl: string
  uploadUrlExpiresAt: string
  fullZipUrl: string
  errorMessage: string
  extractedPages: number
  totalPages: number
  updatedAt: string
}

export type BookshelfMineruJobSummary = BookshelfMineruJobRecord & {
  chunks: BookshelfMineruJobChunkRecord[]
}

type JobRow = {
  book_id: string
  state: BookshelfMineruJobState
  pages_json_path: string
  error_message: string
  total_pages: number
  completed_pages: number
  total_chunks: number
  completed_chunks: number
  started_at: string
  updated_at: string
  finished_at: string
}

type ChunkRow = {
  id: string
  book_id: string
  chunk_index: number
  page_start: number
  page_end: number
  state: BookshelfMineruJobState
  batch_id: string
  upload_url: string
  upload_url_expires_at: string
  full_zip_url: string
  error_message: string
  extracted_pages: number
  total_pages: number
  updated_at: string
}

export function getBookshelfMineruJob(bookId: string): BookshelfMineruJobSummary | null {
  const db = getDatabase()
  const row = db
    .prepare('SELECT * FROM bookshelf_mineru_jobs WHERE book_id = ?')
    .get(bookId) as JobRow | undefined

  if (!row) {
    return null
  }

  return {
    ...mapJobRow(row),
    chunks: listBookshelfMineruChunks(bookId),
  }
}

export function listActiveBookshelfMineruJobs() {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT *
      FROM bookshelf_mineru_jobs
      WHERE state NOT IN ('done', 'failed')
      ORDER BY updated_at ASC
    `)
    .all() as JobRow[]

  return rows.map((row) => ({
    ...mapJobRow(row),
    chunks: listBookshelfMineruChunks(row.book_id),
  }))
}

export function replaceBookshelfMineruJob(input: {
  bookId: string
  state: BookshelfMineruJobState
  totalPages: number
  totalChunks: number
  startedAt: string
}) {
  const db = getDatabase()

  db.prepare('DELETE FROM bookshelf_mineru_job_chunks WHERE book_id = ?').run(input.bookId)
  db.prepare('DELETE FROM bookshelf_mineru_jobs WHERE book_id = ?').run(input.bookId)
  db.prepare(`
    INSERT INTO bookshelf_mineru_jobs (
      book_id,
      state,
      total_pages,
      completed_pages,
      total_chunks,
      completed_chunks,
      started_at,
      updated_at
    )
    VALUES (
      @book_id,
      @state,
      @total_pages,
      0,
      @total_chunks,
      0,
      @started_at,
      @updated_at
    )
  `).run({
    book_id: input.bookId,
    state: input.state,
    total_pages: input.totalPages,
    total_chunks: input.totalChunks,
    started_at: input.startedAt,
    updated_at: input.startedAt,
  })
}

export function insertBookshelfMineruChunks(chunks: BookshelfMineruJobChunkRecord[]) {
  const db = getDatabase()
  const insertChunk = db.prepare(`
    INSERT INTO bookshelf_mineru_job_chunks (
      id,
      book_id,
      chunk_index,
      page_start,
      page_end,
      state,
      batch_id,
      upload_url,
      upload_url_expires_at,
      full_zip_url,
      error_message,
      extracted_pages,
      total_pages,
      updated_at
    )
    VALUES (
      @id,
      @book_id,
      @chunk_index,
      @page_start,
      @page_end,
      @state,
      @batch_id,
      @upload_url,
      @upload_url_expires_at,
      @full_zip_url,
      @error_message,
      @extracted_pages,
      @total_pages,
      @updated_at
    )
  `)

  const insertMany = db.transaction((items: BookshelfMineruJobChunkRecord[]) => {
    for (const item of items) {
      insertChunk.run(toChunkParams(item))
    }
  })

  insertMany(chunks)
}

export function updateBookshelfMineruJob(bookId: string, patch: Partial<{
  state: BookshelfMineruJobState
  pagesJsonPath: string
  errorMessage: string
  completedPages: number
  completedChunks: number
  updatedAt: string
  finishedAt: string
}>) {
  const current = getBookshelfMineruJob(bookId)

  if (!current) {
    return null
  }

  const next = {
    state: patch.state ?? current.state,
    pages_json_path: patch.pagesJsonPath ?? current.pagesJsonPath,
    error_message: patch.errorMessage ?? current.errorMessage,
    completed_pages: patch.completedPages ?? current.completedPages,
    completed_chunks: patch.completedChunks ?? current.completedChunks,
    updated_at: patch.updatedAt ?? current.updatedAt,
    finished_at: patch.finishedAt ?? current.finishedAt,
    book_id: bookId,
  }

  getDatabase().prepare(`
    UPDATE bookshelf_mineru_jobs
    SET
      state = @state,
      pages_json_path = @pages_json_path,
      error_message = @error_message,
      completed_pages = @completed_pages,
      completed_chunks = @completed_chunks,
      updated_at = @updated_at,
      finished_at = @finished_at
    WHERE book_id = @book_id
  `).run(next)

  return getBookshelfMineruJob(bookId)
}

export function updateBookshelfMineruChunk(bookId: string, chunkIndex: number, patch: Partial<{
  state: BookshelfMineruJobState
  batchId: string
  uploadUrl: string
  uploadUrlExpiresAt: string
  fullZipUrl: string
  errorMessage: string
  extractedPages: number
  totalPages: number
  updatedAt: string
}>, expectedChunkId?: string) {
  const current = getBookshelfMineruChunk(bookId, chunkIndex)

  if (!current) {
    return null
  }

  getDatabase().prepare(`
    UPDATE bookshelf_mineru_job_chunks
    SET
      state = @state,
      batch_id = @batch_id,
      upload_url = @upload_url,
      upload_url_expires_at = @upload_url_expires_at,
      full_zip_url = @full_zip_url,
      error_message = @error_message,
      extracted_pages = @extracted_pages,
      total_pages = @total_pages,
      updated_at = @updated_at
    WHERE book_id = @book_id
      AND chunk_index = @chunk_index
      AND (@expected_chunk_id = '' OR id = @expected_chunk_id)
  `).run({
    book_id: bookId,
    chunk_index: chunkIndex,
    expected_chunk_id: expectedChunkId ?? '',
    state: patch.state ?? current.state,
    batch_id: patch.batchId ?? current.batchId,
    upload_url: patch.uploadUrl ?? current.uploadUrl,
    upload_url_expires_at: patch.uploadUrlExpiresAt ?? current.uploadUrlExpiresAt,
    full_zip_url: patch.fullZipUrl ?? current.fullZipUrl,
    error_message: patch.errorMessage ?? current.errorMessage,
    extracted_pages: patch.extractedPages ?? current.extractedPages,
    total_pages: patch.totalPages ?? current.totalPages,
    updated_at: patch.updatedAt ?? current.updatedAt,
  })

  return getBookshelfMineruChunk(bookId, chunkIndex)
}

export function refreshBookshelfMineruJobProgress(bookId: string) {
  const job = getBookshelfMineruJob(bookId)

  if (!job) {
    return null
  }

  const completedChunks = job.chunks.filter((chunk) => chunk.state === 'done').length
  const completedPages = job.chunks
    .filter((chunk) => chunk.state === 'done')
    .reduce((sum, chunk) => sum + (chunk.pageEnd - chunk.pageStart + 1), 0)
  const failedChunk = job.chunks.find((chunk) => chunk.state === 'failed')
  const runningChunk = job.chunks.find((chunk) =>
    ['uploading', 'waiting-file', 'pending', 'converting', 'running', 'downloading', 'post-processing'].includes(chunk.state),
  )
  const state = failedChunk
    ? 'failed'
    : completedChunks === job.totalChunks && job.totalChunks > 0
      ? 'done'
      : runningChunk?.state ?? job.state
  const now = new Date().toISOString()

  return updateBookshelfMineruJob(bookId, {
    state,
    completedPages,
    completedChunks,
    errorMessage: failedChunk?.errorMessage ?? '',
    updatedAt: now,
    finishedAt: state === 'done' || state === 'failed' ? now : '',
  })
}

export function getBookshelfMineruPagesPath(bookId: string) {
  return getBookshelfMineruJob(bookId)?.pagesJsonPath ?? ''
}

function listBookshelfMineruChunks(bookId: string) {
  const rows = getDatabase()
    .prepare(`
      SELECT *
      FROM bookshelf_mineru_job_chunks
      WHERE book_id = ?
      ORDER BY chunk_index ASC
    `)
    .all(bookId) as ChunkRow[]

  return rows.map(mapChunkRow)
}

function getBookshelfMineruChunk(bookId: string, chunkIndex: number) {
  const row = getDatabase()
    .prepare(`
      SELECT *
      FROM bookshelf_mineru_job_chunks
      WHERE book_id = @book_id AND chunk_index = @chunk_index
    `)
    .get({ book_id: bookId, chunk_index: chunkIndex }) as ChunkRow | undefined

  return row ? mapChunkRow(row) : null
}

function mapJobRow(row: JobRow): BookshelfMineruJobRecord {
  return {
    bookId: row.book_id,
    state: row.state,
    pagesJsonPath: row.pages_json_path,
    errorMessage: row.error_message,
    totalPages: row.total_pages,
    completedPages: row.completed_pages,
    totalChunks: row.total_chunks,
    completedChunks: row.completed_chunks,
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
  }
}

function mapChunkRow(row: ChunkRow): BookshelfMineruJobChunkRecord {
  return {
    id: row.id,
    bookId: row.book_id,
    chunkIndex: row.chunk_index,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    state: row.state,
    batchId: row.batch_id,
    uploadUrl: row.upload_url,
    uploadUrlExpiresAt: row.upload_url_expires_at,
    fullZipUrl: row.full_zip_url,
    errorMessage: row.error_message,
    extractedPages: row.extracted_pages,
    totalPages: row.total_pages,
    updatedAt: row.updated_at,
  }
}

function toChunkParams(item: BookshelfMineruJobChunkRecord) {
  return {
    id: item.id,
    book_id: item.bookId,
    chunk_index: item.chunkIndex,
    page_start: item.pageStart,
    page_end: item.pageEnd,
    state: item.state,
    batch_id: item.batchId,
    upload_url: item.uploadUrl,
    upload_url_expires_at: item.uploadUrlExpiresAt,
    full_zip_url: item.fullZipUrl,
    error_message: item.errorMessage,
    extracted_pages: item.extractedPages,
    total_pages: item.totalPages,
    updated_at: item.updatedAt,
  }
}
