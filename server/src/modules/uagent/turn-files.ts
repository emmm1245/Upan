// 管理本轮、会话和长期的本机只读授权，只允许读取确认范围内的文件。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getDatabase } from '../../db/database'
import { folderIdentity, getProjectFolder, readLocalFile } from './project-folder'
import { filePath, listFiles, mediaFor, readFile, type Project } from './workspace'

type Allow = (title: string, detail: string) => Promise<string>
type Grant = { id: string; target: string; directory: number; identity: string; scope: string }
const temporary = new Map<string, Grant & { sessionId: string }>()

function savedGrants(scope: string, sessionId: string) {
  const trusted = getDatabase().prepare('SELECT * FROM uagent_read_grants WHERE scope=?').all(scope) as Grant[]
  return [...Array.from(temporary.values()).filter(g => g.sessionId === sessionId && g.scope === scope), ...trusted]
}

export function listGrants(scope: string, sessionId: string) {
  return savedGrants(scope, sessionId).map(({ id, target, directory }) => ({ id, target, directory: !!directory, trusted: !temporary.has(id) }))
}

export function revokeGrant(scope: string, sessionId: string, id: string) {
  if (temporary.get(id)?.sessionId === sessionId) temporary.delete(id)
  getDatabase().prepare('DELETE FROM uagent_read_grants WHERE id=? AND scope=?').run(id, scope)
}

export function clearSessionGrants(sessionId?: string) {
  for (const [id, item] of temporary) if (!sessionId || item.sessionId === sessionId) temporary.delete(id)
}

function normalize(input: string) {
  const value = input.trim().replaceAll('\\', '/').replace(/^\.\/+/, '')
  if (value === '.' || value === '/' || !value) return ''
  const local = /^[a-z]:\//i.test(value) && process.platform === 'win32'
  const rest = (local ? value.slice(3) : value).replace(/\/$/, '')
  if (!rest) throw new Error('请选择具体子目录，不能访问整个磁盘。')
  const name = filePath(rest)
  if (name.split('/').some(p => p.startsWith('.') || /^(node_modules|__pycache__)$/i.test(p)))
    throw new Error('不能访问隐藏路径或依赖目录。')
  return local ? path.join(value.slice(0, 3), name) : name
}

function inside(root: string, target: string) {
  const relative = path.relative(root, target)
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)
}

function checkedFolder(root: string) {
  let dir = path.parse(root).root
  for (const part of root.slice(dir.length).split(path.sep)) {
    dir = path.join(dir, part)
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false })
    if (!stat?.isDirectory() || stat.isSymbolicLink()) throw new Error('目录不存在或经过链接，请核对本机路径。')
  }
  const real = fs.realpathSync.native(root)
  if (path.relative(real, root)) throw new Error('不能通过别名或链接访问其他目录。')
  return { real, identity: folderIdentity(real) }
}

export function turnFiles(scope: string, project: Project | undefined, allow: Allow, sessionId: string, canRequest: boolean) {
  const grants = new Map<string, { directory: boolean; ready: Promise<string> }>()

  async function authorize(target: string, directory: boolean) {
    const parent = directory ? target : path.dirname(target)
    if (project?.folder && inside(project.folder, parent)) {
      getProjectFolder(project.id)
      return checkedFolder(parent).real
    }
    if (!canRequest) throw new Error('当前模式不允许申请外部访问。')
    for (const grant of savedGrants(scope, sessionId)) {
      if (grant.directory ? !inside(grant.target, parent) : directory || path.relative(grant.target, target) !== '') continue
      const root = grant.directory ? grant.target : path.dirname(grant.target)
      if (checkedFolder(root).identity === grant.identity) return checkedFolder(parent).real
      revokeGrant(scope, sessionId, grant.id)
    }
    for (const [root, grant] of grants) {
      if (grant.directory ? !inside(root, parent) : directory || path.relative(root, target) !== '') continue
      const expected = await grant.ready
      if (checkedFolder(grant.directory ? root : path.dirname(root)).identity !== expected)
        throw new Error('目录已变动，本轮授权已失效。')
      return checkedFolder(parent).real
    }
    const ready = allow(directory ? '只读授权 · 外部目录' : '只读授权 · 外部文件',
      target + '\n\n允许把' + (directory ? '此目录及子目录的文件名和受支持的文件内容' : '此文件名和内容') +
      '发送给当前模型？不允许写入或命令行访问。')
      .then(duration => {
        const identity = checkedFolder(parent).identity
        const id = randomUUID()
        if (duration === 'session') temporary.set(id, { id, sessionId, target, directory: Number(directory), scope, identity })
        if (duration === 'trusted') getDatabase().prepare(
          'INSERT OR REPLACE INTO uagent_read_grants(id,scope,target,directory,identity) VALUES(?,?,?,?,?)'
        ).run(id, scope, target, Number(directory), identity)
        return identity
      })
    // 并行调用共用同一决定。拒绝后本轮不会再次申请相同路径。
    grants.set(target, { directory, ready })
    try { await ready }
    finally {
      if (savedGrants(scope, sessionId).some(grant => grant.target === target)) grants.delete(target)
    }
    return checkedFolder(parent).real
  }

  async function read(input: string) {
    const name = normalize(input)
    if (!path.isAbsolute(name)) return readFile(scope, name)
    const base = filePath(path.basename(name))
    const media = mediaFor(base)
    const root = await authorize(name, false)
    return readLocalFile(root, base, media)
  }

  async function list(input: string, offset: number) {
    const name = normalize(input)
    let entries: string[]
    if (path.isAbsolute(name) || project?.folder) {
      const target = path.isAbsolute(name) ? name : path.join(project!.folder, name)
      const root = await authorize(target, true)
      entries = fs.readdirSync(root, { withFileTypes: true })
        .filter(item => !item.name.startsWith('.') && !/^(node_modules|__pycache__)$/i.test(item.name) && (item.isFile() || item.isDirectory()))
        .map(item => item.name + (item.isDirectory() ? '/' : ''))
    } else {
      const prefix = name ? name + '/' : ''
      const names = listFiles(scope).filter(f => f.path.startsWith(prefix)).map(f => f.path.slice(prefix.length))
      entries = [...new Set(names.map(item => item.includes('/') ? item.split('/')[0] + '/' : item))]
      if (name && !entries.length) throw new Error('工作目录不存在。省略 directory 查看根目录，查看本机路径请传完整绝对路径。')
    }
    return { directory: name || '.', entries: entries.slice(offset, offset + 100),
      ...(entries.length > offset + 100 ? { nextOffset: offset + 100 } : {}) }
  }
  async function directory(input: string) {
    const target = normalize(input)
    if (!path.isAbsolute(target)) throw new Error('外部搜索请指定本机绝对目录，工作空间搜索请省略目录。')
    return authorize(target, true)
  }
  return { list, read, directory }
}
