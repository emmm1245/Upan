// 将桌面端选中的文件夹绑定到项目，限制文件操作范围并检查外部修改。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getDatabase } from '../../db/database'

type Folder = { root: string; identity: string }
let choice: (Folder & { ticket: string }) | undefined

export function folderIdentity(root: string) {
  const stat = fs.lstatSync(root, { bigint: true })
  if (!stat.isDirectory() || fs.realpathSync.native(root) !== root) throw new Error('请选择本机的实际文件夹。')
  return stat.dev + ':' + stat.ino
}

// 路径只由主进程的系统选择器提供，创建项目的请求只能提交一次性凭据。
export function prepareProjectFolder(selected: string) {
  const root = fs.realpathSync.native(selected)
  if (root.startsWith('\\\\') || root === path.parse(root).root) throw new Error('请选择本机磁盘内的子文件夹。')
  choice = { root, identity: folderIdentity(root), ticket: randomUUID() }
  return { ticket: choice.ticket, path: root, name: path.basename(root) }
}

export function bindProjectFolder(id: string, ticket: string) {
  if (!choice || choice.ticket !== ticket || folderIdentity(choice.root) !== choice.identity) throw new Error('请重新选择项目文件夹。')
  getDatabase().prepare('INSERT INTO uagent_project_folders(project_id,root,identity) VALUES(?,?,?)')
    .run(id, choice.root, choice.identity)
  choice = undefined
}

export function getProjectFolder(id: string) {
  const folder = getDatabase().prepare('SELECT root,identity FROM uagent_project_folders WHERE project_id=?').get(id) as Folder | undefined
  if (!folder) return ''
  try {
    if (folderIdentity(folder.root) === folder.identity) return folder.root
  } catch { /* 文件夹被移走或不再可访问 */ }
  throw new Error('项目文件夹已移走、被替换或不可用，请恢复原文件夹。')
}

const ignored = /^(?:\.|node_modules$|__pycache__$)/i
function inspect(root: string, relative: string, create = false) {
  let target = root
  const parts = relative.split('/')
  for (const [index, part] of parts.entries()) {
    if (ignored.test(part) || /[\\:]/.test(part) || !part) throw new Error('不能访问隐藏路径或依赖目录。')
    target = path.join(target, part)
    const last = index === parts.length - 1
    let stat = fs.lstatSync(target, { throwIfNoEntry: false, bigint: true })
    if (!stat) {
      if (last || !create) return
      fs.mkdirSync(target)
      stat = fs.lstatSync(target, { bigint: true })
    }
    if (stat.isSymbolicLink() || fs.realpathSync.native(target) !== target ||
        (last ? !stat.isFile() || stat.nlink !== 1n : !stat.isDirectory())) {
      throw new Error('路径冲突，不能访问链接、别名或特殊文件。')
    }
    if (last) return {
      path: relative, size: Number(stat.size), updatedAt: stat.mtime.toISOString(),
      revision: [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join('-'),
    }
  }
}

export function listLocalFiles(root: string, validate: (name: string) => string, mediaFor: (name: string) => string) {
  const files = []
  for (const item of walkLocalFiles(root, validate, mediaFor, 5000)) {
    if (item) files.push(item)
    if (files.length >= 200) break
  }
  return files
}

export function* walkLocalFiles(root: string, validate: (name: string) => string, mediaFor: (name: string) => string, remaining = Infinity) {
  const dirs = ['']
  while (dirs.length && remaining > 0) {
    const dir = dirs.shift()!
    const folder = path.join(root, dir).replace(/[\\/]$/, '')
    let entries
    try {
      if (fs.realpathSync.native(folder) !== folder) continue
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch { continue }
    for (const entry of entries) {
      if (--remaining < 0) break
      const name = dir + entry.name
      if (ignored.test(entry.name) || entry.isSymbolicLink()) continue
      try {
        if (validate(name) !== name) continue
        if (entry.isDirectory()) {
          const full = path.join(root, name)
          if (fs.realpathSync.native(full) === full) dirs.push(name + '/')
        } else if (entry.isFile()) {
          const media = mediaFor(name)
          const info = inspect(root, name)
          if (info && info.size <= limit(media)) yield { ...info, media }
        }
      } catch { /* 跳过不支持的文件和无法访问的条目 */ }
    }
  }
}

function limit(media: string) { return (media === 'text/plain' ? 1 : 10) * 1024 ** 2 }

export function readLocalFile(root: string, name: string, media: string) {
  const info = inspect(root, name)
  if (!info) return
  if (info.size > limit(media)) throw new Error('文件超过读取限制。')
  const content = fs.readFileSync(path.join(root, name))
  if (media === 'text/plain') {
    if (content.includes(0)) throw new Error('无法读取二进制文本。')
    new TextDecoder('utf-8', { fatal: true }).decode(content)
  }
  return { content, media, revision: info.revision }
}

export function saveLocalFile(root: string, name: string, content: Buffer, media: string, revision: string) {
  if (content.length > limit(media)) throw new Error('文件超过写入限制。')
  const old = inspect(root, name, !revision)
  if ((old?.revision ?? '') !== revision) throw new Error('文件已存在或发生变动，请重新读取后再操作。')
  const target = path.join(root, name)
  if (!old) fs.writeFileSync(target, content, { flag: 'wx' })
  else {
    const temp = path.join(path.dirname(target), '.upan-' + randomUUID())
    fs.writeFileSync(temp, content, { flag: 'wx', mode: 0o600 })
    try {
      if (inspect(root, name)?.revision !== revision) throw new Error('文件已发生变动。')
      fs.renameSync(temp, target)
    } finally {
      if (fs.existsSync(temp)) fs.unlinkSync(temp)
    }
  }
  return { path: name, size: content.length, location: '项目文件夹/' + name }
}
