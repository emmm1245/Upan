// 这个文件用于提供数据库连接入口并串联初始化流程。
import fs from 'node:fs'

import Database from 'better-sqlite3'

import { getRuntimePaths } from '../config/paths'
import {
  ensureAiApiBindingsTable,
  ensureAiFeatureBindingColumns,
  ensureAiMcpServersTable,
  ensureAiTemplateColumns,
  ensureBookshelfBookColumns,
  ensureBookshelfBookReadingSessionsTable,
  ensureBookshelfReaderAssistantSessionsTable,
  ensureBookshelfMineruTables,
  ensureBookshelfNotebookColumns,
  ensureCalendarEventColumns,
  ensureEnglishAiDictionaryTable,
  ensureGraduateDictionary,
  ensureMathDefaultTags,
  ensureMathItemColumns,
  ensureMathSolverColumns,
  ensureUAgentColumns,
} from './bootstrap'
import { applyDatabaseMigrations } from './migrations'
import { createCoreTables, ensureSchemaMetaTable } from './schema'

let database: Database.Database | null = null

function createDatabase() {
  const runtimePaths = getRuntimePaths()

  fs.mkdirSync(runtimePaths.dataDir, { recursive: true })
  fs.mkdirSync(runtimePaths.bookshelfNotebooksDir, { recursive: true })
  fs.mkdirSync(runtimePaths.bookshelfMineruDir, { recursive: true })
  fs.mkdirSync(runtimePaths.petAssetsDir, { recursive: true })
  fs.mkdirSync(runtimePaths.mathSolverUploadsDir, { recursive: true })

  const db = new Database(runtimePaths.databaseFile)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  createCoreTables(db)
  ensureSchemaMetaTable(db)
  ensureAiTemplateColumns(db)
  ensureAiApiBindingsTable(db)
  ensureAiMcpServersTable(db)
  ensureAiFeatureBindingColumns(db)
  ensureGraduateDictionary(db, runtimePaths.graduateSqlFile)
  ensureEnglishAiDictionaryTable(db)
  ensureMathItemColumns(db)
  ensureCalendarEventColumns(db)
  ensureMathDefaultTags(db)
  ensureMathSolverColumns(db)
  ensureUAgentColumns(db)
  ensureBookshelfBookColumns(db)
  ensureBookshelfBookReadingSessionsTable(db)
  ensureBookshelfReaderAssistantSessionsTable(db)
  ensureBookshelfMineruTables(db)
  ensureBookshelfNotebookColumns(db)
  applyDatabaseMigrations(db, runtimePaths)

  return db
}

export function getDatabase() {
  if (!database) {
    database = createDatabase()
  }

  return database
}

export function ensureDatabaseReady() {
  return getDatabase()
}

export function closeDatabase() {
  if (!database) {
    return
  }

  database.close()
  database = null
}
