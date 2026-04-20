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
const rootNodeModulesDir = path.join(workspaceRoot, 'node_modules')
const nativeRuntimeDependencies = [
  'better-sqlite3',
  'bindings',
  'file-uri-to-path',
]

assertExists(serverBundleFile, '缺少 server bundle，请先构建 server bundle。')
assertExists(webDistDir, '缺少 web/dist，请先构建 web。')

fs.rmSync(bundleRoot, { recursive: true, force: true })
fs.mkdirSync(bundleServerDir, { recursive: true })
fs.mkdirSync(bundleWebDir, { recursive: true })
fs.mkdirSync(bundleServerNodeModulesDir, { recursive: true })

fs.cpSync(serverBundleFile, path.join(bundleServerDir, 'server.js'))
fs.cpSync(path.join(workspaceRoot, 'server', '考研英语.sql'), path.join(bundleServerDir, '考研英语.sql'))
fs.cpSync(webDistDir, bundleWebDir, { recursive: true })
copyNativeRuntimeDependencies()

function assertExists(targetPath, message) {
  if (!fs.existsSync(targetPath)) {
    throw new Error(`${message} 路径：${targetPath}`)
  }
}

function copyNativeRuntimeDependencies() {
  for (const dependencyName of nativeRuntimeDependencies) {
    const sourcePath = path.join(rootNodeModulesDir, dependencyName)
    const targetPath = path.join(bundleServerNodeModulesDir, dependencyName)
    const resolvedSourcePath = fs.realpathSync(sourcePath)

    assertExists(sourcePath, `缺少 native 运行时依赖：${dependencyName}`)
    fs.cpSync(resolvedSourcePath, targetPath, {
      recursive: true,
      force: true,
    })
  }
}
