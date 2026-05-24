// 这个文件用于封装用户自定义通用模块及其标签、条目的数据读写逻辑。
import { getDatabase } from '../../db/database'
import type {
  GenericItemQuery,
  GenericMistakeInput,
  GenericMistakeUpdateInput,
  GenericModuleInput,
  GenericPointInput,
  GenericPointUpdateInput,
  GenericTagInput,
  GenericTagQuery,
} from './validation'

export type GenericModuleRecord = {
  id: string
  name: string
  kind: 'generic'
  createdAt: string
  updatedAt: string
}

export type GenericTagRecord = {
  id: string
  moduleId: string
  name: string
  sort: number
  createdAt: string
}

export type GenericItemRecord = {
  id: string
  moduleId: string
  type: 'mistake' | 'point'
  contentMd: string
  answerMd: string
  source: 'manual'
  recordedAt: string
  tags: GenericTagRecord[]
  createdAt: string
  updatedAt: string
}

export type GenericItemListResult = {
  items: GenericItemRecord[]
  total: number
  page: number
  pageSize: number
}

export type GenericOverviewStats = {
  mistakeCount: number
  mistakeUpdatedAt: string
  pointCount: number
  pointUpdatedAt: string
  tagCount: number
  tagUpdatedAt: string
}

type GenericModuleRow = {
  id: string
  name: string
  kind: string
  created_at: string
  updated_at: string
}

type GenericTagRow = {
  id: string
  module_id: string
  name: string
  sort: number
  created_at: string
}

type GenericItemRow = {
  id: string
  module_id: string
  type: 'mistake' | 'point'
  content_md: string
  answer_md: string
  source: 'manual'
  recorded_at: string
  created_at: string
  updated_at: string
}

type GenericItemFilter = Omit<GenericItemQuery, 'page' | 'pageSize'> & {
  page?: number
  pageSize?: number
}

export function listGenericModules() {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT id, name, kind, created_at, updated_at
      FROM study_modules
      WHERE kind = 'generic'
      ORDER BY created_at ASC, id ASC
    `)
    .all() as GenericModuleRow[]

  return rows.map(mapGenericModuleRow)
}

export function getGenericModuleById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(`
      SELECT id, name, kind, created_at, updated_at
      FROM study_modules
      WHERE id = ? AND kind = 'generic'
    `)
    .get(id) as GenericModuleRow | undefined

  return row ? mapGenericModuleRow(row) : null
}

export function createGenericModule(id: string, input: GenericModuleInput, createdAt: string) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO study_modules (id, name, kind, created_at, updated_at)
      VALUES (@id, @name, 'generic', @created_at, @updated_at)
    `)
    .run({
      id,
      name: input.name,
      created_at: createdAt,
      updated_at: createdAt,
    })

  return getGenericModuleById(id)
}

export function updateGenericModule(id: string, input: GenericModuleInput, updatedAt: string) {
  const db = getDatabase()
  const result = db
    .prepare(`
      UPDATE study_modules
      SET name = @name,
          updated_at = @updated_at
      WHERE id = @id AND kind = 'generic'
    `)
    .run({
      id,
      name: input.name,
      updated_at: updatedAt,
    })

  return result.changes > 0 ? getGenericModuleById(id) : null
}

export function deleteGenericModule(id: string) {
  const db = getDatabase()
  const module = getGenericModuleById(id)

  if (!module) {
    return false
  }

  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM ai_feature_bindings WHERE feature_key = ?').run(getGenericTagSuggestFeatureKey(id))
    db.prepare('DELETE FROM ai_feature_bindings WHERE feature_key = ?').run(getGenericPointSensitivityFeatureKey(id))
    db.prepare('DELETE FROM study_modules WHERE id = ? AND kind = ?').run(id, 'generic')
  })

  transaction()
  return true
}

export function getGenericTagSuggestFeatureKey(moduleId: string) {
  return `generic.${moduleId}.tag-suggest`
}

export function getGenericPointSensitivityFeatureKey(moduleId: string) {
  return `generic.${moduleId}.point-sensitivity-generate`
}

export function getGenericOverviewStats(moduleId: string): GenericOverviewStats {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT type, COUNT(*) AS count, MAX(updated_at) AS updated_at
      FROM generic_items
      WHERE module_id = ?
      GROUP BY type
    `)
    .all(moduleId) as Array<{ type: string; count: number; updated_at: string | null }>
  const overviewMap = new Map(rows.map((row) => [row.type, row]))
  const tagRow = db
    .prepare('SELECT COUNT(*) AS count, MAX(created_at) AS updated_at FROM generic_tags WHERE module_id = ?')
    .get(moduleId) as { count: number; updated_at: string | null }

  return {
    mistakeCount: overviewMap.get('mistake')?.count ?? 0,
    mistakeUpdatedAt: overviewMap.get('mistake')?.updated_at ?? '',
    pointCount: overviewMap.get('point')?.count ?? 0,
    pointUpdatedAt: overviewMap.get('point')?.updated_at ?? '',
    tagCount: tagRow.count,
    tagUpdatedAt: tagRow.updated_at ?? '',
  }
}

export function listGenericTags(moduleId: string, query?: GenericTagQuery) {
  const db = getDatabase()
  const hasKeyword = Boolean(query?.keyword)
  const rows = db
    .prepare(`
      SELECT id, module_id, name, sort, created_at
      FROM generic_tags
      WHERE module_id = ?
      ${hasKeyword ? 'AND lower(name) LIKE lower(?)' : ''}
      ORDER BY sort ASC, created_at ASC, id ASC
    `)
    .all(...(hasKeyword ? [moduleId, `%${query?.keyword ?? ''}%`] : [moduleId])) as GenericTagRow[]

  return rows.map(mapGenericTagRow)
}

export function getGenericTagById(moduleId: string, id: string) {
  const db = getDatabase()
  const row = db
    .prepare(`
      SELECT id, module_id, name, sort, created_at
      FROM generic_tags
      WHERE module_id = ? AND id = ?
    `)
    .get(moduleId, id) as GenericTagRow | undefined

  return row ? mapGenericTagRow(row) : null
}

export function createGenericTag(moduleId: string, id: string, input: GenericTagInput, createdAt: string) {
  const db = getDatabase()
  const sortRow = db
    .prepare('SELECT COALESCE(MAX(sort), 0) AS maxSort FROM generic_tags WHERE module_id = ?')
    .get(moduleId) as { maxSort: number }

  db.prepare(`
      INSERT INTO generic_tags (id, module_id, name, sort, created_at)
      VALUES (@id, @module_id, @name, @sort, @created_at)
    `)
    .run({
      id,
      module_id: moduleId,
      name: input.name,
      sort: sortRow.maxSort + 1,
      created_at: createdAt,
    })

  return getGenericTagById(moduleId, id)
}

export function deleteGenericTag(moduleId: string, id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM generic_tags WHERE module_id = ? AND id = ?').run(moduleId, id)

  return result.changes > 0
}

export function listGenericTagsByIds(moduleId: string, tagIds: string[]) {
  if (tagIds.length === 0) {
    return []
  }

  const db = getDatabase()
  const placeholders = tagIds.map(() => '?').join(', ')
  const rows = db
    .prepare(`
      SELECT id, module_id, name, sort, created_at
      FROM generic_tags
      WHERE module_id = ? AND id IN (${placeholders})
      ORDER BY sort ASC, created_at ASC, id ASC
    `)
    .all(moduleId, ...tagIds) as GenericTagRow[]

  return rows.map(mapGenericTagRow)
}

export function listGenericTagsByNames(moduleId: string, tagNames: string[]) {
  if (tagNames.length === 0) {
    return []
  }

  const db = getDatabase()
  const placeholders = tagNames.map(() => '?').join(', ')
  const rows = db
    .prepare(`
      SELECT id, module_id, name, sort, created_at
      FROM generic_tags
      WHERE module_id = ? AND name IN (${placeholders})
      ORDER BY sort ASC, created_at ASC, id ASC
    `)
    .all(moduleId, ...tagNames) as GenericTagRow[]

  return rows.map(mapGenericTagRow)
}

export function hasAllGenericTags(moduleId: string, tagIds: string[]) {
  if (tagIds.length === 0) {
    return true
  }

  return listGenericTagsByIds(moduleId, tagIds).length === tagIds.length
}

export function createGenericMistake(moduleId: string, id: string, input: GenericMistakeInput, createdAt: string) {
  return createGenericItem({
    id,
    moduleId,
    type: 'mistake',
    contentMd: input.contentMd,
    answerMd: input.answerMd,
    recordedAt: input.recordedAt,
    tagIds: input.tagIds,
    createdAt,
    updatedAt: createdAt,
  })
}

export function createGenericPoint(moduleId: string, id: string, input: GenericPointInput, createdAt: string) {
  return createGenericItem({
    id,
    moduleId,
    type: 'point',
    contentMd: input.contentMd,
    answerMd: '',
    recordedAt: input.recordedAt,
    tagIds: input.tagIds,
    createdAt,
    updatedAt: createdAt,
  })
}

export function getGenericItemById(moduleId: string, id: string) {
  const db = getDatabase()
  const row = db
    .prepare(`
      SELECT id, module_id, type, content_md, answer_md, source, recorded_at, created_at, updated_at
      FROM generic_items
      WHERE module_id = ? AND id = ?
    `)
    .get(moduleId, id) as GenericItemRow | undefined

  return row ? mapGenericItemRow(row) : null
}

export function listGenericMistakes(moduleId: string, query: GenericItemFilter) {
  return listGenericItemsByTypes(moduleId, ['mistake'], query)
}

export function listGenericPoints(moduleId: string, query: GenericItemFilter) {
  return listGenericItemsByTypes(moduleId, ['point'], query)
}

export function updateGenericMistake(moduleId: string, id: string, input: GenericMistakeUpdateInput, updatedAt: string) {
  return updateGenericItem(moduleId, id, {
    contentMd: input.contentMd,
    answerMd: input.answerMd,
    recordedAt: input.recordedAt,
    updatedAt,
  })
}

export function updateGenericPoint(moduleId: string, id: string, input: GenericPointUpdateInput, updatedAt: string) {
  return updateGenericItem(moduleId, id, {
    contentMd: input.contentMd,
    recordedAt: input.recordedAt,
    updatedAt,
  })
}

export function deleteGenericItem(moduleId: string, id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM generic_items WHERE module_id = ? AND id = ?').run(moduleId, id)

  return result.changes > 0
}

function createGenericItem(input: {
  id: string
  moduleId: string
  type: 'mistake' | 'point'
  contentMd: string
  answerMd: string
  recordedAt: string
  tagIds: string[]
  createdAt: string
  updatedAt: string
}) {
  const db = getDatabase()
  const insertItem = db.prepare(`
    INSERT INTO generic_items (id, module_id, type, content_md, answer_md, source, recorded_at, created_at, updated_at)
    VALUES (@id, @module_id, @type, @content_md, @answer_md, 'manual', @recorded_at, @created_at, @updated_at)
  `)
  const insertTag = db.prepare(`
    INSERT INTO generic_item_tags (item_id, tag_id)
    VALUES (@item_id, @tag_id)
  `)

  const transaction = db.transaction(() => {
    insertItem.run({
      id: input.id,
      module_id: input.moduleId,
      type: input.type,
      content_md: input.contentMd,
      answer_md: input.answerMd,
      recorded_at: input.recordedAt,
      created_at: input.createdAt,
      updated_at: input.updatedAt,
    })

    for (const tagId of input.tagIds) {
      insertTag.run({
        item_id: input.id,
        tag_id: tagId,
      })
    }
  })

  transaction()
  return getGenericItemById(input.moduleId, input.id)
}

function updateGenericItem(moduleId: string, id: string, input: {
  contentMd?: string
  answerMd?: string
  recordedAt?: string
  updatedAt: string
}) {
  const db = getDatabase()
  const updates = ['updated_at = @updated_at']

  if (input.contentMd != null) {
    updates.push('content_md = @content_md')
  }

  if (input.answerMd != null) {
    updates.push('answer_md = @answer_md')
  }

  if (input.recordedAt != null) {
    updates.push('recorded_at = @recorded_at')
  }

  db.prepare(`
      UPDATE generic_items
      SET ${updates.join(', ')}
      WHERE module_id = @module_id AND id = @id
    `)
    .run({
      module_id: moduleId,
      id,
      content_md: input.contentMd,
      answer_md: input.answerMd,
      recorded_at: input.recordedAt,
      updated_at: input.updatedAt,
    })

  return getGenericItemById(moduleId, id)
}

function listGenericItemsByTypes(moduleId: string, types: Array<'mistake' | 'point'>, query: GenericItemFilter): GenericItemListResult {
  const db = getDatabase()
  const typePlaceholders = types.map(() => '?').join(', ')
  const whereParts = [`gi.module_id = ?`, `gi.type IN (${typePlaceholders})`]
  const params: unknown[] = [moduleId, ...types]

  if (query.keyword) {
    whereParts.push('(lower(gi.content_md) LIKE lower(?) OR lower(gi.answer_md) LIKE lower(?))')
    params.push(`%${query.keyword}%`, `%${query.keyword}%`)
  }

  if (query.tagIds.length > 0) {
    const placeholders = query.tagIds.map(() => '?').join(', ')
    whereParts.push(`
      gi.id IN (
        SELECT item_id
        FROM generic_item_tags
        WHERE tag_id IN (${placeholders})
        GROUP BY item_id
        HAVING COUNT(DISTINCT tag_id) = ?
      )
    `)
    params.push(...query.tagIds, query.tagIds.length)
  }

  if (query.dateRangeStart) {
    whereParts.push('gi.recorded_at >= ?')
    params.push(query.dateRangeStart)
  }

  if (query.dateRangeEnd) {
    whereParts.push('gi.recorded_at <= ?')
    params.push(query.dateRangeEnd)
  }

  const countRow = db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM generic_items gi
      WHERE ${whereParts.join(' AND ')}
    `)
    .get(...params) as { count: number }
  const page = query.page ?? 1
  const pageSize = query.pageSize ?? Math.max(countRow.count, 1)
  const offset = (page - 1) * pageSize
  const rows = db
    .prepare(`
      SELECT gi.id, gi.module_id, gi.type, gi.content_md, gi.answer_md, gi.source, gi.recorded_at, gi.created_at, gi.updated_at
      FROM generic_items gi
      WHERE ${whereParts.join(' AND ')}
      ORDER BY gi.recorded_at DESC, gi.created_at DESC, gi.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, pageSize, offset) as GenericItemRow[]

  return {
    items: rows.map(mapGenericItemRow),
    total: countRow.count,
    page,
    pageSize,
  }
}

function mapGenericModuleRow(row: GenericModuleRow): GenericModuleRecord {
  return {
    id: row.id,
    name: row.name,
    kind: 'generic',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapGenericTagRow(row: GenericTagRow): GenericTagRecord {
  return {
    id: row.id,
    moduleId: row.module_id,
    name: row.name,
    sort: row.sort,
    createdAt: row.created_at,
  }
}

function mapGenericItemRow(row: GenericItemRow): GenericItemRecord {
  return {
    id: row.id,
    moduleId: row.module_id,
    type: row.type,
    contentMd: row.content_md,
    answerMd: row.answer_md,
    source: row.source,
    recordedAt: row.recorded_at,
    tags: listTagsByItemId(row.module_id, row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function listTagsByItemId(moduleId: string, itemId: string) {
  const db = getDatabase()
  const rows = db
    .prepare(`
      SELECT t.id, t.module_id, t.name, t.sort, t.created_at
      FROM generic_item_tags gt
      JOIN generic_tags t ON t.id = gt.tag_id
      WHERE t.module_id = ? AND gt.item_id = ?
      ORDER BY t.sort ASC, t.created_at ASC, t.id ASC
    `)
    .all(moduleId, itemId) as GenericTagRow[]

  return rows.map(mapGenericTagRow)
}
