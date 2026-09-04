// 这个文件用于封装英语模块的词典、生词和文章数据读写逻辑。
import { randomUUID } from 'node:crypto'

import { getDatabase } from '../../db/database'
import {
  applyEnglishReview,
  createInitialEnglishReview,
  type EnglishReviewRating,
  type EnglishReviewState,
} from './review'
import type { EnglishWordInput, EnglishWordQuery } from './validation'

export type DictionaryWordRecord = {
  word: string
  translate: string
}

export type DictionaryLookupSource = 'local' | 'ai-dictionary'

export type DictionaryLookupRecord = DictionaryWordRecord & {
  source: DictionaryLookupSource
}

export type EnglishWordRecord = {
  id: string
  word: string
  translate: string
  createdAt: string
}

export type EnglishWordDateGroup = {
  date: string
  words: string[]
  count: number
}

export type EnglishHighFrequencyWordItem = {
  word: string
  translate: string
  count: number
}

export type EnglishArticleRecord = {
  id: string
  topic: string
  englishContent: string
  chineseContent: string
  wordCount: number
  selectedWords: string[]
  selectedDates: string[]
  createdAt: string
}

export type EnglishOverviewStats = {
  wordCount: number
  wordUpdatedAt: string
  articleCount: number
  articleUpdatedAt: string
}

export type EnglishReviewRecord = EnglishReviewState

export type EnglishReviewSessionItem = {
  word: string
  translate: string
  isNew: boolean
  level: number | null
  nextReviewAt: string
}

export type EnglishReviewSession = {
  newCount: number
  dueCount: number
  totalCount: number
  items: EnglishReviewSessionItem[]
}

export type EnglishTodayWordMode = 'added-today' | 'review-today' | 'all-today'

export type EnglishTodayWordItem = {
  word: string
  translate: string
  createdAt: string
  nextReviewAt: string
  source: 'added-today' | 'review-today'
}

export type EnglishDictationItem = {
  word: string
  translate: string
}

export type EnglishDictationSession = {
  items: EnglishDictationItem[]
  skippedWords: string[]
}

type DictionaryRow = {
  word: string
  translate: string
}

type EnglishAiDictionaryRow = {
  word: string
  translate: string
  created_at: string
  updated_at: string
}

type EnglishWordRow = {
  id: string
  word: string
  translate_snapshot: string
  created_at: string
}

type EnglishArticleRow = {
  id: string
  topic: string
  english_content: string
  chinese_content: string
  word_count: number
  selected_words_json: string
  selected_dates_json: string
  created_at: string
}

type EnglishReviewRow = {
  word: string
  translate_snapshot: string
  level: number
  interval_days: number
  next_review_at: string
  last_reviewed_at: string
  review_count: number
  created_at: string
}

export function findDictionaryWord(word: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT word, translate
        FROM graduate
        WHERE lower(word) = lower(?)
        ORDER BY rowid ASC
        LIMIT 1
      `,
    )
    .get(word) as DictionaryRow | undefined

  return row ? mapDictionaryRow(row) : null
}

export function findEnglishAiDictionaryWord(word: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT word, translate, created_at, updated_at
        FROM english_ai_dictionary
        WHERE lower(word) = lower(?)
        LIMIT 1
      `,
    )
    .get(word) as EnglishAiDictionaryRow | undefined

  return row ? mapDictionaryRow(row) : null
}

export function findEnglishDictionaryLookup(word: string): DictionaryLookupRecord | null {
  const localItem = findDictionaryWord(word)

  if (localItem) {
    return {
      ...localItem,
      source: 'local',
    }
  }

  const aiItem = findEnglishAiDictionaryWord(word)

  if (aiItem) {
    return {
      ...aiItem,
      source: 'ai-dictionary',
    }
  }

  return null
}

export function upsertEnglishAiDictionaryWord(input: {
  word: string
  translate: string
  nowIso: string
}) {
  const db = getDatabase()
  const existed = Boolean(findEnglishAiDictionaryWord(input.word))

  db.prepare(
    `
      INSERT INTO english_ai_dictionary (word, translate, created_at, updated_at)
      VALUES (@word, @translate, @created_at, @updated_at)
      ON CONFLICT(word) DO UPDATE SET
        translate = excluded.translate,
        updated_at = excluded.updated_at
    `,
  ).run({
    word: input.word,
    translate: input.translate.trim(),
    created_at: input.nowIso,
    updated_at: input.nowIso,
  })

  return {
    item: findEnglishAiDictionaryWord(input.word),
    existed,
  }
}

export function deleteEnglishAiDictionaryWord(word: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM english_ai_dictionary WHERE lower(word) = lower(?)').run(word)

  return result.changes > 0
}

export function createEnglishWord(id: string, input: EnglishWordInput, createdAt: string) {
  const db = getDatabase()
  const dictionaryWord = findEnglishDictionaryLookup(input.word)
  const translateSnapshot = dictionaryWord?.translate ?? input.translate?.trim() ?? ''
  const createdDate = createdAt.slice(0, 10)
  const duplicatedRow = db
    .prepare(
      `
        SELECT id
        FROM english_words
        WHERE lower(word) = lower(?)
          AND substr(created_at, 1, 10) = ?
        LIMIT 1
      `,
    )
    .get(input.word, createdDate) as { id: string } | undefined

  if (duplicatedRow) {
    throw new Error('今天已经录入过这个单词了。')
  }

  db.prepare(
    `
      INSERT INTO english_words (id, word, translate_snapshot, created_at)
      VALUES (@id, @word, @translate_snapshot, @created_at)
    `,
  ).run({
    id,
    word: input.word,
    translate_snapshot: translateSnapshot,
    created_at: createdAt,
  })

  return getEnglishWordById(id)
}

export function getEnglishWordById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT id, word, translate_snapshot, created_at
        FROM english_words
        WHERE id = ?
      `,
    )
    .get(id) as EnglishWordRow | undefined

  return row ? mapEnglishWordRow(row) : null
}

export function deleteEnglishWord(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM english_words WHERE id = ?').run(id)

  return result.changes > 0
}

export function getEnglishOverviewStats(): EnglishOverviewStats {
  const db = getDatabase()
  const wordCountRow = db.prepare('SELECT COUNT(*) AS count FROM english_words').get() as { count: number }
  const articleCountRow = db
    .prepare('SELECT COUNT(*) AS count FROM english_articles')
    .get() as { count: number }
  const wordLatestRow = db
    .prepare('SELECT created_at FROM english_words ORDER BY created_at DESC, id DESC LIMIT 1')
    .get() as { created_at: string } | undefined
  const articleLatestRow = db
    .prepare('SELECT created_at FROM english_articles ORDER BY created_at DESC, id DESC LIMIT 1')
    .get() as { created_at: string } | undefined

  return {
    wordCount: wordCountRow.count,
    wordUpdatedAt: wordLatestRow?.created_at ?? '',
    articleCount: articleCountRow.count,
    articleUpdatedAt: articleLatestRow?.created_at ?? '',
  }
}

export function getEnglishReviewSession(newCount: number, nowIso: string): EnglishReviewSession {
  const dueItems = listDueEnglishReviewItems(nowIso)
  const newItems = listRandomNewEnglishWords(newCount)

  const items = shuffleItems([
    ...dueItems.map((item) => ({
      word: item.word,
      translate: item.translate,
      isNew: false,
      level: item.level,
      nextReviewAt: item.nextReviewAt,
    })),
    ...newItems.map((item) => ({
      word: item.word,
      translate: item.translate,
      isNew: true,
      level: null,
      nextReviewAt: '',
    })),
  ])

  return {
    newCount: newItems.length,
    dueCount: dueItems.length,
    totalCount: items.length,
    items,
  }
}

export function submitEnglishReviewFeedback(input: {
  word: string
  rating: EnglishReviewRating
  nowIso: string
}) {
  const db = getDatabase()
  const current = getEnglishReviewByWord(input.word)
  const dictionaryWord = findEnglishDictionaryLookup(input.word)
  const translate = current?.translate ?? dictionaryWord?.translate ?? ''
  const nextState = current
    ? applyEnglishReview(current, input.rating, input.nowIso)
    : createInitialEnglishReview(
        {
          word: input.word,
          translate,
        },
        input.rating,
        input.nowIso,
      )

  db.prepare(
    `
      INSERT INTO english_word_reviews (
        word,
        translate_snapshot,
        level,
        interval_days,
        next_review_at,
        last_reviewed_at,
        review_count,
        created_at
      )
      VALUES (
        @word,
        @translate_snapshot,
        @level,
        @interval_days,
        @next_review_at,
        @last_reviewed_at,
        @review_count,
        @created_at
      )
      ON CONFLICT(word) DO UPDATE SET
        translate_snapshot = excluded.translate_snapshot,
        level = excluded.level,
        interval_days = excluded.interval_days,
        next_review_at = excluded.next_review_at,
        last_reviewed_at = excluded.last_reviewed_at,
        review_count = excluded.review_count
    `,
  ).run({
    word: nextState.word,
    translate_snapshot: nextState.translate,
    level: nextState.level,
    interval_days: nextState.intervalDays,
    next_review_at: nextState.nextReviewAt,
    last_reviewed_at: nextState.lastReviewedAt,
    review_count: nextState.reviewCount,
    created_at: current?.createdAt ?? nextState.createdAt,
  })

  return getEnglishReviewByWord(input.word)
}

export function listEnglishWords(query: EnglishWordQuery) {
  const db = getDatabase()
  const whereParts: string[] = []
  const params: unknown[] = []

  if (query.keyword) {
    whereParts.push('lower(word) LIKE ?')
    params.push(`%${query.keyword}%`)
  }

  if (query.date) {
    whereParts.push('substr(created_at, 1, 10) = ?')
    params.push(query.date)
  }

  const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : ''
  const countRow = db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM english_words
        ${whereClause}
      `,
    )
    .get(...params) as { count: number }

  const offset = (query.page - 1) * query.pageSize
  const rows = db
    .prepare(
      `
        SELECT id, word, translate_snapshot, created_at
        FROM english_words
        ${whereClause}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
      `,
    )
    .all(...params, query.pageSize, offset) as EnglishWordRow[]

  const items = rows.map(mapEnglishWordRow)

  return {
    items,
    groups: groupRecordsByDate(items),
    total: countRow.count,
    page: query.page,
    pageSize: query.pageSize,
  }
}

export function listEnglishWordDateGroups(): EnglishWordDateGroup[] {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT id, word, translate_snapshot, created_at
        FROM english_words
        ORDER BY created_at DESC, id DESC
      `,
    )
    .all() as EnglishWordRow[]

  const groups = new Map<string, string[]>()

  for (const row of rows) {
    const date = row.created_at.slice(0, 10)
    const words = groups.get(date) ?? []

    words.push(row.word)
    groups.set(date, words)
  }

  return Array.from(groups.entries()).map(([date, words]) => ({
    date,
    words: Array.from(new Set(words)),
    count: words.length,
  }))
}

export function submitEnglishReviewFeedbackWithNotebook(input: {
  word: string
  rating: EnglishReviewRating
  nowIso: string
  autoAddToNotebook: boolean
}) {
  const db = getDatabase()
  const submit = db.transaction(() => {
    const item = submitEnglishReviewFeedback(input)
    let addedToNotebook = false

    if (input.autoAddToNotebook && input.rating === 'forgot') {
      const createdDate = input.nowIso.slice(0, 10)
      const exists = db.prepare(`
        SELECT 1
        FROM english_words
        WHERE lower(word) = lower(?)
          AND substr(created_at, 1, 10) = ?
        LIMIT 1
      `).get(input.word, createdDate)

      if (!exists) {
        createEnglishWord(randomUUID(), { word: input.word }, input.nowIso)
        addedToNotebook = true
      }
    }

    return { item, addedToNotebook }
  })

  return submit()
}

export function listHighFrequencyEnglishWordsByRecentRecordDays(limitDays = 7): EnglishHighFrequencyWordItem[] {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT
          MIN(word) AS word,
          MIN(translate_snapshot) AS translate,
          COUNT(*) AS count
        FROM english_words
        WHERE substr(created_at, 1, 10) IN (
          SELECT record_date
          FROM (
            SELECT DISTINCT substr(created_at, 1, 10) AS record_date
            FROM english_words
            ORDER BY record_date DESC
            LIMIT ?
          )
        )
          AND trim(translate_snapshot) <> ''
        GROUP BY lower(word)
        ORDER BY count DESC, lower(word) ASC
      `,
    )
    .all(limitDays) as Array<{ word: string, translate: string, count: number }>

  return rows.map((row) => ({
    word: row.word,
    translate: row.translate,
    count: row.count,
  }))
}

export function listEnglishTodayWords(input: {
  today: string
  nowIso: string
  mode: EnglishTodayWordMode
}) {
  const items = new Map<string, EnglishTodayWordItem>()

  if (input.mode === 'added-today' || input.mode === 'all-today') {
    for (const item of listEnglishWordsAddedOnDate(input.today)) {
      items.set(item.word.toLowerCase(), item)
    }
  }

  if (input.mode === 'review-today' || input.mode === 'all-today') {
    for (const item of listEnglishWordsDueToday(input.today, input.nowIso)) {
      const key = item.word.toLowerCase()

      if (!items.has(key)) {
        items.set(key, item)
      }
    }
  }

  return Array.from(items.values())
}

export function listWordsByDates(selectedDates: string[]) {
  if (selectedDates.length === 0) {
    return []
  }

  const db = getDatabase()
  const placeholders = selectedDates.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `
        SELECT id, word, translate_snapshot, created_at
        FROM english_words
        WHERE substr(created_at, 1, 10) IN (${placeholders})
        ORDER BY created_at DESC, id DESC
      `,
    )
    .all(...selectedDates) as EnglishWordRow[]

  return Array.from(new Set(rows.map((row) => row.word)))
}

export function buildEnglishDictationSession(selectedDates: string[]): EnglishDictationSession {
  const words = listWordsByDates(selectedDates)
  const items: EnglishDictationItem[] = []
  const skippedWords: string[] = []

  for (const word of words) {
    const dictionaryWord = findEnglishDictionaryLookup(word)

    if (!dictionaryWord?.translate.trim()) {
      skippedWords.push(word)
      continue
    }

    items.push({
      word: dictionaryWord.word,
      translate: dictionaryWord.translate,
    })
  }

  return {
    items,
    skippedWords,
  }
}

export function createEnglishArticle(
  id: string,
  input: {
    topic: string
    englishContent: string
    chineseContent: string
    selectedWords: string[]
    selectedDates: string[]
  },
  createdAt: string,
) {
  const db = getDatabase()
  const wordCount = countEnglishWords(input.englishContent)

  db.prepare(
    `
      INSERT INTO english_articles (
        id,
        topic,
        english_content,
        chinese_content,
        word_count,
        selected_words_json,
        selected_dates_json,
        created_at
      )
      VALUES (
        @id,
        @topic,
        @english_content,
        @chinese_content,
        @word_count,
        @selected_words_json,
        @selected_dates_json,
        @created_at
      )
    `,
  ).run({
    id,
    topic: input.topic,
    english_content: input.englishContent,
    chinese_content: input.chineseContent,
    word_count: wordCount,
    selected_words_json: JSON.stringify(input.selectedWords),
    selected_dates_json: JSON.stringify(input.selectedDates),
    created_at: createdAt,
  })

  return getEnglishArticleById(id)
}

export function getEnglishArticleById(id: string) {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT
          id,
          topic,
          english_content,
          chinese_content,
          word_count,
          selected_words_json,
          selected_dates_json,
          created_at
        FROM english_articles
        WHERE id = ?
      `,
    )
    .get(id) as EnglishArticleRow | undefined

  return row ? mapEnglishArticleRow(row) : null
}

export function deleteEnglishArticle(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM english_articles WHERE id = ?').run(id)

  return result.changes > 0
}

export function listEnglishArticles(query: {
  keyword: string
  date: string
  page: number
  pageSize: number
}) {
  const db = getDatabase()
  const whereParts: string[] = []
  const params: unknown[] = []

  if (query.keyword) {
    whereParts.push('(lower(topic) LIKE ? OR lower(english_content) LIKE ?)')
    params.push(`%${query.keyword}%`, `%${query.keyword}%`)
  }

  if (query.date) {
    whereParts.push('substr(created_at, 1, 10) = ?')
    params.push(query.date)
  }

  const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : ''
  const countRow = db
    .prepare(
      `
        SELECT COUNT(*) AS count
        FROM english_articles
        ${whereClause}
      `,
    )
    .get(...params) as { count: number }

  const offset = (query.page - 1) * query.pageSize
  const rows = db
    .prepare(
      `
        SELECT
          id,
          topic,
          english_content,
          chinese_content,
          word_count,
          selected_words_json,
          selected_dates_json,
          created_at
        FROM english_articles
        ${whereClause}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
      `,
    )
    .all(...params, query.pageSize, offset) as EnglishArticleRow[]

  const items = rows.map(mapEnglishArticleRow)

  return {
    items,
    groups: groupRecordsByDate(items),
    total: countRow.count,
    page: query.page,
    pageSize: query.pageSize,
  }
}

export function getEnglishReviewByWord(word: string): EnglishReviewRecord | null {
  const db = getDatabase()
  const row = db
    .prepare(
      `
        SELECT
          word,
          translate_snapshot,
          level,
          interval_days,
          next_review_at,
          last_reviewed_at,
          review_count,
          created_at
        FROM english_word_reviews
        WHERE lower(word) = lower(?)
      `,
    )
    .get(word) as EnglishReviewRow | undefined

  return row ? mapEnglishReviewRow(row) : null
}

function mapDictionaryRow(row: DictionaryRow): DictionaryWordRecord {
  return {
    word: row.word,
    translate: row.translate,
  }
}

function mapEnglishWordRow(row: EnglishWordRow): EnglishWordRecord {
  return {
    id: row.id,
    word: row.word,
    translate: row.translate_snapshot,
    createdAt: row.created_at,
  }
}

function mapEnglishArticleRow(row: EnglishArticleRow): EnglishArticleRecord {
  return {
    id: row.id,
    topic: row.topic,
    englishContent: row.english_content,
    chineseContent: row.chinese_content,
    wordCount: row.word_count,
    selectedWords: parseStringArray(row.selected_words_json),
    selectedDates: parseStringArray(row.selected_dates_json),
    createdAt: row.created_at,
  }
}

function groupRecordsByDate<T extends { createdAt: string }>(items: T[]) {
  const groups = new Map<string, T[]>()

  for (const item of items) {
    const date = item.createdAt.slice(0, 10)
    const group = groups.get(date) ?? []

    group.push(item)
    groups.set(date, group)
  }

  return Array.from(groups.entries()).map(([date, records]) => ({
    date,
    items: records,
  }))
}

function listDueEnglishReviewItems(nowIso: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT
          word,
          translate_snapshot,
          level,
          interval_days,
          next_review_at,
          last_reviewed_at,
          review_count,
          created_at
        FROM english_word_reviews
        WHERE next_review_at <= ?
        ORDER BY next_review_at ASC, word ASC
      `,
    )
    .all(nowIso) as EnglishReviewRow[]

  return rows.map(mapEnglishReviewRow)
}

function listEnglishWordsAddedOnDate(date: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT id, word, translate_snapshot, created_at
        FROM english_words
        WHERE substr(created_at, 1, 10) = ?
        ORDER BY created_at ASC, id ASC
      `,
    )
    .all(date) as EnglishWordRow[]

  return rows.map((row) => ({
    word: row.word,
    translate: row.translate_snapshot,
    createdAt: row.created_at,
    nextReviewAt: '',
    source: 'added-today',
  } satisfies EnglishTodayWordItem))
}

function listEnglishWordsDueToday(date: string, nowIso: string) {
  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT
          word,
          translate_snapshot,
          level,
          interval_days,
          next_review_at,
          last_reviewed_at,
          review_count,
          created_at
        FROM english_word_reviews
        WHERE next_review_at <= ?
          AND substr(next_review_at, 1, 10) = ?
        ORDER BY next_review_at ASC, word ASC
      `,
    )
    .all(nowIso, date) as EnglishReviewRow[]

  return rows.map((row) => ({
    word: row.word,
    translate: row.translate_snapshot,
    createdAt: row.created_at,
    nextReviewAt: row.next_review_at,
    source: 'review-today',
  } satisfies EnglishTodayWordItem))
}

function listRandomNewEnglishWords(limit: number) {
  if (limit <= 0) {
    return [] as DictionaryWordRecord[]
  }

  const db = getDatabase()
  const rows = db
    .prepare(
      `
        SELECT word, translate
        FROM (
          SELECT lower(word) AS normalized_word, MIN(word) AS word, MIN(translate) AS translate
          FROM graduate
          GROUP BY lower(word)
        ) AS dictionary
        WHERE normalized_word NOT IN (
          SELECT lower(word)
          FROM english_word_reviews
        )
        ORDER BY RANDOM()
        LIMIT ?
      `,
    )
    .all(limit) as DictionaryRow[]

  return rows.map(mapDictionaryRow)
}

function mapEnglishReviewRow(row: EnglishReviewRow): EnglishReviewRecord {
  return {
    word: row.word,
    translate: row.translate_snapshot,
    level: row.level,
    intervalDays: row.interval_days,
    nextReviewAt: row.next_review_at,
    lastReviewedAt: row.last_reviewed_at,
    reviewCount: row.review_count,
    createdAt: row.created_at,
  }
}

function shuffleItems<T>(items: T[]) {
  const copied = [...items]

  for (let index = copied.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    const current = copied[index]
    const target = copied[randomIndex]

    if (current === undefined || target === undefined) {
      continue
    }

    copied[index] = target
    copied[randomIndex] = current
  }

  return copied
}

function parseStringArray(value: string) {
  const parsed = JSON.parse(value) as unknown

  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
}

function countEnglishWords(content: string) {
  return content.trim().split(/\s+/).filter(Boolean).length
}
