// 这个文件用于封装 UAgent 定时任务的最小持久化读写逻辑。
import { getDatabase } from '../../db/database'

export type UAgentScheduleTaskType = 'daily' | 'weekly'

export type UAgentScheduleTaskRecord = {
  id: string
  name: string
  scheduleType: UAgentScheduleTaskType
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
  lastRunDay: string
  lastSessionId: string
  createdAt: string
  updatedAt: string
}

type UAgentScheduleTaskRow = {
  id: string
  name: string
  schedule_type: UAgentScheduleTaskType
  time_hm: string
  weekday: number
  prompt: string
  enabled: number
  last_run_day: string
  last_session_id: string
  created_at: string
  updated_at: string
}

export function listUAgentScheduleTasks() {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT id, name, schedule_type, time_hm, weekday, prompt, enabled, last_run_day, last_session_id, created_at, updated_at
      FROM uagent_schedule_tasks
      ORDER BY updated_at DESC, id DESC
    `).all() as UAgentScheduleTaskRow[]

  return rows.map(mapUAgentScheduleTaskRow)
}

export function getUAgentScheduleTaskById(id: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT id, name, schedule_type, time_hm, weekday, prompt, enabled, last_run_day, last_session_id, created_at, updated_at
      FROM uagent_schedule_tasks
      WHERE id = ?
    `).get(id) as UAgentScheduleTaskRow | undefined

  return row ? mapUAgentScheduleTaskRow(row) : null
}

export function createUAgentScheduleTask(input: {
  id: string
  name: string
  scheduleType: UAgentScheduleTaskType
  timeHm: string
  weekday: number | null
  prompt: string
  enabled: boolean
  createdAt: string
}) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO uagent_schedule_tasks (
        id,
        name,
        schedule_type,
        time_hm,
        weekday,
        prompt,
        enabled,
        last_run_day,
        last_session_id,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @name,
        @schedule_type,
        @time_hm,
        @weekday,
        @prompt,
        @enabled,
        '',
        '',
        @created_at,
        @updated_at
      )
    `).run({
    id: input.id,
    name: input.name,
    schedule_type: input.scheduleType,
    time_hm: input.timeHm,
    weekday: input.weekday ?? -1,
    prompt: input.prompt,
    enabled: input.enabled ? 1 : 0,
    created_at: input.createdAt,
    updated_at: input.createdAt,
  })

  return getUAgentScheduleTaskById(input.id)
}

export function updateUAgentScheduleTask(id: string, input: {
  name?: string
  scheduleType?: UAgentScheduleTaskType
  timeHm?: string
  weekday?: number | null
  prompt?: string
  enabled?: boolean
  lastRunDay?: string
  lastSessionId?: string
  updatedAt: string
}) {
  const db = getDatabase()
  const updates = ['updated_at = @updated_at']

  if (typeof input.name === 'string') {
    updates.push('name = @name')
  }

  if (typeof input.scheduleType === 'string') {
    updates.push('schedule_type = @schedule_type')
  }

  if (typeof input.timeHm === 'string') {
    updates.push('time_hm = @time_hm')
  }

  if (typeof input.weekday === 'number' || input.weekday === null) {
    updates.push('weekday = @weekday')
  }

  if (typeof input.prompt === 'string') {
    updates.push('prompt = @prompt')
  }

  if (typeof input.enabled === 'boolean') {
    updates.push('enabled = @enabled')
  }

  if (typeof input.lastRunDay === 'string') {
    updates.push('last_run_day = @last_run_day')
  }

  if (typeof input.lastSessionId === 'string') {
    updates.push('last_session_id = @last_session_id')
  }

  db.prepare(`
      UPDATE uagent_schedule_tasks
      SET ${updates.join(', ')}
      WHERE id = @id
    `).run({
    id,
    name: input.name,
    schedule_type: input.scheduleType,
    time_hm: input.timeHm,
    weekday: typeof input.weekday === 'number' ? input.weekday : (input.weekday === null ? -1 : undefined),
    prompt: input.prompt,
    enabled: typeof input.enabled === 'boolean' ? (input.enabled ? 1 : 0) : undefined,
    last_run_day: input.lastRunDay,
    last_session_id: input.lastSessionId,
    updated_at: input.updatedAt,
  })

  return getUAgentScheduleTaskById(id)
}

export function deleteUAgentScheduleTask(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM uagent_schedule_tasks WHERE id = ?').run(id)

  return result.changes > 0
}

function mapUAgentScheduleTaskRow(row: UAgentScheduleTaskRow): UAgentScheduleTaskRecord {
  return {
    id: row.id,
    name: row.name,
    scheduleType: row.schedule_type,
    timeHm: row.time_hm,
    weekday: Number.isInteger(row.weekday) && row.weekday >= 0 && row.weekday <= 6 ? row.weekday : null,
    prompt: row.prompt,
    enabled: row.enabled === 1,
    lastRunDay: row.last_run_day,
    lastSessionId: row.last_session_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
