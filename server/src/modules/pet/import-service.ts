// 这个文件用于把智能伙伴 zip 包导入到本地智能伙伴资源目录。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import extractZip from 'extract-zip'

import { getRuntimePaths } from '../../config/paths'
import { validatePetPackage } from './validation'

export async function importPetZip(sourceZipPath: string) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'upan-pet-'))

  try {
    await extractZip(sourceZipPath, { dir: tempRoot })
    const packageDir = resolveExtractedPetPackageDir(tempRoot)
    const { manifest } = validatePetPackage(packageDir)
    const targetDir = path.join(getRuntimePaths().petAssetsDir, manifest.id)

    fs.rmSync(targetDir, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(targetDir), { recursive: true })
    fs.cpSync(packageDir, targetDir, { recursive: true })

    return manifest.id
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

function resolveExtractedPetPackageDir(tempRoot: string) {
  if (isPetPackageDir(tempRoot)) {
    return tempRoot
  }

  const packageDirs = fs.readdirSync(tempRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(tempRoot, entry.name))
    .filter((dir) => isPetPackageDir(dir))

  if (packageDirs.length === 1 && packageDirs[0]) {
    return packageDirs[0]
  }

  throw new Error('压缩包内应包含一个智能伙伴文件夹，文件夹内有 pet.json 和 spritesheet.webp。')
}

function isPetPackageDir(dir: string) {
  return fs.existsSync(path.join(dir, 'pet.json')) && fs.existsSync(path.join(dir, 'spritesheet.webp'))
}
