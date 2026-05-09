// 这个文件用于在 Electron 主进程中导出和导入 Upan 迁移压缩包。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import extractZip from 'extract-zip'
import yazl from 'yazl'

const MIGRATION_SCHEMA_VERSION = 1

const ROOT_FILE_ENTRIES = ['renderer-state.json']
const ROOT_DIR_ENTRIES = [
  'data',
  'Local Storage',
  'File System',
  'WebStorage',
  'blob_storage',
]
const REQUIRED_IMPORT_ENTRIES = new Set(['data', 'renderer-state.json'])

export type DataMigrationResult = {
  ok: boolean
  filePath?: string
  message?: string
}

type ImportDataMigrationOptions = {
  beforeReplace?: () => Promise<void> | void
  log?: (message: string) => void
}

type MigrationManifest = {
  appName: 'Upan'
  schemaVersion: number
  exportedAt: string
  platform: NodeJS.Platform
  includedEntries: string[]
  skippedRuntimeFiles: string[]
}

export async function exportDataMigrationZip(userDataDir: string, targetZipPath: string): Promise<DataMigrationResult> {
  const zipPath = ensureZipExtension(targetZipPath)
  const skippedRuntimeFiles: string[] = []
  const manifest: MigrationManifest = {
    appName: 'Upan',
    schemaVersion: MIGRATION_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    platform: process.platform,
    includedEntries: listExistingMigrationEntries(userDataDir),
    skippedRuntimeFiles,
  }

  await writeMigrationZip(userDataDir, zipPath, manifest, skippedRuntimeFiles)

  return {
    ok: true,
    filePath: zipPath,
  }
}

export async function importDataMigrationZip(
  userDataDir: string,
  sourceZipPath: string,
  options: ImportDataMigrationOptions = {},
): Promise<DataMigrationResult> {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'upan-migration-'))

  try {
    options.log?.(`extract:start source=${sourceZipPath} temp=${tempRoot}`)
    await extractZip(sourceZipPath, { dir: tempRoot })
    options.log?.('extract:done')
    validateMigrationPackage(tempRoot)
    options.log?.('validate:done')
    await options.beforeReplace?.()
    options.log?.('replace:start')
    replaceMigrationData(userDataDir, tempRoot, options.log)
    options.log?.('replace:done')

    return {
      ok: true,
      filePath: sourceZipPath,
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true })
    options.log?.(`temp:removed path=${tempRoot}`)
  }
}

function ensureZipExtension(filePath: string) {
  return filePath.toLowerCase().endsWith('.zip') ? filePath : `${filePath}.zip`
}

function listExistingMigrationEntries(userDataDir: string) {
  return [...ROOT_FILE_ENTRIES, ...ROOT_DIR_ENTRIES].filter((entryName) =>
    fs.existsSync(path.join(userDataDir, entryName)),
  )
}

async function writeMigrationZip(
  userDataDir: string,
  zipPath: string,
  manifest: MigrationManifest,
  skippedRuntimeFiles: string[],
) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true })

  const zipFile = new yazl.ZipFile()

  for (const fileName of ROOT_FILE_ENTRIES) {
    const absolutePath = path.join(userDataDir, fileName)

    if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile() && shouldAddFile(absolutePath, fileName, skippedRuntimeFiles)) {
      zipFile.addFile(absolutePath, toZipPath(fileName))
    }
  }

  for (const dirName of ROOT_DIR_ENTRIES) {
    const absolutePath = path.join(userDataDir, dirName)

    if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isDirectory()) {
      addDirectoryToZip(zipFile, absolutePath, dirName, skippedRuntimeFiles)
    }
  }

  zipFile.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'), 'manifest.json')
  zipFile.end()
  await pipeline(zipFile.outputStream, fs.createWriteStream(zipPath))
}

function addDirectoryToZip(zipFile: yazl.ZipFile, absoluteDir: string, zipDir: string, skippedRuntimeFiles: string[]) {
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const absolutePath = path.join(absoluteDir, entry.name)
    const zipPath = path.join(zipDir, entry.name)

    if (entry.isDirectory()) {
      addDirectoryToZip(zipFile, absolutePath, zipPath, skippedRuntimeFiles)
      continue
    }

    if (entry.isFile() && shouldAddFile(absolutePath, zipPath, skippedRuntimeFiles)) {
      zipFile.addFile(absolutePath, toZipPath(zipPath))
    }
  }
}

function shouldAddFile(absolutePath: string, zipPath: string, skippedRuntimeFiles: string[]) {
  if (isRuntimeLockFile(absolutePath)) {
    skippedRuntimeFiles.push(toZipPath(zipPath))
    return false
  }

  try {
    const handle = fs.openSync(absolutePath, 'r')
    fs.closeSync(handle)
    return true
  } catch (error) {
    if (zipPath.startsWith('data' + path.sep) || zipPath === 'data') {
      throw error
    }

    skippedRuntimeFiles.push(toZipPath(zipPath))
    return false
  }
}

function isRuntimeLockFile(absolutePath: string) {
  return path.basename(absolutePath).toUpperCase() === 'LOCK'
}

function validateMigrationPackage(packageDir: string) {
  const manifestFile = path.join(packageDir, 'manifest.json')
  const databaseFile = path.join(packageDir, 'data', 'upan.db')

  if (!fs.existsSync(manifestFile)) {
    throw new Error('迁移包缺少 manifest.json。')
  }

  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf-8')) as Partial<MigrationManifest>

  if (manifest.appName !== 'Upan' || manifest.schemaVersion !== MIGRATION_SCHEMA_VERSION) {
    throw new Error('迁移包格式不兼容。')
  }

  if (!fs.existsSync(databaseFile) || !fs.statSync(databaseFile).isFile()) {
    throw new Error('迁移包缺少 data/upan.db。')
  }
}

function replaceMigrationData(userDataDir: string, packageDir: string, log?: (message: string) => void) {
  for (const entryName of [...ROOT_FILE_ENTRIES, ...ROOT_DIR_ENTRIES]) {
    replaceMigrationEntry({
      userDataDir,
      packageDir,
      entryName,
      required: REQUIRED_IMPORT_ENTRIES.has(entryName),
      log,
    })
  }
}

function replaceMigrationEntry(input: {
  userDataDir: string
  packageDir: string
  entryName: string
  required: boolean
  log?: (message: string) => void
}) {
  const { userDataDir, packageDir, entryName, required, log } = input
  const sourcePath = path.join(packageDir, entryName)
  const targetPath = path.join(userDataDir, entryName)
  const stagingPath = path.join(userDataDir, `.migration-import-${sanitizeStagingName(entryName)}`)

  assertInsideDirectory(userDataDir, targetPath)
  assertInsideDirectory(userDataDir, stagingPath)
  fs.rmSync(stagingPath, { recursive: true, force: true })

  const hasSource = fs.existsSync(sourcePath)

  if (hasSource) {
    log?.(`replace:stage:start entry=${entryName}`)
    copyEntry(sourcePath, stagingPath)
    log?.(`replace:stage:done entry=${entryName}`)
  }

  try {
    log?.(`replace:remove-target:start entry=${entryName}`)
    fs.rmSync(targetPath, { recursive: true, force: true })
    log?.(`replace:remove-target:done entry=${entryName}`)
  } catch (error) {
    fs.rmSync(stagingPath, { recursive: true, force: true })

    if (!required) {
      log?.(`replace:skip-locked-runtime entry=${entryName} error=${formatReplaceError(error)}`)
      return
    }

    throw error
  }

  if (!hasSource) {
    log?.(`replace:no-source entry=${entryName}`)
    return
  }

  log?.(`replace:activate:start entry=${entryName}`)
  fs.renameSync(stagingPath, targetPath)
  log?.(`replace:activate:done entry=${entryName}`)
}

function copyEntry(sourcePath: string, targetPath: string) {
  const sourceStats = fs.statSync(sourcePath)

  if (sourceStats.isDirectory()) {
    fs.cpSync(sourcePath, targetPath, { recursive: true })
    return
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(sourcePath, targetPath)
}

function sanitizeStagingName(entryName: string) {
  return entryName.replace(/[^a-zA-Z0-9.-]/g, '-')
}

function formatReplaceError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function assertInsideDirectory(rootDir: string, targetPath: string) {
  const resolvedRoot = path.resolve(rootDir)
  const resolvedTarget = path.resolve(targetPath)
  const relativePath = path.relative(resolvedRoot, resolvedTarget)

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`拒绝访问用户数据目录外的路径：${targetPath}`)
  }
}

function toZipPath(filePath: string) {
  return filePath.split(path.sep).join('/')
}
