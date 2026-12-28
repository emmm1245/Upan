// 这个文件用于封装 UAgent 会话、运行与事件的最小持久化读写逻辑。
import { getDatabase } from '../../db/database'

export type UAgentSessionStatus = 'active' | 'archived'
export type UAgentRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
export type UAgentRunEventType =
  | 'user-message'
  | 'run-created'
  | 'mcp-attached'
  | 'mcp-failed'
  | 'history-normalized'
  | 'subagent-started'
  | 'subagent-finished'
  | 'subagent-failed'
  | 'step-start'
  | 'step-finish'
  | 'approval'
  | 'tool-use'
  | 'tool-result'
  | 'assistant-output'
  | 'run-completed'
  | 'run-failed'
  | 'run-cancelled'

export type UAgentSessionRecord = {
  projectId: string
  approvalMode: 'read' | 'review' | 'auto'
  id: string
  title: string
  status: UAgentSessionStatus
  featureKey: string
  todos: UAgentTodoRecord[]
  templateId: string
  model: string
  lastRunId: string
  lastRunStatus: UAgentRunStatus | ''
  lastMessageAt: string
  createdAt: string
  updatedAt: string
  runCount: number
}

export type UAgentRunRecord = {
  id: string
  sessionId: string
  status: UAgentRunStatus
  userPrompt: string
  featureKey: string
  templateId: string
  model: string
  outputFile: string
  outputOffset: number
  stepCount: number
  errorMessage: string
  startedAt: string
  finishedAt: string
  createdAt: string
  updatedAt: string
}

export type UAgentRunEventRecord<TPayload = Record<string, unknown>> = {
  id: string
  runId: string
  sessionId: string
  type: UAgentRunEventType
  seq: number
  stepNumber: number | null
  payload: TPayload
  createdAt: string
}

export type UAgentTodoStatus = 'pending' | 'in_progress' | 'completed'

export type UAgentTodoRecord = {
  content: string
  activeForm: string
  status: UAgentTodoStatus
}

type UAgentSessionRow = {
  project_id: string | null
  approval_mode: UAgentSessionRecord['approvalMode']
  id: string
  title: string
  status: UAgentSessionStatus
  feature_key: string
  todo_json: string
  template_id: string
  model: string
  last_run_id: string
  last_run_status: UAgentRunStatus | ''
  last_message_at: string
  created_at: string
  updated_at: string
}

type UAgentRunRow = {
  id: string
  session_id: string
  status: UAgentRunStatus
  user_prompt: string
  feature_key: string
  template_id: string
  model: string
  output_file: string
  output_offset: number
  step_count: number
  error_message: string
  started_at: string
  finished_at: string
  created_at: string
  updated_at: string
}

type UAgentRunEventRow = {
  id: string
  run_id: string
  session_id: string
  type: UAgentRunEventType
  seq: number
  step_number: number | null
  payload_json: string
  created_at: string
}

export function listUAgentSessions() {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT id, project_id, approval_mode, title, status, feature_key, todo_json, template_id, model, last_run_id, last_run_status, last_message_at, created_at, updated_at
      FROM uagent_sessions
      ORDER BY last_message_at DESC, updated_at DESC, id DESC
    `).all() as UAgentSessionRow[]

  return rows.map((row) => mapUAgentSessionRow(row, countUAgentRunsBySessionId(row.id)))
}

export function getUAgentSessionById(id: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT id, project_id, approval_mode, title, status, feature_key, todo_json, template_id, model, last_run_id, last_run_status, last_message_at, created_at, updated_at
      FROM uagent_sessions
      WHERE id = ?
    `).get(id) as UAgentSessionRow | undefined

  return row ? mapUAgentSessionRow(row, countUAgentRunsBySessionId(row.id)) : null
}

export function createUAgentSession(input: {
  projectId?: string
  id: string
  title: string
  featureKey: string
  templateId: string
  model: string
  createdAt: string
}) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO uagent_sessions (
        project_id,
        id,
        title,
        status,
        feature_key,
        todo_json,
        template_id,
        model,
        last_run_id,
        last_run_status,
        last_message_at,
        created_at,
        updated_at
      )
      VALUES (
        @project_id,
        @id,
        @title,
        'active',
        @feature_key,
        '[]',
        @template_id,
        @model,
        '',
        '',
        @last_message_at,
        @created_at,
        @updated_at
      )
    `).run({
    id: input.id,
    project_id: input.projectId || null,
    title: input.title,
    feature_key: input.featureKey,
    template_id: input.templateId,
    model: input.model,
    last_message_at: input.createdAt,
    created_at: input.createdAt,
    updated_at: input.createdAt,
  })

  return getUAgentSessionById(input.id)
}

export function updateUAgentSession(id: string, input: {
  title?: string
  status?: UAgentSessionStatus
  todos?: UAgentTodoRecord[]
  templateId?: string
  model?: string
  lastRunId?: string
  lastRunStatus?: UAgentRunStatus | ''
  lastMessageAt: string
  updatedAt: string
}) {
  const db = getDatabase()
  const updates = [
    'last_message_at = @last_message_at',
    'updated_at = @updated_at',
  ]

  if (typeof input.title === 'string') {
    updates.unshift('title = @title')
  }

  if (typeof input.status === 'string') {
    updates.push('status = @status')
  }

  if (Array.isArray(input.todos)) {
    updates.push('todo_json = @todo_json')
  }

  if (typeof input.templateId === 'string') {
    updates.push('template_id = @template_id')
  }

  if (typeof input.model === 'string') {
    updates.push('model = @model')
  }

  if (typeof input.lastRunId === 'string') {
    updates.push('last_run_id = @last_run_id')
  }

  if (typeof input.lastRunStatus === 'string') {
    updates.push('last_run_status = @last_run_status')
  }

  db.prepare(`
      UPDATE uagent_sessions
      SET ${updates.join(', ')}
      WHERE id = @id
    `).run({
    id,
    title: input.title,
    status: input.status,
    todo_json: Array.isArray(input.todos) ? JSON.stringify(input.todos) : undefined,
    template_id: input.templateId,
    model: input.model,
    last_run_id: input.lastRunId,
    last_run_status: input.lastRunStatus,
    last_message_at: input.lastMessageAt,
    updated_at: input.updatedAt,
  })

  return getUAgentSessionById(id)
}

export function deleteUAgentSession(id: string) {
  const db = getDatabase()
  db.prepare('DELETE FROM uagent_files WHERE scope = ?').run('session/' + id)
  db.prepare('DELETE FROM uagent_file_versions WHERE scope = ?').run('session/' + id)
  db.prepare('DELETE FROM uagent_read_grants WHERE scope = ?').run('session/' + id)
  const result = db.prepare('DELETE FROM uagent_sessions WHERE id = ?').run(id)

  return result.changes > 0
}

export function createUAgentRun(input: {
  id: string
  sessionId: string
  status: UAgentRunStatus
  userPrompt: string
  featureKey: string
  templateId: string
  model: string
  outputFile?: string
  outputOffset?: number
  stepCount?: number
  errorMessage?: string
  startedAt: string
  finishedAt?: string
  createdAt: string
  updatedAt: string
}) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO uagent_runs (
        id,
        session_id,
        status,
        user_prompt,
        feature_key,
        template_id,
        model,
        output_file,
        output_offset,
        step_count,
        error_message,
        started_at,
        finished_at,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @session_id,
        @status,
        @user_prompt,
        @feature_key,
        @template_id,
        @model,
        @output_file,
        @output_offset,
        @step_count,
        @error_message,
        @started_at,
        @finished_at,
        @created_at,
        @updated_at
      )
    `).run({
    id: input.id,
    session_id: input.sessionId,
    status: input.status,
    user_prompt: input.userPrompt,
    feature_key: input.featureKey,
    template_id: input.templateId,
    model: input.model,
    output_file: input.outputFile ?? '',
    output_offset: input.outputOffset ?? 0,
    step_count: input.stepCount ?? 0,
    error_message: input.errorMessage ?? '',
    started_at: input.startedAt,
    finished_at: input.finishedAt ?? '',
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })

  return getUAgentRunById(input.id)
}

export function getUAgentRunById(id: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT id, session_id, status, user_prompt, feature_key, template_id, model, output_file, output_offset, step_count, error_message, started_at, finished_at, created_at, updated_at
      FROM uagent_runs
      WHERE id = ?
    `).get(id) as UAgentRunRow | undefined

  return row ? mapUAgentRunRow(row) : null
}

export function listUAgentRunsBySessionId(sessionId: string) {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT id, session_id, status, user_prompt, feature_key, template_id, model, output_file, output_offset, step_count, error_message, started_at, finished_at, created_at, updated_at
      FROM uagent_runs
      WHERE session_id = ?
      ORDER BY started_at DESC, id DESC
    `).all(sessionId) as UAgentRunRow[]

  return rows.map(mapUAgentRunRow)
}

export function updateUAgentRun(id: string, input: {
  status?: UAgentRunStatus
  outputFile?: string
  outputOffset?: number
  stepCount?: number
  errorMessage?: string
  finishedAt?: string
  updatedAt: string
}) {
  const db = getDatabase()
  const updates = ['updated_at = @updated_at']

  if (typeof input.status === 'string') {
    updates.push('status = @status')
  }

  if (typeof input.outputFile === 'string') {
    updates.push('output_file = @output_file')
  }

  if (typeof input.outputOffset === 'number') {
    updates.push('output_offset = @output_offset')
  }

  if (typeof input.stepCount === 'number') {
    updates.push('step_count = @step_count')
  }

  if (typeof input.errorMessage === 'string') {
    updates.push('error_message = @error_message')
  }

  if (typeof input.finishedAt === 'string') {
    updates.push('finished_at = @finished_at')
  }

  db.prepare(`
      UPDATE uagent_runs
      SET ${updates.join(', ')}
      WHERE id = @id
    `).run({
    id,
    status: input.status,
    output_file: input.outputFile,
    output_offset: input.outputOffset,
    step_count: input.stepCount,
    error_message: input.errorMessage,
    finished_at: input.finishedAt,
    updated_at: input.updatedAt,
  })

  return getUAgentRunById(id)
}

export function createUAgentRunEvent<TPayload extends Record<string, unknown>>(input: {
  id: string
  runId: string
  sessionId: string
  type: UAgentRunEventType
  seq: number
  stepNumber?: number | null
  payload?: TPayload
  createdAt: string
}) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO uagent_run_events (
        id,
        run_id,
        session_id,
        type,
        seq,
        step_number,
        payload_json,
        created_at
      )
      VALUES (
        @id,
        @run_id,
        @session_id,
        @type,
        @seq,
        @step_number,
        @payload_json,
        @created_at
      )
    `).run({
    id: input.id,
    run_id: input.runId,
    session_id: input.sessionId,
    type: input.type,
    seq: input.seq,
    step_number: input.stepNumber ?? null,
    payload_json: JSON.stringify(input.payload ?? {}),
    created_at: input.createdAt,
  })

  return getUAgentRunEventById(input.id) as UAgentRunEventRecord<TPayload> | null
}

export function listUAgentRunEvents(runId: string) {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT id, run_id, session_id, type, seq, step_number, payload_json, created_at
      FROM uagent_run_events
      WHERE run_id = ?
      ORDER BY seq ASC, id ASC
    `).all(runId) as UAgentRunEventRow[]

  return rows.map(mapUAgentRunEventRow)
}

export function getNextUAgentRunEventSeq(runId: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT COALESCE(MAX(seq), 0) AS max_seq
      FROM uagent_run_events
      WHERE run_id = ?
    `).get(runId) as { max_seq: number }

  return row.max_seq + 1
}

function getUAgentRunEventById(id: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT id, run_id, session_id, type, seq, step_number, payload_json, created_at
      FROM uagent_run_events
      WHERE id = ?
    `).get(id) as UAgentRunEventRow | undefined

  return row ? mapUAgentRunEventRow(row) : null
}

function countUAgentRunsBySessionId(sessionId: string) {
  const db = getDatabase()
  const row = db.prepare('SELECT COUNT(*) AS count FROM uagent_runs WHERE session_id = ?').get(sessionId) as { count: number }

  return row.count
}

function mapUAgentSessionRow(row: UAgentSessionRow, runCount: number): UAgentSessionRecord {
  return {
    id: row.id,
    projectId: row.project_id ?? '',
    approvalMode: row.approval_mode,
    title: row.title,
    status: row.status,
    featureKey: row.feature_key,
    todos: parseTodoJson(row.todo_json),
    templateId: row.template_id,
    model: row.model,
    lastRunId: row.last_run_id,
    lastRunStatus: row.last_run_status,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    runCount,
  }
}

function mapUAgentRunRow(row: UAgentRunRow): UAgentRunRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    status: row.status,
    userPrompt: row.user_prompt,
    featureKey: row.feature_key,
    templateId: row.template_id,
    model: row.model,
    outputFile: row.output_file,
    outputOffset: row.output_offset,
    stepCount: row.step_count,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function parseTodoJson(input: string): UAgentTodoRecord[] {
  try {
    const parsed = JSON.parse(input)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.flatMap((item) => {
      if (typeof item !== 'object' || item === null) {
        return []
      }

      const record = item as Record<string, unknown>
      const content = typeof record.content === 'string' ? record.content.trim() : ''
      const activeForm = typeof record.activeForm === 'string' ? record.activeForm.trim() : ''
      const status = record.status

      if (
        !content ||
        !activeForm ||
        (status !== 'pending' && status !== 'in_progress' && status !== 'completed')
      ) {
        return []
      }

      return [{
        content,
        activeForm,
        status,
      } satisfies UAgentTodoRecord]
    })
  } catch {
    return []
  }
}

function mapUAgentRunEventRow(row: UAgentRunEventRow): UAgentRunEventRecord {
  let payload: Record<string, unknown> = {}

  try {
    const parsed = JSON.parse(row.payload_json) as unknown
    payload = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {}
  } catch {
    payload = {}
  }

  return {
    id: row.id,
    runId: row.run_id,
    sessionId: row.session_id,
    type: row.type,
    seq: row.seq,
    stepNumber: row.step_number,
    payload,
    createdAt: row.created_at,
  }
}
