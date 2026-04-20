// 这个文件用于处理英语单词背诵的等级与复习时间计算。
export type EnglishReviewRating = 'recognized' | 'vague' | 'forgot'

export type EnglishReviewState = {
  word: string
  translate: string
  level: number
  intervalDays: number
  nextReviewAt: string
  lastReviewedAt: string
  reviewCount: number
  createdAt: string
}

const LEVEL_INTERVAL_MAP: Record<number, number> = {
  0: 1,
  1: 1,
  2: 2,
  3: 4,
  4: 7,
  5: 15,
  6: 30,
  7: 60,
}

export function createInitialEnglishReview(
  input: {
    word: string
    translate: string
  },
  rating: EnglishReviewRating,
  nowIso: string,
): EnglishReviewState {
  if (rating === 'recognized') {
    return {
      word: input.word,
      translate: input.translate,
      level: 6,
      intervalDays: 7,
      nextReviewAt: addDays(nowIso, 7),
      lastReviewedAt: nowIso,
      reviewCount: 1,
      createdAt: nowIso,
    }
  }

  const level = rating === 'vague' ? 1 : 0

  return {
    word: input.word,
    translate: input.translate,
    level,
    intervalDays: getIntervalDaysByLevel(level),
    nextReviewAt: addDays(nowIso, getIntervalDaysByLevel(level)),
    lastReviewedAt: nowIso,
    reviewCount: 1,
    createdAt: nowIso,
  }
}

export function applyEnglishReview(
  current: EnglishReviewState,
  rating: EnglishReviewRating,
  nowIso: string,
): EnglishReviewState {
  let nextLevel = current.level

  if (rating === 'recognized') {
    nextLevel = Math.min(7, current.level + 1)
  } else if (rating === 'vague') {
    nextLevel = Math.max(1, current.level - 1)
  } else {
    nextLevel = 0
  }

  const intervalDays = getIntervalDaysByLevel(nextLevel)

  return {
    ...current,
    level: nextLevel,
    intervalDays,
    nextReviewAt: addDays(nowIso, intervalDays),
    lastReviewedAt: nowIso,
    reviewCount: current.reviewCount + 1,
  }
}

export function getIntervalDaysByLevel(level: number): number {
  const safeLevel = Math.max(0, Math.min(7, Math.trunc(level)))
  const interval = LEVEL_INTERVAL_MAP[safeLevel]

  return typeof interval === 'number' ? interval : 1
}

function addDays(value: string, days: number) {
  const date = new Date(value)
  date.setUTCDate(date.getUTCDate() + days)

  return date.toISOString()
}
