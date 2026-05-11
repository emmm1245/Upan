// 这个文件用于持久化桌面宠物窗口的位置和尺寸。
import fs from 'node:fs'
import path from 'node:path'

import type { Rectangle } from 'electron'

const DEFAULT_STATE: Rectangle = {
  x: 120,
  y: 120,
  width: 340,
  height: 300,
}

export function readPetWindowState(userDataDir: string): Rectangle {
  const filePath = getPetWindowStatePath(userDataDir)

  try {
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_STATE }
    }

    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<Rectangle>
    const width = normalizeSize(parsed.width, DEFAULT_STATE.width)
    const height = normalizeSize(parsed.height, DEFAULT_STATE.height)

    return {
      x: normalizePosition(parsed.x, DEFAULT_STATE.x),
      y: normalizePosition(parsed.y, DEFAULT_STATE.y),
      width,
      height,
    }
  } catch {
    return { ...DEFAULT_STATE }
  }
}

export function writePetWindowState(userDataDir: string, bounds: Rectangle) {
  const filePath = getPetWindowStatePath(userDataDir)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify({
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: normalizeSize(bounds.width, DEFAULT_STATE.width),
    height: normalizeSize(bounds.height, DEFAULT_STATE.height),
  }, null, 2), 'utf-8')
}

function getPetWindowStatePath(userDataDir: string) {
  return path.join(userDataDir, 'pet-window-state.json')
}

function normalizePosition(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : fallback
}

function normalizeSize(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(160, Math.round(value))
    : fallback
}
