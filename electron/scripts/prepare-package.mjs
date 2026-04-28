// 这个文件用于在打包前整理 Electron 所需的 server/web 构建产物到 app-bundle 目录。
import fs from 'node:fs'
import path from 'node:path'

const electronRoot = path.resolve(import.meta.dirname, '..')
const workspaceRoot = path.resolve(electronRoot, '..')
const serverBundleFile = path.join(workspaceRoot, 'server', 'bundle', 'server.js')
const webDistDir = path.join(workspaceRoot, 'web', 'dist')
const bundleRoot = path.join(electronRoot, 'app-bundle')
const bundleServerDir = path.join(bundleRoot, 'server')
const bundleWebDir = path.join(bundleRoot, 'web')
const bundleServerNodeModulesDir = path.join(bundleServerDir, 'node_modules')
const dependencySearchRoots = [
  path.join(electronRoot, 'node_modules'),
  path.join(workspaceRoot, 'node_modules'),
]
const electronPackageFile = path.join(electronRoot, 'package.json')
const electronPackage = JSON.parse(fs.readFileSync(electronPackageFile, 'utf8'))
const runtimeDependencies = electronPackage.dependencies ?? {}

assertExists(serverBundleFile, '缺少 server bundle，请先构建 server bundle。')
assertExists(webDistDir, '缺少 web/dist，请先构建 web。')

fs.rmSync(bundleRoot, { recursive: true, force: true })
fs.mkdirSync(bundleServerDir, { recursive: true })
fs.mkdirSync(bundleWebDir, { recursive: true })
fs.mkdirSync(bundleServerNodeModulesDir, { recursive: true })

fs.cpSync(serverBundleFile, path.join(bundleServerDir, 'server.js'))
fs.cpSync(path.join(workspaceRoot, 'server', '考研英语.sql'), path.join(bundleServerDir, '考研英语.sql'))
fs.cpSync(webDistDir, bundleWebDir, { recursive: true })
copyRuntimeDependencies()

function assertExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message} 路径：${targetPath}`)
  }
}

function copyRuntimeDependencies() {
  for (const dependencyName of Object.keys(runtimeDependencies)) {
    const sourcePath = resolveRuntimeDependency(dependencyName)
    const targetPath = path.join(bundleServerNodeModulesDir, dependencyName)
    const resolvedSourcePath = fs.realpathSync(sourcePath)

    copyDependencyDirectory(resolvedSourcePath, targetPath)
  }
}

function resolveRuntimeDependency(dependencyName) {
  const versionRange = runtimeDependencies[dependencyName]

  for (const candidate of getRuntimeDependencyCandidates(dependencyName)) {
    const sourcePath = candidate.sourcePath
    const packageJson = readPackageJson(sourcePath)
    if (packageJson && satisfiesDeclaredRange(packageJson.version, versionRange)) {
      return sourcePath
    }

    if (!packageJson && candidate.version && satisfiesDeclaredRange(candidate.version, versionRange)) {
      return sourcePath
    }
  }

  throw new Error(`缺少运行时依赖：${dependencyName}。请先运行 pnpm install 同步 Electron 依赖。`)
}

function getRuntimeDependencyCandidates(dependencyName) {
  const candidates = dependencySearchRoots
    .map((searchRoot) => path.join(searchRoot, dependencyName))
    .filter((sourcePath) => fs.existsSync(sourcePath))
    .map((sourcePath) => ({ sourcePath }))

  const pnpmStoreDir = path.join(workspaceRoot, 'node_modules', '.pnpm')
  if (!fs.existsSync(pnpmStoreDir)) {
    return candidates
  }

  const packageDirName = getPnpmPackageDirName(dependencyName)
  for (const storeEntry of fs.readdirSync(pnpmStoreDir, { withFileTypes: true })) {
    if (!storeEntry.isDirectory() || !storeEntry.name.startsWith(`${packageDirName}@`)) {
      continue
    }

    const sourcePath = path.join(pnpmStoreDir, storeEntry.name, 'node_modules', dependencyName)
    if (fs.existsSync(sourcePath)) {
      candidates.push({
        sourcePath,
        version: getPnpmPackageVersion(storeEntry.name, packageDirName),
      })
    }
  }

  return candidates
}

function getPnpmPackageVersion(storeEntryName, packageDirName) {
  return storeEntryName
    .slice(packageDirName.length + 1)
    .split('_')[0]
}

function getPnpmPackageDirName(dependencyName) {
  return dependencyName.startsWith('@')
    ? dependencyName.replace('/', '+')
    : dependencyName
}

function readPackageJson(packageDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(fs.realpathSync(packageDir), 'package.json'), 'utf8'))
  } catch {
    return null
  }
}

function satisfiesDeclaredRange(version, versionRange) {
  if (!versionRange || versionRange === '*') {
    return true
  }

  if (versionRange.startsWith('^')) {
    const expected = parseVersion(versionRange.slice(1))
    const actual = parseVersion(version)
    if (!expected || !actual || actual.major !== expected.major) {
      return false
    }

    return expected.major === 0
      ? actual.minor === expected.minor
      : true
  }

  return version === versionRange
}

function parseVersion(version) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)/)
  return match
    ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
    : null
}

function copyDependencyDirectory(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true })

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (shouldSkipDependencyEntry(entry.name)) {
      continue
    }

    const sourcePath = path.join(sourceDir, entry.name)
    const targetPath = path.join(targetDir, entry.name)

    if (entry.isDirectory()) {
      copyDependencyDirectory(sourcePath, targetPath)
      continue
    }

    if (entry.isSymbolicLink()) {
      const resolvedSourcePath = fs.realpathSync(sourcePath)
      if (fs.statSync(resolvedSourcePath).isDirectory()) {
        copyDependencyDirectory(resolvedSourcePath, targetPath)
      } else {
        fs.copyFileSync(resolvedSourcePath, targetPath)
      }
      continue
    }

    if (entry.isFile()) {
      fs.copyFileSync(sourcePath, targetPath)
    }
  }
}

function shouldSkipDependencyEntry(entryName) {
  return [
    '.github',
    'benchmark',
    'benchmarks',
    'coverage',
    'docs',
    'example',
    'examples',
    'test',
    'tests',
    '.tonic_example.js',
    '.runkit_example.js',
  ].includes(entryName)
}
