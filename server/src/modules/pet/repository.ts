// 这个文件用于扫描智能伙伴资源目录并保存当前激活智能伙伴。
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'
import { getDatabase } from '../../db/database'
import { validatePetPackage, type PetManifest } from './validation'

const ACTIVE_PET_META_KEY = 'pet.active-id'

export type PetAssetRecord = PetManifest & {
  assetUrl: string
  directoryName: string
  createdAt: string
  updatedAt: string
}

export function listPetAssets() {
  const rootDir = getRuntimePaths().petAssetsDir
  fs.mkdirSync(rootDir, { recursive: true })

  const items = fs.readdirSync(rootDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readPetAsset(path.join(rootDir, entry.name), entry.name))
    .filter((item): item is PetAssetRecord => Boolean(item))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.displayName.localeCompare(b.displayName))

  return items
}

export function getPetAssetById(id: string) {
  return listPetAssets().find((item) => item.id === id) ?? null
}

export function getActivePetId() {
  const row = getDatabase()
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get(ACTIVE_PET_META_KEY) as { value: string } | undefined

  return row?.value ?? ''
}

export function setActivePetId(id: string) {
  const db = getDatabase()
  db.prepare(
    `
      INSERT INTO app_meta (key, value)
      VALUES (@key, @value)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `,
  ).run({
    key: ACTIVE_PET_META_KEY,
    value: id,
  })
}

export function deletePetAsset(id: string) {
  const item = getPetAssetById(id)

  if (!item) {
    return false
  }

  const targetDir = path.join(getRuntimePaths().petAssetsDir, item.directoryName)
  fs.rmSync(targetDir, { recursive: true, force: true })

  if (getActivePetId() === id) {
    setActivePetId('')
  }

  return true
}

function readPetAsset(packageDir: string, directoryName: string): PetAssetRecord | null {
  try {
    const { manifest, spritesheetPath } = validatePetPackage(packageDir)
    const stats = fs.statSync(spritesheetPath)

    return {
      ...manifest,
      directoryName,
      assetUrl: `/assets/pets/${encodeURIComponent(directoryName)}/${encodeURIComponent(path.basename(spritesheetPath))}`,
      createdAt: stats.birthtime.toISOString(),
      updatedAt: stats.mtime.toISOString(),
    }
  } catch {
    return null
  }
}
