// 这个文件用于提供可编程启动和关闭本地后端服务的入口。
import type { FastifyInstance } from 'fastify'

import { buildApp, type BuildAppOptions } from './app'
import { closeDatabase } from './db/database'
import { prepareProjectFolder, getProjectFolder } from './modules/uagent/project-folder'
import { filePath, readFile } from './modules/uagent/workspace'
import path from 'node:path'
import { aiDevTools } from './modules/ai/provider'

const DEFAULT_PORT = 42713
const DEFAULT_HOST = '127.0.0.1'

export type StartServerOptions = BuildAppOptions & {
  host?: string
  port?: number
}

export async function startServer(options: StartServerOptions = {}) {
  const {
    host = DEFAULT_HOST,
    port = DEFAULT_PORT,
    ...appOptions
  } = options
  const app = await buildApp(appOptions)

  await app.listen({ host, port })
  const addressInfo = app.server.address()
  const resolvedPort = typeof addressInfo === 'object' && addressInfo && 'port' in addressInfo
    ? Number(addressInfo.port)
    : port

  return {
    app,
    aiDevTools,
    prepareProjectFolder,
    getProjectFolder,
    projectFile(id: string, name: string) {
      const root = getProjectFolder(id)
      if (!root || !readFile('project/' + id, name)) throw new Error('找不到项目文件。')
      return path.join(root, filePath(name))
    },
    host,
    port: resolvedPort,
    async close() {
      await closeServer(app)
    },
  }
}

export async function closeServer(app: FastifyInstance) {
  await app.close()
  closeDatabase()
}
