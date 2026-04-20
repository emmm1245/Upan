// 这个文件用于封装数学解题助手会话、消息与附件的数据读写逻辑。
import { getDatabase } from '../../db/database'

export type MathSolverSessionRecord = {
  id: string
  title: string
  status: 'active' | 'archived'
  featureKey: string
  templateId: string
  model: string
  supportsVision: boolean
  lastMessageAt: string
  createdAt: string
  updatedAt: string
  messageCount: number
}

export type MathSolverMessageRecord = {
  id: string
  sessionId: string
  role: 'user' | 'assistant' | 'system'
  parts: unknown[]
  status: 'done' | 'streaming' | 'error'
  errorMessage: string
  createdAt: string
  updatedAt: string
}

export type MathSolverAttachmentRecord = {
  id: string
  sessionId: string
  messageId: string
  type: 'image'
  fileName: string
  mimeType: string
  filePath: string
  fileSize: number
  createdAt: string
}

type MathSolverSessionRow = {
  id: string
  title: string
  status: 'active' | 'archived'
  feature_key: string
  template_id: string
  model: string
  supports_vision: number
  last_message_at: string
  created_at: string
  updated_at: string
}

type MathSolverMessageRow = {
  id: string
  session_id: string
  role: 'user' | 'assistant' | 'system'
  parts_json: string
  status: 'done' | 'streaming' | 'error'
  error_message: string
  created_at: string
  updated_at: string
}

type MathSolverAttachmentRow = {
  id: string
  session_id: string
  message_id: string
  type: 'image'
  file_name: string
  mime_type: string
  file_path: string
  file_size: number
  created_at: string
}

export function listMathSolverSessions() {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT id, title, status, feature_key, template_id, model, supports_vision, last_message_at, created_at, updated_at
        FROM math_solver_sessions
        ORDER BY last_message_at DESC, updated_at DESC, id DESC
      `,
    )
    .all() as MathSolverSessionRow[]

  return rows.map((row) => mapMathSolverSessionRow(row, countMathSolverMessagesBySessionId(row.id)))
}

export function getMathSolverSessionById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, title, status, feature_key, template_id, model, supports_vision, last_message_at, created_at, updated_at
        FROM math_solver_sessions
        WHERE id = ?
      `,
    )
    .get(id) as MathSolverSessionRow | undefined

  return row ? mapMathSolverSessionRow(row, countMathSolverMessagesBySessionId(row.id)) : null
}

export function createMathSolverSession(input: {
  id: string
  title: string
  featureKey: string
  templateId: string
  model: string
  supportsVision: boolean
  createdAt: string
}) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO math_solver_sessions (
        id,
        title,
        status,
        feature_key,
        template_id,
        model,
        supports_vision,
        last_message_at,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @title,
        'active',
        @feature_key,
        @template_id,
        @model,
        @supports_vision,
        @last_message_at,
        @created_at,
        @updated_at
      )
    `,
  ).run({
    id: input.id,
    title: input.title,
    feature_key: input.featureKey,
    template_id: input.templateId,
    model: input.model,
    supports_vision: input.supportsVision ? 1 : 0,
    last_message_at: input.createdAt,
    created_at: input.createdAt,
    updated_at: input.createdAt,
  })

  return getMathSolverSessionById(input.id)
}

export function updateMathSolverSession(id: string, input: {
  title?: string
  templateId: string
  model: string
  supportsVision: boolean
  lastMessageAt: string
  updatedAt: string
}) {
  const db = getDatabase()
  const updates = [
    'template_id = @template_id',
    'model = @model',
    'supports_vision = @supports_vision',
    'last_message_at = @last_message_at',
    'updated_at = @updated_at',
  ]

  if (typeof input.title === 'string') {
    updates.unshift('title = @title')
  }

  db.prepare(
    `
      UPDATE math_solver_sessions
      SET ${updates.join(', ')}
      WHERE id = @id
    `,
  ).run({
    id,
    title: input.title,
    template_id: input.templateId,
    model: input.model,
    supports_vision: input.supportsVision ? 1 : 0,
    last_message_at: input.lastMessageAt,
    updated_at: input.updatedAt,
  })

  return getMathSolverSessionById(id)
}

export function deleteMathSolverSession(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM math_solver_sessions WHERE id = ?').run(id)

  return result.changes > 0
}

export function listMathSolverMessages(sessionId: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT id, session_id, role, parts_json, status, error_message, created_at, updated_at
        FROM math_solver_messages
        WHERE session_id = ?
        ORDER BY created_at ASC, id ASC
      `,
    )
    .all(sessionId) as MathSolverMessageRow[]

  return rows.map(mapMathSolverMessageRow)
}

export function getMathSolverMessageById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, session_id, role, parts_json, status, error_message, created_at, updated_at
        FROM math_solver_messages
        WHERE id = ?
      `,
    )
    .get(id) as MathSolverMessageRow | undefined

  return row ? mapMathSolverMessageRow(row) : null
}

export function createMathSolverMessage(input: {
  id: string
  sessionId: string
  role: 'user' | 'assistant' | 'system'
  parts: unknown[]
  status: 'done' | 'streaming' | 'error'
  errorMessage?: string
  createdAt: string
  updatedAt: string
}) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO math_solver_messages (
        id,
        session_id,
        role,
        parts_json,
        status,
        error_message,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @session_id,
        @role,
        @parts_json,
        @status,
        @error_message,
        @created_at,
        @updated_at
      )
    `,
  ).run({
    id: input.id,
    session_id: input.sessionId,
    role: input.role,
    parts_json: JSON.stringify(input.parts),
    status: input.status,
    error_message: input.errorMessage ?? '',
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })

  return getMathSolverMessageById(input.id)
}

export function createMathSolverAttachment(input: {
  id: string
  sessionId: string
  messageId: string
  type: 'image'
  fileName: string
  mimeType: string
  filePath: string
  fileSize: number
  createdAt: string
}) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO math_solver_attachments (
        id,
        session_id,
        message_id,
        type,
        file_name,
        mime_type,
        file_path,
        file_size,
        created_at
      )
      VALUES (
        @id,
        @session_id,
        @message_id,
        @type,
        @file_name,
        @mime_type,
        @file_path,
        @file_size,
        @created_at
      )
    `,
  ).run({
    id: input.id,
    session_id: input.sessionId,
    message_id: input.messageId,
    type: input.type,
    file_name: input.fileName,
    mime_type: input.mimeType,
    file_path: input.filePath,
    file_size: input.fileSize,
    created_at: input.createdAt,
  })

  return getMathSolverAttachmentById(input.id)
}

export function listMathSolverAttachmentsBySessionId(sessionId: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT id, session_id, message_id, type, file_name, mime_type, file_path, file_size, created_at
        FROM math_solver_attachments
        WHERE session_id = ?
        ORDER BY created_at ASC, id ASC
      `,
    )
    .all(sessionId) as MathSolverAttachmentRow[]

  return rows.map(mapMathSolverAttachmentRow)
}

function getMathSolverAttachmentById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, session_id, message_id, type, file_name, mime_type, file_path, file_size, created_at
        FROM math_solver_attachments
        WHERE id = ?
      `,
    )
    .get(id) as MathSolverAttachmentRow | undefined

  return row ? mapMathSolverAttachmentRow(row) : null
}

function countMathSolverMessagesBySessionId(sessionId: string) {
  const db = getDatabase()
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM math_solver_messages WHERE session_id = ?')
    .get(sessionId) as { count: number }

  return row.count
}

function mapMathSolverSessionRow(row: MathSolverSessionRow, messageCount: number): MathSolverSessionRecord {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    featureKey: row.feature_key,
    templateId: row.template_id,
    model: row.model,
    supportsVision: Boolean(row.supports_vision),
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount,
  }
}

function mapMathSolverMessageRow(row: MathSolverMessageRow): MathSolverMessageRecord {
  let parts: unknown[] = []

  try {
    const parsed = JSON.parse(row.parts_json) as unknown
    parts = Array.isArray(parsed) ? parsed : []
  } catch {
    parts = []
  }

  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    parts,
    status: row.status,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapMathSolverAttachmentRow(row: MathSolverAttachmentRow): MathSolverAttachmentRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    messageId: row.message_id,
    type: row.type,
    fileName: row.file_name,
    mimeType: row.mime_type,
    filePath: row.file_path,
    fileSize: row.file_size,
    createdAt: row.created_at,
  }
}
