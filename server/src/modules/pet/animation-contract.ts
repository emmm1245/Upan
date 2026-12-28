// 这个文件定义 Upan 智能伙伴精灵图的固定动画契约。
export const PET_ATLAS = {
  width: 1536,
  height: 1872,
  columns: 8,
  rows: 9,
  cellWidth: 192,
  cellHeight: 208,
} as const

export const PET_ANIMATION_ROWS = {
  idle: { row: 0, frameCount: 6, frameDurationsMs: [280, 110, 110, 140, 140, 320] },
  'running-right': { row: 1, frameCount: 8, frameDurationsMs: [120, 120, 120, 120, 120, 120, 120, 220] },
  'running-left': { row: 2, frameCount: 8, frameDurationsMs: [120, 120, 120, 120, 120, 120, 120, 220] },
  waving: { row: 3, frameCount: 4, frameDurationsMs: [140, 140, 140, 280] },
  jumping: { row: 4, frameCount: 5, frameDurationsMs: [140, 140, 140, 140, 280] },
  failed: { row: 5, frameCount: 8, frameDurationsMs: [140, 140, 140, 140, 140, 140, 140, 240] },
  waiting: { row: 6, frameCount: 6, frameDurationsMs: [150, 150, 150, 150, 150, 260] },
  running: { row: 7, frameCount: 6, frameDurationsMs: [120, 120, 120, 120, 120, 220] },
  review: { row: 8, frameCount: 6, frameDurationsMs: [150, 150, 150, 150, 150, 280] },
} as const

export type PetAnimationId = keyof typeof PET_ANIMATION_ROWS

export const PET_ANIMATION_IDS = Object.keys(PET_ANIMATION_ROWS) as PetAnimationId[]
