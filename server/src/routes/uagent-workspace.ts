// 处理项目、工作文件、待审批操作与隔离任务的桌面端请求。
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { getDatabase } from '../db/database'
import { answerInteraction, pendingInteractions } from '../modules/uagent/interactions'
import { findProject, listFiles, listProjects, projectInput, readFile, resolveScope, saveFile, saveProject } from '../modules/uagent/workspace'
import { jobAction, listJobs, sandboxStatus } from '../modules/uagent/sandbox'
import { isSessionBusy } from '../modules/uagent/runtime'
import { listUAgentSessions } from '../modules/uagent/repository'
import { bindProjectFolder } from '../modules/uagent/project-folder'
import { fileSearch } from '../modules/uagent/search-files'
import { clearSessionGrants, listGrants, revokeGrant } from '../modules/uagent/turn-files'

function checkIdle(id: string) {
  if (isSessionBusy(id) || listJobs().some(job => job.sessionId === id && job.running)) throw new Error('请先停止正在进行的任务。')
}

function checkProjectIdle(id: string) {
  for (const session of listUAgentSessions()) if (session.projectId === id) checkIdle(session.id)
}

export function registerWorkspaceRoutes(parent: FastifyInstance) {
  parent.register(async app => {
    app.setErrorHandler((error: Error, _request, reply) => {
      reply.code(400).send({ message: error instanceof z.ZodError ? '输入格式或长度无效。' : error.message })
    })
    app.get('/projects', async () => ({ projects: listProjects(), sandbox: await sandboxStatus() }))
    app.post('/projects', async request => {
      const { folderTicket, ...input } = projectInput.extend({ folderTicket: z.string().uuid().optional() }).parse(request.body)
      return getDatabase().transaction(() => {
        const project = saveProject(input)
        if (!folderTicket) return project
        bindProjectFolder(project.id, folderTicket)
        return findProject(project.id)
      })()
    })
    app.put<{ Params: { id: string } }>('/projects/:id', async request => {
      checkProjectIdle(request.params.id)
      return saveProject(projectInput.parse(request.body), request.params.id)
    })
    app.delete<{ Params: { id: string } }>('/projects/:id', async request => {
      const id = findProject(request.params.id).id
      checkProjectIdle(id)
      const db = getDatabase()
      db.transaction(() => {
        db.prepare('DELETE FROM uagent_files WHERE scope=?').run('project/' + id)
        db.prepare('DELETE FROM uagent_file_versions WHERE scope=?').run('project/' + id)
        db.prepare('DELETE FROM uagent_read_grants WHERE scope=?').run('project/' + id)
        for (const session of listUAgentSessions()) if (session.projectId === id) clearSessionGrants(session.id)
        db.prepare('DELETE FROM uagent_projects WHERE id=?').run(id)
      })()
      return { ok: true }
    })
    app.put<{ Params: { id: string } }>('/sessions/:id/project', async request => {
      const { projectId } = z.object({ projectId: z.string() }).parse(request.body)
      if (projectId) findProject(projectId)
      checkIdle(request.params.id)
      clearSessionGrants(request.params.id)
      const result = getDatabase().prepare('UPDATE uagent_sessions SET project_id=? WHERE id=?').run(projectId || null, request.params.id)
      return { ok: !!result.changes }
    })

    type Params = { kind: string; id: string }
    app.put<{ Params: Params }>('/approval/:kind/:id', async ({ params, body }) => {
      const { mode } = projectInput.pick({ mode: true }).parse(body)
      const { kind, id } = params
      resolveScope(kind, id)
      if (kind === 'project') {
        checkProjectIdle(id)
        getDatabase().prepare('UPDATE uagent_projects SET mode=? WHERE id=?').run(mode, id)
      } else {
        checkIdle(id)
        const result = getDatabase().prepare('UPDATE uagent_sessions SET approval_mode=? WHERE id=? AND project_id IS NULL').run(mode, id)
        if (!result.changes) throw new Error('请在项目中设置审批。')
      }
      return { mode }
    })
    type Querystring = { path: string; revision: string }
    const base = '/files/:kind/:id'
    app.get<{ Params: Params }>(base + '/grants', async ({ params }) =>
      listGrants(resolveScope(params.kind, params.id), params.kind === 'session' ? params.id : ''))
    app.delete<{ Params: Params & { grant: string } }>(base + '/grants/:grant', async ({ params }) => {
      revokeGrant(resolveScope(params.kind, params.id), params.kind === 'session' ? params.id : '', params.grant)
      return { ok: true }
    })
    app.get<{ Params: Params; Querystring: { path: string; version?: string } }>(base + '/versions', async ({ params, query }) => {
      const scope = resolveScope(params.kind, params.id)
      const current = readFile(scope, query.path)
      if (!current || current.media !== 'text/plain') throw new Error('文本文件不存在。')
      const versions = getDatabase().prepare('SELECT id,created_at AS time,length(content) AS size FROM uagent_file_versions WHERE scope=? AND path=? ORDER BY id DESC')
        .all(scope, query.path) as Array<{ id: number }>
      const version = query.version ? Number(query.version) : versions[0]?.id
      const old = version ? getDatabase().prepare('SELECT content FROM uagent_file_versions WHERE scope=? AND path=? AND id=?').get(scope, query.path, version) as { content: Buffer } | undefined : undefined
      return { versions, version, previous: old?.content.toString(), current: current.content.toString(), revision: current.revision }
    })
    app.post<{ Params: Params }>(base + '/restore', async ({ params, body }) => {
      const { path, version, revision } = z.object({ path: z.string(), version: z.number().int().positive(), revision: z.string().min(1) }).parse(body)
      const scope = resolveScope(params.kind, params.id)
      const old = getDatabase().prepare('SELECT content FROM uagent_file_versions WHERE scope=? AND path=? AND id=?').get(scope, path, version) as { content: Buffer } | undefined
      if (!old) throw new Error('版本已过期。')
      return saveFile(scope, path, old.content, revision)
    })
    app.get<{ Params: Params }>(base + '/search', async ({ params, query }) => {
      const input = z.object({ query:z.string().trim().min(1).max(160), offset:z.coerce.number().int().nonnegative().default(0) }).parse(query)
      return fileSearch(resolveScope(params.kind, params.id), new AbortController().signal)(input)
    })
    app.get<{ Params: Params }>(base, async ({ params }) => listFiles(resolveScope(params.kind, params.id)))
    app.post<{ Params: Params }>(base, async request => {
      const file = await request.file({ limits: { fileSize: 10 * 1024 ** 2, files: 1 } })
      if (!file) throw new Error('请选择文件。')
      const data = await file.toBuffer()
      return saveFile(resolveScope(request.params.kind, request.params.id), file.filename, data)
    })
    app.get<{ Params: Params; Querystring: Querystring }>(base + '/content', async ({ params, query }, reply) => {
      const file = readFile(resolveScope(params.kind, params.id), query.path)
      if (!file) throw new Error('文件不存在。')
      return reply.header('Cache-Control', 'no-store').header('Content-Disposition', 'attachment')
        .header('X-Content-Type-Options', 'nosniff').type(file.media).send(file.content)
    })
    app.delete<{ Params: Params; Querystring: Querystring }>(base, async ({ params, query }) => {
      const changes = getDatabase().prepare('DELETE FROM uagent_files WHERE scope=? AND path=? AND revision=?')
        .run(resolveScope(params.kind, params.id), query.path, query.revision).changes
      if (!changes) throw new Error('文件已变更，请刷新。')
      getDatabase().prepare('DELETE FROM uagent_file_versions WHERE scope=? AND path=?').run(resolveScope(params.kind, params.id), query.path)
      return { ok: true }
    })
    app.get<{ Params: { id: string } }>('/sessions/:id/approvals', async ({ params }) => {
      const rows = getDatabase().prepare(
        "SELECT created_at, payload_json FROM uagent_run_events WHERE session_id=? AND type='approval' ORDER BY created_at DESC LIMIT 30"
      ).all(params.id) as Array<{ created_at: string; payload_json: string }>
      return rows.map(row => ({ time: row.created_at, ...JSON.parse(row.payload_json) }))
    })
    app.get('/activity', async () => ({ pending: pendingInteractions(), jobs: listJobs() }))
    app.post<{ Params: { id: string } }>('/interactions/:id', async request => {
      const { sessionId, answer } = z.object({ sessionId: z.string(), answer: z.string().trim().min(1).max(4000).nullable() }).parse(request.body)
      answerInteraction(request.params.id, sessionId, answer)
      return { ok: true }
    })
    app.post<{ Params: { id: string; job: string } }>('/sessions/:id/jobs/:job/stop', async ({ params }) =>
      jobAction(params.id, params.job, true))
  })
}
