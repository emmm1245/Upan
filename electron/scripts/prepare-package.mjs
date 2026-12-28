// 这个文件用于在打包前整理 Electron 主进程与内置 server/web 所需的构建产物。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const electronRoot = path.resolve(import.meta.dirname, '..')
const workspaceRoot = path.resolve(electronRoot, '..')
const serverBundleFile = path.join(workspaceRoot, 'server', 'bundle', 'server.js')
const webDistDir = path.join(workspaceRoot, 'web', 'dist')
const bundleRoot = path.join(electronRoot, 'app-bundle')
const bundleServerDir = path.join(bundleRoot, 'server')
const bundleWebDir = path.join(bundleRoot, 'web')
const bundleServerNodeModulesDir = path.join(bundleServerDir, 'node_modules')
const mainProcessNodeModulesDir = path.join(electronRoot, 'dist', 'node_modules')
const dependencySearchRoots = [
  path.join(electronRoot, 'node_modules'),
  path.join(workspaceRoot, 'node_modules'),
]
const electronPackageFile = path.join(electronRoot, 'package.json')
const electronPackage = JSON.parse(fs.readFileSync(electronPackageFile, 'utf8'))
const runtimeDependencies = electronPackage.dependencies ?? {}
const mainProcessRuntimeDependencies = ['extract-zip', 'yazl']

assertExists(serverBundleFile, '缺少 server bundle，请先构建 server bundle。')
assertExists(webDistDir, '缺少 web/dist，请先构建 web。')
assertExists(path.join(electronRoot, 'dist'), '缺少 Electron dist，请先构建 Electron。')

fs.rmSync(bundleRoot, { recursive: true, force: true })
fs.rmSync(mainProcessNodeModulesDir, { recursive: true, force: true })
fs.mkdirSync(bundleServerDir, { recursive: true })
fs.mkdirSync(bundleWebDir, { recursive: true })
fs.mkdirSync(bundleServerNodeModulesDir, { recursive: true })
fs.mkdirSync(mainProcessNodeModulesDir, { recursive: true })

fs.cpSync(serverBundleFile, path.join(bundleServerDir, 'server.js'))
fs.cpSync(path.join(workspaceRoot, 'server', '考研英语.sql'), path.join(bundleServerDir, '考研英语.sql'))
fs.cpSync(webDistDir, bundleWebDir, { recursive: true })
copyRuntimeDependencies()
copyMainProcessRuntimeDependencies()
const serverRoot = path.join(workspaceRoot, 'server')
fs.copyFileSync(path.join(serverRoot, 'sandbox.cjs'), path.join(bundleServerDir, 'sandbox.cjs'))
const serverPackage = readPackageJson(serverRoot)
if (process.platform === 'win32' && process.arch === 'x64') {
  for (const name of ['@microsoft/mxc-sdk', 'node-win-x64']) {
    copyDependencyTree(name, serverPackage.dependencies[name] ?? serverPackage.optionalDependencies[name], bundleServerNodeModulesDir, serverRoot, new Set())
  }
}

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

function copyMainProcessRuntimeDependencies() {
  const copiedDependencies = new Set()

  for (const dependencyName of mainProcessRuntimeDependencies) {
    copyDependencyTree(
      dependencyName,
      runtimeDependencies[dependencyName],
      mainProcessNodeModulesDir,
      electronRoot,
      copiedDependencies,
    )
  }
}

function copyDependencyTree(dependencyName, versionRange, targetNodeModulesDir, issuerDir, copiedDependencies) {
  const sourcePath = resolveRuntimeDependency(dependencyName, versionRange, issuerDir)
  const resolvedSourcePath = fs.realpathSync(sourcePath)
  const packageJson = readPackageJson(resolvedSourcePath)
  const targetPath = path.join(targetNodeModulesDir, dependencyName)
  const packageKey = `${resolvedSourcePath}->${targetPath}`

  if (copiedDependencies.has(packageKey)) {
    return
  }

  copiedDependencies.add(packageKey)

  copyDependencyDirectory(resolvedSourcePath, targetPath)

  // Koffi 按相对路径加载同级的可选原生模块。
  if (dependencyName === 'koffi') {
    const binding = '@koromix/koffi-win32-x64'
    copyDependencyTree(binding, packageJson.optionalDependencies[binding], targetNodeModulesDir, resolvedSourcePath, copiedDependencies)
  }

  for (const [childDependencyName, childVersionRange] of Object.entries(packageJson?.dependencies ?? {})) {
    copyDependencyTree(
      childDependencyName,
      childVersionRange,
      path.join(targetPath, 'node_modules'),
      resolvedSourcePath,
      copiedDependencies,
    )
  }
}

function resolveRuntimeDependency(dependencyName, versionRange = runtimeDependencies[dependencyName], issuerDir) {
  const resolvedByNode = issuerDir
    ? resolveRuntimeDependencyByNode(dependencyName, versionRange, issuerDir)
    : null

  if (resolvedByNode) {
    return resolvedByNode
  }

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

function resolveRuntimeDependencyByNode(dependencyName, versionRange, issuerDir) {
  try {
    const packageRoot = findPackageRoot(require.resolve(dependencyName, { paths: [issuerDir] }), dependencyName)
    const packageJson = readPackageJson(packageRoot)

    return packageJson && satisfiesDeclaredRange(packageJson.version, versionRange)
      ? packageRoot
      : null
  } catch {
    return null
  }
}

function findPackageRoot(resolvedModulePath, dependencyName) {
  let currentDir = fs.statSync(resolvedModulePath).isDirectory()
    ? resolvedModulePath
    : path.dirname(resolvedModulePath)

  while (currentDir !== path.dirname(currentDir)) {
    const packageJson = readPackageJson(currentDir)

    if (packageJson?.name === dependencyName) {
      return currentDir
    }

    currentDir = path.dirname(currentDir)
  }

  throw new Error(`无法定位运行时依赖根目录：${dependencyName}`)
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

  if (versionRange.startsWith('~')) {
    const expected = parseVersion(versionRange.slice(1))
    const actual = parseVersion(version)

    return Boolean(expected && actual && actual.major === expected.major && actual.minor === expected.minor)
  }

  if (versionRange.startsWith('>=')) {
    const expected = parseVersion(versionRange.slice(2))
    const actual = parseVersion(version)

    return Boolean(expected && actual && compareVersions(actual, expected) >= 0)
  }

  if (/^\d+$/.test(versionRange)) {
    const actual = parseVersion(version)

    return Boolean(actual && actual.major === Number(versionRange))
  }

  if (/^\d+\.\d+$/.test(versionRange)) {
    const [major, minor] = versionRange.split('.').map(Number)
    const actual = parseVersion(version)

    return Boolean(actual && actual.major === major && actual.minor === minor)
  }

  return version === versionRange
}

function parseVersion(version) {
  const match = version.match(/^(\d+)\.(\d+)\.(\d+)/)
  return match
    ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
    : null
}

function compareVersions(actual, expected) {
  if (actual.major !== expected.major) {
    return actual.major - expected.major
  }

  if (actual.minor !== expected.minor) {
    return actual.minor - expected.minor
  }

  return actual.patch - expected.patch
}

function copyDependencyDirectory(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true })

  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    // Windows x64 进程隔离需要同时保留运行库与能力探测程序。
    if (sourceDir.endsWith(path.join('@microsoft', 'mxc-sdk', 'bin')) && entry.name !== 'x64') continue
    if (sourceDir.endsWith(path.join('@microsoft', 'mxc-sdk', 'bin', 'x64')) && !['mxc_ffi.dll', 'wxc-exec.exe', '_manifest'].includes(entry.name)) continue
    if (sourceDir.endsWith(path.join('node-pty', 'prebuilds')) && entry.name !== 'win32-x64') continue
    if (sourceDir.includes(path.join('node-pty', 'prebuilds')) && entry.name.endsWith('.pdb')) continue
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
