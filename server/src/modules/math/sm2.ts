// 这个文件用于处理数学模块本地抽题和简化 SM-2 复习算法。
export type MathReviewRating = 'again' | 'hard' | 'good'

export type MathReviewStatsRecord = {
  itemId: string
  repetitions: number
  intervalDays: number
  easeFactor: number
  nextReviewAt: string
  lastReviewedAt: string
  lastQuality: number
}

export function applySm2Review(
  stats: {
    itemId: string
    repetitions: number
    intervalDays: number
    easeFactor: number
    nextReviewAt: string
    lastReviewedAt: string
    lastQuality: number
  },
  rating: MathReviewRating,
  nowIso: string,
): MathReviewStatsRecord {
  const quality = toQuality(rating)
  let repetitions = stats.repetitions
  let intervalDays = stats.intervalDays
  let easeFactor = stats.easeFactor

  if (quality < 3) {
    repetitions = 0
    intervalDays = 1
  } else {
    repetitions += 1

    if (repetitions === 1) {
      intervalDays = 1
    } else if (repetitions === 2) {
      intervalDays = 6
    } else {
      intervalDays = Math.max(1, Math.ceil(Math.max(1, intervalDays) * easeFactor))
    }
  }

  easeFactor += 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
  easeFactor = Math.max(1.3, Number(easeFactor.toFixed(2)))

  return {
    itemId: stats.itemId,
    repetitions,
    intervalDays,
    easeFactor,
    nextReviewAt: addDays(nowIso, intervalDays),
    lastReviewedAt: nowIso,
    lastQuality: quality,
  }
}

export function calculateReviewWeight(stats: {
  easeFactor: number
  nextReviewAt: string
  lastReviewedAt: string
}, nowMs: number) {
  const nextReviewMs = toTime(stats.nextReviewAt)
  const lastReviewedMs = toTime(stats.lastReviewedAt)
  const difficultyBonus = Math.max(0.1, 2.8 - stats.easeFactor)

  if (nextReviewMs > 0 && nextReviewMs <= nowMs) {
    const overdueDays = Math.max(1, Math.floor((nowMs - nextReviewMs) / 86400000) + 1)
    return overdueDays + difficultyBonus
  }

  if (lastReviewedMs > 0) {
    const idleDays = Math.max(1, Math.floor((nowMs - lastReviewedMs) / 86400000) + 1)
    return idleDays + difficultyBonus
  }

  return 1 + difficultyBonus
}

function toQuality(rating: MathReviewRating) {
  if (rating === 'again') {
    return 2
  }

  if (rating === 'hard') {
    return 3
  }

  return 5
}

function addDays(value: string, days: number) {
  const date = new Date(value)
  date.setUTCDate(date.getUTCDate() + days)

  return date.toISOString()
}

function toTime(value: string) {
  if (!value) {
    return 0
  }

  const time = new Date(value).getTime()

  return Number.isFinite(time) ? time : 0
}
