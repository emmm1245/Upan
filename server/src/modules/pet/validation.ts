// 这个文件用于校验智能伙伴资源包的 manifest 和 spritesheet 文件。
import fs from 'node:fs'
import path from 'node:path'

import { PET_ATLAS } from './animation-contract'

export type PetManifest = {
  id: string
  displayName: string
  description: string
  spritesheetPath: string
}

export type ValidatedPetPackage = {
  manifest: PetManifest
  manifestPath: string
  spritesheetPath: string
}

export function validatePetPackage(packageDir: string): ValidatedPetPackage {
  const manifestPath = path.join(packageDir, 'pet.json')

  if (!fs.existsSync(manifestPath) || !fs.statSync(manifestPath).isFile()) {
    throw new Error('智能伙伴包缺少 pet.json。')
  }

  const manifest = normalizePetManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf-8')))
  const spritesheetPath = path.resolve(packageDir, manifest.spritesheetPath)
  assertInsideDirectory(packageDir, spritesheetPath)

  if (!fs.existsSync(spritesheetPath) || !fs.statSync(spritesheetPath).isFile()) {
    throw new Error('智能伙伴包缺少 spritesheet.webp。')
  }

  const size = readImageSize(spritesheetPath)

  if (size.width !== PET_ATLAS.width || size.height !== PET_ATLAS.height) {
    throw new Error(`智能伙伴精灵图尺寸应为 ${PET_ATLAS.width}x${PET_ATLAS.height}。`)
  }

  return {
    manifest,
    manifestPath,
    spritesheetPath,
  }
}

export function sanitizePetId(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
}

function normalizePetManifest(input: unknown): PetManifest {
  if (!input || typeof input !== 'object') {
    throw new Error('pet.json 格式无效。')
  }

  const record = input as Record<string, unknown>
  const id = typeof record.id === 'string' ? sanitizePetId(record.id) : ''
  const displayName = typeof record.displayName === 'string' ? record.displayName.trim() : ''
  const description = typeof record.description === 'string' ? record.description.trim() : ''
  const spritesheetPath = typeof record.spritesheetPath === 'string' ? record.spritesheetPath.trim() : ''

  if (!id) {
    throw new Error('pet.json 缺少有效 id。')
  }

  if (!displayName) {
    throw new Error('pet.json 缺少 displayName。')
  }

  if (!spritesheetPath || path.basename(spritesheetPath).toLowerCase() !== 'spritesheet.webp') {
    throw new Error('pet.json 的 spritesheetPath 必须指向 spritesheet.webp。')
  }

  return {
    id,
    displayName,
    description,
    spritesheetPath,
  }
}

function readImageSize(filePath: string) {
  const buffer = fs.readFileSync(filePath)

  if (isWebp(buffer)) {
    return readWebpSize(buffer)
  }

  throw new Error('智能伙伴精灵图只支持 WebP。')
}

function isWebp(buffer: Buffer) {
  return buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
}

function readWebpSize(buffer: Buffer) {
  let offset = 12

  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    const dataOffset = offset + 8

    if (chunkType === 'VP8X' && dataOffset + 10 <= buffer.length) {
      return {
        width: 1 + buffer.readUIntLE(dataOffset + 4, 3),
        height: 1 + buffer.readUIntLE(dataOffset + 7, 3),
      }
    }

    if (chunkType === 'VP8L' && dataOffset + 5 <= buffer.length && buffer[dataOffset] === 0x2f) {
      const bits = buffer.readUInt32LE(dataOffset + 1)

      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      }
    }

    if (chunkType === 'VP8 ' && dataOffset + 10 <= buffer.length) {
      return {
        width: buffer.readUInt16LE(dataOffset + 6) & 0x3fff,
        height: buffer.readUInt16LE(dataOffset + 8) & 0x3fff,
      }
    }

    offset = dataOffset + chunkSize + (chunkSize % 2)
  }

  throw new Error('无法读取 WebP 精灵图尺寸。')
}

function assertInsideDirectory(rootDir: string, targetPath: string) {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(targetPath)
  const relativePath = path.relative(resolvedRoot, resolvedTarget)

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error('智能伙伴资源路径不能指向目录外。')
  }
}
