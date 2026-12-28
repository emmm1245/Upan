// 按会话和项目管理工作文件，将绑定项目的读写交给本地文件夹。
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { getDatabase } from '../../db/database'
import { getUAgentSessionById } from './repository'
import { getProjectFolder, listLocalFiles, readLocalFile, saveLocalFile } from './project-folder'

export const projectInput = z.object({
  name: z.string().trim().min(1).max(80),
  instructions: z.string().max(6000).default(''),
  memory: z.string().max(4000).default(''),
  mode: z.enum(['read', 'review', 'auto']).default('review'),
  external: z.boolean().default(false),
})
export type Project = z.infer<typeof projectInput> & { id: string; folder: string }

export function listProjects(): Project[] {
  const rows = getDatabase().prepare("SELECT id,name,instructions,memory,mode,external,coalesce(root,'') AS folder FROM uagent_projects LEFT JOIN uagent_project_folders ON project_id=id ORDER BY updated_at DESC").all() as Project[]
  return rows.map(row => ({ ...row, external: Boolean(row.external) }))
}

export function findProject(id: string) {
  const project = listProjects().find(item => item.id === id)
  if (!project) throw new Error('项目不存在。')
  return project
}

export function saveProject(input: z.infer<typeof projectInput>, id?: string) {
  const data = { ...input, external: Number(input.external), id: id ?? randomUUID(), updated: new Date().toISOString() }
  if (id) findProject(id)
  getDatabase().prepare(
    'INSERT INTO uagent_projects(id,name,instructions,memory,mode,external,updated_at) VALUES(@id,@name,@instructions,@memory,@mode,@external,@updated) ' +
    'ON CONFLICT(id) DO UPDATE SET name=@name,instructions=@instructions,memory=@memory,mode=@mode,external=@external,updated_at=@updated'
  ).run(data)
  return findProject(data.id)
}

export function sessionScope(session: { projectId: string; id: string }) {
  return session.projectId ? 'project/' + session.projectId : 'session/' + session.id
}

export function resolveScope(kind: string, id: string) {
  if (kind === 'project') return 'project/' + findProject(id).id
  if (kind !== 'session') throw new Error('文件范围无效。')
  const session = getUAgentSessionById(id)
  if (!session) throw new Error('会话不存在。')
  return sessionScope(session)
}

export function filePath(value: string) {
  const path = value.trim().normalize('NFC')
  if (!path || path.length > 200 || path.split('/').some(part =>
    !part || part !== part.trim() || /[\\:*?"<>|\x00-\x1f]|\.$/.test(part) ||
    /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) throw new Error('请使用有效的相对路径，子目录用 / 分隔。')
  return path
}

type FileInfo = { path: string; media: string; size: number; revision: string; updatedAt: string }
export function localRoot(scope: string) {
  return scope.startsWith('project/') ? getProjectFolder(scope.slice(8)) : ''
}
export function listFiles(scope: string) {
  const root = localRoot(scope)
  if (root) return listLocalFiles(root, filePath, mediaFor)
  return getDatabase().prepare('SELECT path,media,length(content) AS size,revision,updated_at AS updatedAt FROM uagent_files WHERE scope=? ORDER BY path')
    .all(scope) as FileInfo[]
}

export function readFile(scope: string, path: string) {
  const root = localRoot(scope)
  const name = filePath(path)
  if (root) return readLocalFile(root, name, mediaFor(name))
  return getDatabase().prepare('SELECT content,revision,media FROM uagent_files WHERE scope=? AND path=?')
    .get(scope, name) as { content: Buffer; revision: string; media: string } | undefined
}

export const binaryTypes: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
export function mediaFor(path: string) {
  const suffix = path.split('.').pop()!.toLowerCase()
  if (Object.hasOwn(binaryTypes, suffix)) return binaryTypes[suffix]!
  if (!/\.(md|txt|csv|json|tsv|py|tex|yaml|yml|log|js|ts|css|html|xml|vue|tsx|jsx|rs|go|java|c|cpp|h|sql|toml)$/i.test(path))
    throw new Error('请选择文本、代码、PDF 或图片文件。')
  return 'text/plain'
}
export function saveFile(scope: string, name: string, content: Buffer, revision = '') {
  const path = filePath(name)
  const previous = revision ? readFile(scope, path) : undefined
  const db = getDatabase()
  return db.transaction(() => {
    if (previous?.media === 'text/plain' && previous.revision === revision && !previous.content.equals(content)) {
      db.prepare('INSERT INTO uagent_file_versions(scope,path,content,created_at) VALUES(?,?,?,?)')
        .run(scope, path, previous.content, new Date().toISOString())
      db.prepare('DELETE FROM uagent_file_versions WHERE id IN (SELECT id FROM uagent_file_versions WHERE scope=? AND path=? ORDER BY id DESC LIMIT -1 OFFSET 20)').run(scope, path)
      db.prepare('DELETE FROM uagent_file_versions WHERE id IN (SELECT id FROM uagent_file_versions WHERE scope=? ORDER BY id DESC LIMIT -1 OFFSET 100)').run(scope)
    }
    const result = writeContent(scope, path, content, revision)
    return { ...result, scope }
  })()
}

function writeContent(scope: string, name: string, content: Buffer, revision: string) {
  const path = filePath(name)
  const media = mediaFor(path)
  if (media === 'text/plain') {
    if (content.includes(0)) throw new Error('请选择有效文本。')
    new TextDecoder('utf-8', { fatal: true }).decode(content)
  }
  const root = localRoot(scope)
  if (root) return saveLocalFile(root, path, content, media, revision)
  const files = listFiles(scope)
  const old = files.find(file => file.path === path)
  if ((old?.revision ?? '') !== revision) throw new Error('文件已存在或发生变动，请重新读取后再操作。')
  const target = path.toLowerCase()
  if (files.some(file => file.path !== path && (file.path.toLowerCase() === target ||
    file.path.toLowerCase().startsWith(target + '/') || target.startsWith(file.path.toLowerCase() + '/'))))
    throw new Error('文件路径冲突。')
  if ((!old && files.length >= 200) || content.length > (media === 'text/plain' ? 1 : 10) * 1024 ** 2 ||
    files.reduce((n, f) => n + f.size, 0) - (old?.size ?? 0) + content.length > 50 * 1024 ** 2)
    throw new Error('最多 200 个文件、共 50 MB，单个文本限 1 MB，图片或 PDF 限 10 MB。')
  getDatabase().prepare('INSERT OR REPLACE INTO uagent_files(scope,path,content,media,revision,updated_at) VALUES(?,?,?,?,?,?)')
    .run(scope, path, content, media, randomUUID(), new Date().toISOString())
  return { path, size: content.length, location: '工作文件/' + path + '（应用内保存，可导出）' }
}
