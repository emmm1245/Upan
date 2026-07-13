// 这个文件用于统一管理 server 的资源目录与用户数据目录路径。
import path from 'node:path'

export type RuntimePathOptions = {
  cwd?: string
  dataDir?: string
  resourceDir?: string
}

export type RuntimePaths = {
  cwd: string
  resourceDir: string
  dataDir: string
  backupDir: string
  databaseFile: string
  graduateSqlFile: string
  bookshelfRootDir: string
  bookshelfFilesDir: string
  bookshelfThumbnailsDir: string
  bookshelfNotebooksDir: string
  bookshelfMineruDir: string
  petRootDir: string
  petAssetsDir: string
  mathSolverRootDir: string
  mathSolverUploadsDir: string
  uagentRootDir: string
  uagentUploadsDir: string
}

let runtimePathOptions: RuntimePathOptions = {}

export function configureRuntimePaths(options: RuntimePathOptions) {
  runtimePathOptions = {
    ...runtimePathOptions,
    ...options,
  }
}

export function getRuntimePaths(): RuntimePaths {
  const cwd = runtimePathOptions.cwd ?? process.cwd()
  const resourceDir = runtimePathOptions.resourceDir ?? cwd
  const dataDir = runtimePathOptions.dataDir ?? path.resolve(cwd, 'data')
  const bookshelfRootDir = path.join(dataDir, 'bookshelf')
  const petRootDir = path.join(dataDir, 'pets')
  const mathSolverRootDir = path.join(dataDir, 'math-solver')
  const uagentRootDir = path.join(dataDir, 'uagent')

  return {
    cwd,
    resourceDir,
    dataDir,
    backupDir: path.join(dataDir, 'backups'),
    databaseFile: path.join(dataDir, 'upan.db'),
    graduateSqlFile: path.join(resourceDir, '考研英语.sql'),
    bookshelfRootDir,
    bookshelfFilesDir: path.join(bookshelfRootDir, 'files'),
    bookshelfThumbnailsDir: path.join(bookshelfRootDir, 'thumbnails'),
    bookshelfNotebooksDir: path.join(bookshelfRootDir, 'notebooks'),
    bookshelfMineruDir: path.join(bookshelfRootDir, 'mineru'),
    petRootDir,
    petAssetsDir: path.join(petRootDir, 'assets'),
    mathSolverRootDir,
    mathSolverUploadsDir: path.join(mathSolverRootDir, 'uploads'),
    uagentRootDir,
    uagentUploadsDir: path.join(uagentRootDir, 'uploads'),
  }
}

export function resolveFlatUploadFilePath(uploadDir: string, filePath: string) {
  const normalizedFilePath = filePath.trim()

  if (
    !normalizedFilePath
    || path.isAbsolute(normalizedFilePath)
    || path.basename(normalizedFilePath) !== normalizedFilePath
  ) {
    return null
  }

  const resolvedUploadDir = path.resolve(uploadDir)
  const resolvedFilePath = path.resolve(resolvedUploadDir, normalizedFilePath)
  const relativePath = path.relative(resolvedUploadDir, resolvedFilePath)

  if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    return null
  }

  return resolvedFilePath
}
