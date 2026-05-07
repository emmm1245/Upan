// 这个文件用于封装数学模块的标签、错题和知识点数据读写逻辑。
import { getDatabase } from '../../db/database'
import type {
  MathAiFavoriteInput,
  MathGeneratedFavoriteUpdateInput,
  MathItemQuery,
  MathMistakeInput,
  MathMistakeUpdateInput,
  MathPointInput,
  MathPointUpdateInput,
  MathTagInput,
  MathTagQuery,
} from './validation'
import { applySm2Review, calculateReviewWeight, type MathReviewRating, type MathReviewStatsRecord } from './sm2'

export type MathTagRecord = {
  id: string
  name: string
  sort: number
  createdAt: string
}

export type MathItemRecord = {
  id: string
  type: 'mistake' | 'point' | 'generated_favorite'
  contentMd: string
  answerMd: string
  pitfallMd: string
  source: 'manual' | 'ai'
  recordedAt: string
  tags: MathTagRecord[]
  createdAt: string
  updatedAt: string
}

export type MathItemListResult = {
  items: MathItemRecord[]
  total: number
  page: number
  pageSize: number
}

export type MathPracticeItemRecord = MathItemRecord & {
  reviewStats: MathReviewStatsRecord
}

export type MathOverviewStats = {
  mistakeCount: number
  mistakeUpdatedAt: string
  pointCount: number
  pointUpdatedAt: string
  favoriteCount: number
  tagCount: number
  tagUpdatedAt: string
}

type MathTagRow = {
  id: string
  name: string
  sort: number
  created_at: string
}

type MathItemRow = {
  id: string
  type: 'mistake' | 'point' | 'generated_favorite'
  content_md: string
  answer_md: string
  pitfall_md: string
  source: 'manual' | 'ai'
  recorded_at: string
  created_at: string
  updated_at: string
}

type MathItemFilter = Omit<MathItemQuery, 'page' | 'pageSize'> & {
  dateRangeStart?: string
  dateRangeEnd?: string
  page?: number
  pageSize?: number
}

type MathReviewStatsRow = {
  item_id: string
  repetitions: number
  interval_days: number
  ease_factor: number
  next_review_at: string | null
  last_reviewed_at: string | null
  last_quality: number | null
}

export function getMathOverviewStats(): MathOverviewStats {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT type, COUNT(*) AS count, MAX(updated_at) AS updated_at
        FROM math_items
        GROUP BY type
      `,
    )
    .all() as Array<{ type: string; count: number; updated_at: string | null }>

  const overviewMap = new Map(rows.map((row) => [row.type, row]))
  const tagRow = db
    .prepare('SELECT COUNT(*) AS count, MAX(created_at) AS updated_at FROM math_tags')
    .get() as { count: number; updated_at: string | null }

  return {
    mistakeCount: overviewMap.get('mistake')?.count ?? 0,
    mistakeUpdatedAt: overviewMap.get('mistake')?.updated_at ?? '',
    pointCount: overviewMap.get('point')?.count ?? 0,
    pointUpdatedAt: overviewMap.get('point')?.updated_at ?? '',
    favoriteCount: overviewMap.get('generated_favorite')?.count ?? 0,
    tagCount: tagRow.count,
    tagUpdatedAt: tagRow.updated_at ?? '',
  }
}

export function listMathTags(query?: MathTagQuery) {
  const db = getDatabase()
  const hasKeyword = Boolean(query?.keyword)
  const rows = db
    .prepare(
      `
        SELECT id, name, sort, created_at
        FROM math_tags
        ${hasKeyword ? 'WHERE lower(name) LIKE lower(?)' : ''}
        ORDER BY sort ASC, created_at ASC, id ASC
      `,
    )
    .all(...(hasKeyword ? [`%${query?.keyword ?? ''}%`] : [])) as MathTagRow[]

  return rows.map(mapMathTagRow)
}

export function getMathTagById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, name, sort, created_at
        FROM math_tags
        WHERE id = ?
      `,
    )
    .get(id) as MathTagRow | undefined

  return row ? mapMathTagRow(row) : null
}

export function createMathTag(id: string, input: MathTagInput, createdAt: string) {
  const db = getDatabase()
  const sortRow = db.prepare('SELECT COALESCE(MAX(sort), 0) AS maxSort FROM math_tags').get() as { maxSort: number }

  db.prepare(
    `
      INSERT INTO math_tags (id, name, sort, created_at)
      VALUES (@id, @name, @sort, @created_at)
    `,
  ).run({
    id,
    name: input.name,
    sort: sortRow.maxSort + 1,
    created_at: createdAt,
  })

  return getMathTagById(id)
}

export function deleteMathTag(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM math_tags WHERE id = ?').run(id)

  return result.changes > 0
}

export function listMathTagsByIds(tagIds: string[]) {
  if (tagIds.length === 0) {
    return []
  }

  const db = getDatabase()
  const placeholders = tagIds.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `
        SELECT id, name, sort, created_at
        FROM math_tags
        WHERE id IN (${placeholders})
        ORDER BY sort ASC, created_at ASC, id ASC
      `,
    )
    .all(...tagIds) as MathTagRow[]

  return rows.map(mapMathTagRow)
}

export function listMathTagsByNames(tagNames: string[]) {
  if (tagNames.length === 0) {
    return []
  }

  const db = getDatabase()
  const placeholders = tagNames.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `
        SELECT id, name, sort, created_at
        FROM math_tags
        WHERE name IN (${placeholders})
        ORDER BY sort ASC, created_at ASC, id ASC
      `,
    )
    .all(...tagNames) as MathTagRow[]

  return rows.map(mapMathTagRow)
}

export function createMathMistake(id: string, input: MathMistakeInput, createdAt: string) {
  const item = createMathItem(
    {
      id,
      type: 'mistake',
      contentMd: input.contentMd,
      answerMd: input.answerMd,
      pitfallMd: input.pitfallMd,
      source: 'manual',
      recordedAt: input.recordedAt,
      tagIds: input.tagIds,
      createdAt,
      updatedAt: createdAt,
    },
  )

  createInitialReviewStats(id)

  return getMathItemById(item?.id ?? id)
}

export function createMathPoint(id: string, input: MathPointInput, createdAt: string) {
  return createMathItem(
    {
      id,
      type: 'point',
      contentMd: input.contentMd,
      answerMd: '',
      pitfallMd: '',
      source: 'manual',
      recordedAt: input.recordedAt,
      tagIds: input.tagIds,
      createdAt,
      updatedAt: createdAt,
    },
  )
}

export function createMathAiFavorite(id: string, input: MathAiFavoriteInput, createdAt: string) {
  return createMathItem(
    {
      id,
      type: 'generated_favorite',
      contentMd: input.contentMd,
      answerMd: input.answerMd,
      pitfallMd: '',
      source: 'ai',
      recordedAt: createdAt,
      tagIds: input.tagIds,
      createdAt,
      updatedAt: createdAt,
    },
  )
}

export function getMathItemById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, type, content_md, answer_md, pitfall_md, source, recorded_at, created_at, updated_at
        FROM math_items
        WHERE id = ?
      `,
    )
    .get(id) as MathItemRow | undefined

  return row ? mapMathItemRow(row) : null
}

export function pickMathPracticeMistake(tagIds: string[]) {
  const result = listMathItemsByTypes(['mistake'], {
    keyword: '',
    tagIds,
    dateRangeStart: '',
    dateRangeEnd: '',
  })
  const items = result.items

  if (items.length === 0) {
    return null
  }

  const nowMs = Date.now()
  const weighted = items.map((item) => {
    const stats = getMathReviewStatsByItemId(item.id)

    return {
      item,
      stats,
      isDue: stats.nextReviewAt ? new Date(stats.nextReviewAt).getTime() <= nowMs : true,
      weight: calculateReviewWeight(stats, nowMs),
    }
  })
  const dueItems = weighted.filter((item) => item.isDue)
  const pool = dueItems.length > 0 ? dueItems : weighted
  const picked = pickByWeight(pool)

  if (!picked) {
    return null
  }

  return {
    ...picked.item,
    reviewStats: picked.stats,
  }
}

export function reviewMathPracticeItem(itemId: string, rating: MathReviewRating, reviewedAt: string) {
  const item = getMathItemById(itemId)

  if (!item || item.type !== 'mistake') {
    return null
  }

  const current = getMathReviewStatsByItemId(itemId)
  const nextStats = applySm2Review(current, rating, reviewedAt)
  const db = getDatabase()

  db.prepare(
    `
      INSERT INTO math_review_stats (
        item_id,
        repetitions,
        interval_days,
        ease_factor,
        next_review_at,
        last_reviewed_at,
        last_quality
      )
      VALUES (
        @item_id,
        @repetitions,
        @interval_days,
        @ease_factor,
        @next_review_at,
        @last_reviewed_at,
        @last_quality
      )
      ON CONFLICT(item_id) DO UPDATE SET
        repetitions = excluded.repetitions,
        interval_days = excluded.interval_days,
        ease_factor = excluded.ease_factor,
        next_review_at = excluded.next_review_at,
        last_reviewed_at = excluded.last_reviewed_at,
        last_quality = excluded.last_quality
    `,
  ).run({
    item_id: nextStats.itemId,
    repetitions: nextStats.repetitions,
    interval_days: nextStats.intervalDays,
    ease_factor: nextStats.easeFactor,
    next_review_at: nextStats.nextReviewAt,
    last_reviewed_at: nextStats.lastReviewedAt,
    last_quality: nextStats.lastQuality,
  })

  return {
    item: getMathItemById(itemId),
    reviewStats: nextStats,
  }
}

export function listMathMistakes(query: MathItemFilter) {
  return listMathItemsByTypes(['mistake'], query)
}

export function listMathMistakeBookItems(query: MathItemFilter) {
  return listMathItemsByTypes(['mistake', 'generated_favorite'], query)
}

export function listMathPoints(query: MathItemFilter) {
  return listMathItemsByTypes(['point'], query)
}

export function updateMathMistake(id: string, input: MathMistakeUpdateInput, updatedAt: string) {
  return updateMathItem(id, {
    contentMd: input.contentMd,
    answerMd: input.answerMd,
    pitfallMd: input.pitfallMd,
    recordedAt: input.recordedAt,
    updatedAt,
  })
}

export function updateMathPoint(id: string, input: MathPointUpdateInput, updatedAt: string) {
  return updateMathItem(id, {
    contentMd: input.contentMd,
    recordedAt: input.recordedAt,
    updatedAt,
  })
}

export function updateMathGeneratedFavorite(id: string, input: MathGeneratedFavoriteUpdateInput, updatedAt: string) {
  return updateMathItem(id, {
    contentMd: input.contentMd,
    answerMd: input.answerMd,
    updatedAt,
  })
}

export function deleteMathItem(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM math_items WHERE id = ?').run(id)

  return result.changes > 0
}

export function hasAllMathTags(tagIds: string[]) {
  if (tagIds.length === 0) {
    return true
  }

  return listMathTagsByIds(tagIds).length === tagIds.length
}

export function findMathItemByContent(contentMd: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, type, content_md, answer_md, pitfall_md, source, recorded_at, created_at, updated_at
        FROM math_items
        WHERE content_md = ?
        LIMIT 1
      `,
    )
    .get(contentMd) as MathItemRow | undefined

  return row ? mapMathItemRow(row) : null
}

function createMathItem(input: {
  id: string
  type: 'mistake' | 'point' | 'generated_favorite'
  contentMd: string
  answerMd: string
  pitfallMd: string
  source: 'manual' | 'ai'
  recordedAt: string
  tagIds: string[]
  createdAt: string
  updatedAt: string
}) {
  const db = getDatabase()
  const insertItem = db.prepare(
    `
      INSERT INTO math_items (id, type, content_md, answer_md, pitfall_md, source, recorded_at, created_at, updated_at)
      VALUES (@id, @type, @content_md, @answer_md, @pitfall_md, @source, @recorded_at, @created_at, @updated_at)
    `,
  )
  const insertTag = db.prepare(
    `
      INSERT INTO math_item_tags (item_id, tag_id)
      VALUES (@item_id, @tag_id)
    `,
  )

  const transaction = db.transaction(() => {
    insertItem.run({
      id: input.id,
      type: input.type,
      content_md: input.contentMd,
      answer_md: input.answerMd,
      pitfall_md: input.pitfallMd,
      source: input.source,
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

  return getMathItemById(input.id)
}

function createInitialReviewStats(itemId: string) {
  const db = getDatabase()

  db.prepare(
    `
      INSERT OR IGNORE INTO math_review_stats (
        item_id,
        repetitions,
        interval_days,
        ease_factor,
        next_review_at,
        last_reviewed_at,
        last_quality
      )
      VALUES (@item_id, 0, 0, 2.5, '', '', 0)
    `,
  ).run({
    item_id: itemId,
  })
}

function getMathReviewStatsByItemId(itemId: string): MathReviewStatsRecord {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT item_id, repetitions, interval_days, ease_factor, next_review_at, last_reviewed_at, last_quality
        FROM math_review_stats
        WHERE item_id = ?
      `,
    )
    .get(itemId) as MathReviewStatsRow | undefined

  if (!row) {
    return {
      itemId,
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewAt: '',
      lastReviewedAt: '',
      lastQuality: 0,
    }
  }

  return {
    itemId: row.item_id,
    repetitions: row.repetitions,
    intervalDays: row.interval_days,
    easeFactor: row.ease_factor,
    nextReviewAt: row.next_review_at ?? '',
    lastReviewedAt: row.last_reviewed_at ?? '',
    lastQuality: row.last_quality ?? 0,
  }
}

function pickByWeight<T extends { weight: number }>(items: T[]) {
  if (items.length === 0) {
    return null
  }

  const total = items.reduce((sum, item) => sum + Math.max(0.1, item.weight), 0)
  let threshold = Math.random() * total

  for (const item of items) {
    threshold -= Math.max(0.1, item.weight)

    if (threshold <= 0) {
      return item
    }
  }

  return items[items.length - 1] ?? null
}

function updateMathItem(id: string, input: {
  contentMd?: string
  answerMd?: string
  pitfallMd?: string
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

  if (input.pitfallMd != null) {
    updates.push('pitfall_md = @pitfall_md')
  }

  if (input.recordedAt != null) {
    updates.push('recorded_at = @recorded_at')
  }

  db.prepare(
    `
      UPDATE math_items
      SET ${updates.join(', ')}
      WHERE id = @id
    `,
  ).run({
    id,
    content_md: input.contentMd,
    answer_md: input.answerMd,
    pitfall_md: input.pitfallMd,
    recorded_at: input.recordedAt,
    updated_at: input.updatedAt,
  })

  return getMathItemById(id)
}

function listMathItemsByTypes(types: Array<'mistake' | 'point' | 'generated_favorite'>, query: MathItemFilter): MathItemListResult {
  if (types.length === 0) {
    return {
      items: [],
      total: 0,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 0,
    }
  }

  const db = getDatabase()
  const typePlaceholders = types.map(() => '?').join(', ')
  const whereParts = [`mi.type IN (${typePlaceholders})`]
  const params: unknown[] = [...types]

  if (query.keyword) {
    whereParts.push('(lower(mi.content_md) LIKE lower(?) OR lower(mi.answer_md) LIKE lower(?))')
    params.push(`%${query.keyword}%`, `%${query.keyword}%`)
  }

  if (query.tagIds.length > 0) {
    const placeholders = query.tagIds.map(() => '?').join(', ')
    whereParts.push(
      `
        mi.id IN (
          SELECT item_id
          FROM math_item_tags
          WHERE tag_id IN (${placeholders})
          GROUP BY item_id
          HAVING COUNT(DISTINCT tag_id) = ?
        )
      `,
    )
    params.push(...query.tagIds, query.tagIds.length)
  }

  if (query.dateRangeStart) {
    whereParts.push('mi.recorded_at >= ?')
    params.push(query.dateRangeStart)
  }

  if (query.dateRangeEnd) {
    whereParts.push('mi.recorded_at <= ?')
    params.push(query.dateRangeEnd)
  }

  const countRow = db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM math_items mi
        WHERE ${whereParts.join(' AND ')}
      `,
    )
    .get(...params) as { count: number }
  const page = query.page ?? 1
  const pageSize = query.pageSize ?? Math.max(countRow.count, 1)
  const offset = (page - 1) * pageSize
  const rows = db
    .prepare(
      `
        SELECT mi.id, mi.type, mi.content_md, mi.answer_md, mi.pitfall_md, mi.source, mi.recorded_at, mi.created_at, mi.updated_at
        FROM math_items mi
        WHERE ${whereParts.join(' AND ')}
        ORDER BY mi.recorded_at DESC, mi.created_at DESC, mi.id DESC
        LIMIT ? OFFSET ?
      `,
    )
    .all(...params, pageSize, offset) as MathItemRow[]

  return {
    items: rows.map(mapMathItemRow),
    total: countRow.count,
    page,
    pageSize,
  }
}

function mapMathTagRow(row: MathTagRow): MathTagRecord {
  return {
    id: row.id,
    name: row.name,
    sort: row.sort,
    createdAt: row.created_at,
  }
}

function mapMathItemRow(row: MathItemRow): MathItemRecord {
  return {
    id: row.id,
    type: row.type,
    contentMd: row.content_md,
    answerMd: row.answer_md,
    pitfallMd: row.pitfall_md,
    source: row.source,
    recordedAt: row.recorded_at,
    tags: listTagsByItemId(row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function listTagsByItemId(itemId: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT t.id, t.name, t.sort, t.created_at
        FROM math_item_tags mt
        JOIN math_tags t ON t.id = mt.tag_id
        WHERE mt.item_id = ?
        ORDER BY t.sort ASC, t.created_at ASC, t.id ASC
      `,
    )
    .all(itemId) as MathTagRow[]

  return rows.map(mapMathTagRow)
}
