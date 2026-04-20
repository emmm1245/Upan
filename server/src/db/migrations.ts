// 这个文件用于管理数据库 schema 版本和升级迁移逻辑。
import fs from 'node:fs'
import path from 'node:path'

import Database from 'better-sqlite3'

import type { RuntimePaths } from '../config/paths'

export const LATEST_SCHEMA_VERSION = 4

export function applyDatabaseMigrations(db: Database.Database, runtimePaths: RuntimePaths) {
  const currentVersion = getSchemaVersion(db)

  if (currentVersion < 1) {
    migrateAssetPathsToRelativeStorage(db, runtimePaths)
    setSchemaVersion(db, 1)
  }

  if (getSchemaVersion(db) < LATEST_SCHEMA_VERSION) {
    setSchemaVersion(db, LATEST_SCHEMA_VERSION)
  }
}

function getSchemaVersion(db: Database.Database) {
  const row = db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get() as { value: string } | undefined

  if (!row) {
    return 0
  }

  const parsed = Number(row.value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0
}

function setSchemaVersion(db: Database.Database, version: number) {
  db.prepare(`
      INSERT INTO app_meta (key, value)
      VALUES ('schema_version', @value)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run({
    value: String(version),
  })
}

function migrateAssetPathsToRelativeStorage(db: Database.Database, runtimePaths: RuntimePaths) {
  const bookshelfRows = db.prepare(`
      SELECT id, file_path, thumbnail_path
      FROM bookshelf_books
    `).all() as Array<{
    id: string
    file_path: string
    thumbnail_path: string
  }>
  const mathAttachmentRows = db.prepare(`
      SELECT id, file_path
      FROM math_solver_attachments
    `).all() as Array<{
    id: string
    file_path: string
  }>

  const bookshelfUpdates = bookshelfRows
    .map((row) => {
      const nextFilePath = toRelativeStoragePath(row.file_path, runtimePaths.bookshelfFilesDir)
      const nextThumbnailPath = toRelativeStoragePath(row.thumbnail_path, runtimePaths.bookshelfThumbnailsDir)

      if (nextFilePath === row.file_path && nextThumbnailPath === row.thumbnail_path) {
        return null
      }

      return {
        id: row.id,
        file_path: nextFilePath,
        thumbnail_path: nextThumbnailPath,
      }
    })
    .filter((item): item is { id: string; file_path: string; thumbnail_path: string } => Boolean(item))
  const mathAttachmentUpdates = mathAttachmentRows
    .map((row) => {
      const nextFilePath = toRelativeStoragePath(row.file_path, runtimePaths.mathSolverUploadsDir)

      if (nextFilePath === row.file_path) {
        return null
      }

      return {
        id: row.id,
        file_path: nextFilePath,
      }
    })
    .filter((item): item is { id: string; file_path: string } => Boolean(item))

  if (bookshelfUpdates.length === 0 && mathAttachmentUpdates.length === 0) {
    return
  }

  backupDatabaseBeforeMigration(db, runtimePaths.backupDir)

  const updateBookshelfBook = db.prepare(`
      UPDATE bookshelf_books
      SET file_path = @file_path, thumbnail_path = @thumbnail_path
      WHERE id = @id
    `)
  const updateMathAttachment = db.prepare(`
      UPDATE math_solver_attachments
      SET file_path = @file_path
      WHERE id = @id
    `)

  const applyMigration = db.transaction(() => {
    bookshelfUpdates.forEach((item) => {
      updateBookshelfBook.run(item)
    })

    mathAttachmentUpdates.forEach((item) => {
      updateMathAttachment.run(item)
    })
  })

  applyMigration()
}

function backupDatabaseBeforeMigration(db: Database.Database, backupDir: string) {
  fs.mkdirSync(backupDir, { recursive: true })

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = path.join(backupDir, `upan-pre-path-migration-${stamp}.db`)
  const escapedBackupFile = backupFile.replace(/'/g, "''")

  db.exec(`VACUUM INTO '${escapedBackupFile}'`)
}

function toRelativeStoragePath(storedPath: string, baseDirectory: string) {
  if (!storedPath || !path.isAbsolute(storedPath)) {
    return normalizeStoragePath(storedPath)
  }

  const relativePath = path.relative(baseDirectory, storedPath)

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return normalizeStoragePath(storedPath)
  }

  return normalizeStoragePath(relativePath)
}

function normalizeStoragePath(storedPath: string) {
  return storedPath.split(path.sep).join('/').replace(/^\/+/, '')
}
