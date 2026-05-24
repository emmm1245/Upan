// 这个文件用于创建 Fastify 应用实例。
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import Fastify from 'fastify'
import type { FastifyReply } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'

import { configureRuntimePaths, getRuntimePaths, type RuntimePathOptions } from './config/paths'
import { isEmbeddedRuntimeMode, type RuntimeMode } from './config/runtime-mode'
import { ensureDatabaseReady } from './db/database'
import { aiRoutes } from './routes/ai'
import { bookshelfRoutes } from './routes/bookshelf'
import { calendarRoutes } from './routes/calendar'
import { englishRoutes } from './routes/english'
import { genericModuleRoutes } from './routes/generic-modules'
import { mathRoutes } from './routes/math'
import { petRoutes } from './routes/pet'
import { uagentRoutes } from './routes/uagent'
import { startUAgentTaskScheduler } from './modules/uagent/scheduler'

export type BuildAppOptions = RuntimePathOptions & {
  enableDocs?: boolean
  logger?: boolean
  rendererDir?: string
  runtimeMode?: RuntimeMode
}

export async function buildApp(options: BuildAppOptions = {}) {
  const {
    enableDocs = true,
    logger = true,
    rendererDir,
    runtimeMode = 'legacy-web',
    ...pathOptions
  } = options

  configureRuntimePaths(pathOptions)
  ensureDatabaseReady()

  const app = Fastify({
    logger,
  })
  const runtimePaths = getRuntimePaths()
  const bookshelfFilesRoot = runtimePaths.bookshelfFilesDir
  const bookshelfThumbnailsRoot = runtimePaths.bookshelfThumbnailsDir
  const bookshelfNotebooksRoot = runtimePaths.bookshelfNotebooksDir
  const bookshelfMineruRoot = runtimePaths.bookshelfMineruDir
  const petAssetsRoot = runtimePaths.petAssetsDir
  const mathSolverUploadsRoot = runtimePaths.mathSolverUploadsDir
  const uagentUploadsRoot = runtimePaths.uagentUploadsDir

  fs.mkdirSync(bookshelfFilesRoot, { recursive: true })
  fs.mkdirSync(bookshelfThumbnailsRoot, { recursive: true })
  fs.mkdirSync(bookshelfNotebooksRoot, { recursive: true })
  fs.mkdirSync(bookshelfMineruRoot, { recursive: true })
  fs.mkdirSync(petAssetsRoot, { recursive: true })
  fs.mkdirSync(mathSolverUploadsRoot, { recursive: true })
  fs.mkdirSync(uagentUploadsRoot, { recursive: true })

  if (!isEmbeddedRuntimeMode(runtimeMode)) {
    await app.register(cors, {
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  }

  if (enableDocs && !isEmbeddedRuntimeMode(runtimeMode)) {
    await app.register(swagger, {
      openapi: {
        openapi: '3.0.3',
        info: {
          title: 'Upan Server API',
          description: 'Upan 本地后端接口文档。',
          version: '1.0.0',
        },
        servers: [
          {
            url: '/',
            description: '当前文档所在服务地址',
          },
        ],
        tags: [
          { name: 'System', description: '系统与健康检查接口。' },
          { name: 'AI', description: 'AI 模板管理与功能绑定接口。' },
          { name: 'English', description: '英语模块的词典、生词和文章相关接口。' },
          { name: 'GenericModules', description: '用户自定义通用模块的标签、错题和知识点相关接口。' },
          { name: 'Math', description: '数学模块的标签、错题和知识点相关接口。' },
          { name: 'Pet', description: '宠物模块的资源导入、展示和激活接口。' },
          { name: 'UAgent', description: 'UAgent 沉浸式工作台的会话、运行与对话接口。' },
          { name: 'Bookshelf', description: '书架模块的 PDF 导入、阅读设置和书籍管理接口。' },
          { name: 'Calendar', description: '日历模块的日程、重复和提醒接口。' },
        ],
      },
    })

    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: {
        docExpansion: 'list',
        deepLinking: false,
      },
      staticCSP: true,
    })
  }

  await app.register(multipart, {
    limits: {
      files: 2,
      fileSize: 1024 * 1024 * 512,
    },
  })

  await app.register(fastifyStatic, {
    root: bookshelfFilesRoot,
    prefix: '/assets/bookshelf/files/',
    decorateReply: false,
    acceptRanges: true,
    cacheControl: false,
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Pragma', 'no-cache')
      res.setHeader('Expires', '0')
    },
  })

  await app.register(fastifyStatic, {
    root: bookshelfThumbnailsRoot,
    prefix: '/assets/bookshelf/thumbnails/',
    decorateReply: false,
  })

  await app.register(fastifyStatic, {
    root: mathSolverUploadsRoot,
    prefix: '/assets/math-solver/uploads/',
    decorateReply: false,
  })

  await app.register(fastifyStatic, {
    root: uagentUploadsRoot,
    prefix: '/assets/uagent/uploads/',
    decorateReply: false,
  })

  await app.register(fastifyStatic, {
    root: petAssetsRoot,
    prefix: '/assets/pets/',
    decorateReply: false,
  })

  app.get('/api/health', {
    schema: {
      tags: ['System'],
      summary: '健康检查',
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
          required: ['ok'],
        },
      },
    },
  }, async () => ({
    ok: true,
  }))

  await app.register(aiRoutes, {
    prefix: '/api/ai',
  })

  await app.register(englishRoutes, {
    prefix: '/api/english',
    runtimeMode,
  })

  await app.register(mathRoutes, {
    prefix: '/api/math',
    runtimeMode,
  })

  await app.register(genericModuleRoutes, {
    prefix: '/api/generic-modules',
    runtimeMode,
  })

  await app.register(petRoutes, {
    prefix: '/api/pet',
  })

  await app.register(calendarRoutes, {
    prefix: '/api/calendar',
  })

  await app.register(uagentRoutes, {
    prefix: '/api/uagent',
    runtimeMode,
  })

  startUAgentTaskScheduler()

  await app.register(bookshelfRoutes, {
    prefix: '/api/bookshelf',
    runtimeMode,
  })

  const normalizedRendererDir = typeof rendererDir === 'string' && rendererDir.trim()
    ? path.resolve(rendererDir)
    : ''

  if (normalizedRendererDir) {
    const webAssetsDir = path.join(normalizedRendererDir, 'web-assets')
    const rendererIndexFile = path.join(normalizedRendererDir, 'index.html')

    if (fs.existsSync(webAssetsDir)) {
      await app.register(fastifyStatic, {
        root: webAssetsDir,
        prefix: '/web-assets/',
        decorateReply: false,
      })
    }

    app.get('/', async (_request, reply) => serveRendererIndex(reply, rendererIndexFile))
    app.get('/*', async (request, reply) => {
      const requestPath = String(request.raw.url ?? '').split('?')[0] || '/'

      if (
        requestPath.startsWith('/api/')
        || requestPath.startsWith('/assets/')
        || requestPath.startsWith('/web-assets/')
        || requestPath.startsWith('/docs')
      ) {
        return reply.callNotFound()
      }

      return serveRendererIndex(reply, rendererIndexFile)
    })
  }

  return app
}

function serveRendererIndex(reply: FastifyReply, rendererIndexFile: string) {
  if (!fs.existsSync(rendererIndexFile)) {
    reply.code(404)
    return {
      message: `未找到前端构建产物：${rendererIndexFile}`,
    }
  }

  reply.type('text/html; charset=utf-8')
  return fs.createReadStream(rendererIndexFile)
}
