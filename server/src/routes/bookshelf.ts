// 这个文件用于注册书架模块的导入、阅读和书籍管理接口。
import { randomUUID } from 'node:crypto'
import { registerStickyNoteRoutes } from './bookshelf-sticky-notes'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { FastifyPluginAsync } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'
import type { UIMessage } from 'ai'

import { getRuntimePaths } from '../config/paths'
import type { RuntimeMode } from '../config/runtime-mode'
import type { AiReasoningEffort } from '../modules/ai/reasoning-controls'
import {
  createBookshelfFolder,
  createBookshelfNote,
  createBookshelfNotebook,
  deleteBookshelfNode,
  deleteBookshelfNotebook,
  getBookshelfNoteContent,
  getBookshelfNoteNodeById,
  getBookshelfNotebookById,
  listBookshelfNotebookTree,
  listBookshelfNotebooks,
  moveBookshelfNode,
  renameBookshelfNode,
  renameBookshelfNotebook,
  updateBookshelfNoteContent,
  updateBookshelfNotebookUAgentAccess,
} from '../modules/bookshelf/notebook-repository'
import {
  createBookshelfBook,
  deleteBookshelfBook,
  getBookshelfBookAssetsById,
  getBookshelfBookById,
  listBookshelfBooks,
  renameBookshelfBook,
  updateBookshelfBookReading,
  type BookshelfReadingSlot,
} from '../modules/bookshelf/repository'
import {
  deleteBookshelfReaderAssistantSession,
  getBookshelfReaderAssistantSession,
  saveBookshelfReaderAssistantSession,
} from '../modules/bookshelf/assistant-session-repository'
import {
  normalizeBookshelfFolderCreateInput,
  normalizeBookshelfNodeMoveInput,
  normalizeBookshelfNodeRenameInput,
  normalizeBookshelfNoteContentUpdateInput,
  normalizeBookshelfNoteCreateInput,
  normalizeBookshelfNotebookUAgentAccessInput,
  normalizeBookshelfNotebookCreateInput,
  normalizeBookshelfNotebookRenameInput,
} from '../modules/bookshelf/notebook-validation'
import {
  normalizeBookshelfBookCreateInput,
  normalizeBookshelfBookReadingUpdateInput,
  normalizeBookshelfBookRenameInput,
} from '../modules/bookshelf/validation'
import {
  deleteBookshelfTextAnnotation,
  listBookshelfTextAnnotations,
  upsertBookshelfTextAnnotation,
} from '../modules/bookshelf/text-annotation-repository'
import {
  normalizeBookshelfTextAnnotationId,
  normalizeBookshelfTextAnnotationPages,
  normalizeBookshelfTextAnnotationUpsertInput,
} from '../modules/bookshelf/text-annotation-validation'
import {
  recoverBookshelfMineruJobs,
  refreshBookshelfMineruJob,
  retryBookshelfMineruChunk,
  startOrRetryBookshelfMineruJob,
} from '../modules/bookshelf/mineru-service'
import {
  prepareBookshelfReaderAssistantChat,
  getBookshelfReaderAssistantRuntimeInfo,
} from '../modules/bookshelf/readAgent/runtime'
import type { ReadAgentOutlineNode } from '../modules/bookshelf/readAgent/types'
import {
  buildBookshelfPageRangeMarkdown,
  buildBookshelfPagesMarkdown,
  hasBookshelfPagesMarkdown,
} from '../modules/bookshelf/page-copy'
import { buildUiMessageStreamHeaders } from './math/helpers'

const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

const bookshelfBookSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    fileName: { type: 'string' },
    pageCount: { type: 'number' },
    currentPage: { type: 'number' },
    coverOffset: { type: 'number' },
    answerPage: {
      anyOf: [{ type: 'number' }, { type: 'null' }],
    },
    preferCorrectedPageJump: { type: 'boolean' },
    pdfUrl: { type: 'string' },
    thumbnailUrl: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: [
    'id',
    'name',
    'fileName',
    'pageCount',
    'currentPage',
    'coverOffset',
    'answerPage',
    'preferCorrectedPageJump',
    'pdfUrl',
    'thumbnailUrl',
    'createdAt',
    'updatedAt',
  ],
} as const

const bookshelfTextAnnotationSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    bookId: { type: 'string' },
    pageNumber: { type: 'number' },
    xRatio: { type: 'number' },
    yRatio: { type: 'number' },
    content: { type: 'string' },
    fontSize: { type: 'string', enum: ['small', 'medium', 'large'] },
    color: { type: 'string', enum: ['black', 'red', 'blue'] },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: [
    'id',
    'bookId',
    'pageNumber',
    'xRatio',
    'yRatio',
    'content',
    'fontSize',
    'color',
    'createdAt',
    'updatedAt',
  ],
} as const

const bookshelfNotebookSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    rootPath: { type: 'string' },
    uagentReadable: { type: 'boolean' },
    noteCount: { type: 'number' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'name', 'rootPath', 'uagentReadable', 'noteCount', 'createdAt', 'updatedAt'],
} as const

const bookshelfNoteNodeSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    notebookId: { type: 'string' },
    parentId: {
      anyOf: [{ type: 'string' }, { type: 'null' }],
    },
    type: { type: 'string', enum: ['folder', 'note'] },
    name: { type: 'string' },
    relativePath: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    children: {
      type: 'array',
      items: {},
    },
  },
  required: [
    'id',
    'notebookId',
    'parentId',
    'type',
    'name',
    'relativePath',
    'createdAt',
    'updatedAt',
    'children',
  ],
} as const

const bookshelfNoteContentSchema = {
  type: 'object',
  properties: {
    item: bookshelfNoteNodeSchema,
    content: { type: 'string' },
  },
  required: ['item', 'content'],
} as const

const bookshelfReadingSlotQuerySchema = {
  type: 'object',
  properties: {
    slot: { type: 'string', enum: ['main', 'copy'] },
  },
} as const

const bookshelfMineruChunkSchema = {
  type: 'object',
  properties: {
    chunkIndex: { type: 'number' },
    pageStart: { type: 'number' },
    pageEnd: { type: 'number' },
    state: { type: 'string' },
    errorMessage: { type: 'string' },
    extractedPages: { type: 'number' },
    totalPages: { type: 'number' },
  },
  required: ['chunkIndex', 'pageStart', 'pageEnd', 'state', 'errorMessage', 'extractedPages', 'totalPages'],
} as const

const bookshelfMineruJobSchema = {
  type: 'object',
  properties: {
    bookId: { type: 'string' },
    state: { type: 'string' },
    totalPages: { type: 'number' },
    completedPages: { type: 'number' },
    totalChunks: { type: 'number' },
    completedChunks: { type: 'number' },
    errorMessage: { type: 'string' },
    updatedAt: { type: 'string' },
    finishedAt: { type: 'string' },
    chunks: {
      type: 'array',
      items: bookshelfMineruChunkSchema,
    },
  },
  required: [
    'bookId',
    'state',
    'totalPages',
    'completedPages',
    'totalChunks',
    'completedChunks',
    'errorMessage',
    'updatedAt',
    'finishedAt',
    'chunks',
  ],
} as const

const bookshelfAssistantRuntimeSchema = {
  type: 'object',
  properties: {
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    templateName: { type: 'string' },
    model: { type: 'string' },
    contextWindowTokens: { type: 'integer' },
    providerType: { type: 'string' },
    tools: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          displayName: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['name', 'displayName', 'description'],
      },
    },
    reasoningControl: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['none', 'toggle', 'effort'] },
        defaultEnabled: { type: 'boolean' },
        defaultEffort: { type: 'string', enum: ['minimal', 'low', 'medium', 'high'] },
        efforts: {
          type: 'array',
          items: { type: 'string', enum: ['minimal', 'low', 'medium', 'high'] },
        },
      },
      required: ['mode'],
    },
  },
  required: ['featureKey', 'templateId', 'templateName', 'model', 'contextWindowTokens', 'providerType', 'reasoningControl', 'tools'],
} as const

const bookshelfPageMarkdownAvailabilitySchema = {
  type: 'object',
  properties: {
    available: { type: 'boolean' },
  },
  required: ['available'],
} as const

const bookshelfPageMarkdownSchema = {
  type: 'object',
  properties: {
    markdown: { type: 'string' },
    pages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          page: { type: 'number' },
          current: { type: 'boolean' },
        },
        required: ['page', 'current'],
      },
    },
  },
  required: ['markdown', 'pages'],
} as const

const bookshelfAssistantSessionSchema = {
  type: 'object',
  properties: {
    sessionId: { type: 'string' },
    messages: {
      type: 'array',
      items: { type: 'object', additionalProperties: true },
    },
  },
  required: ['sessionId', 'messages'],
} as const

export const bookshelfRoutes: FastifyPluginAsync<{ runtimeMode?: RuntimeMode }> = async (app, options) => {
  registerStickyNoteRoutes(app)
  const runtimePaths = getRuntimePaths()
  const runtimeMode = options.runtimeMode ?? 'legacy-web'

  recoverBookshelfMineruJobs()

  app.get('/books', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取书架书籍列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: bookshelfBookSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listBookshelfBooks(),
  }))

  app.get('/notebooks', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取笔记本列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: bookshelfNotebookSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listBookshelfNotebooks(),
  }))

  app.post('/notebooks', {
    schema: {
      tags: ['Bookshelf'],
      summary: '创建笔记本',
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: bookshelfNotebookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeBookshelfNotebookCreateInput((request.body as { name?: string }).name)
      const item = createBookshelfNotebook(randomUUID(), input.name, new Date().toISOString())

      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '创建笔记本失败。',
      }
    }
  })

  app.patch('/notebooks/:notebookId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '重命名笔记本',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNotebookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    try {
      const input = normalizeBookshelfNotebookRenameInput(request.body)
      const item = renameBookshelfNotebook(notebookId, input.name, new Date().toISOString())

      if (!item) {
        throw new Error('重命名笔记本失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '重命名笔记本失败。',
      }
    }
  })

  app.get('/notebooks/:notebookId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取单个笔记本',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNotebookSchema,
          },
          required: ['item'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    return { item: notebook }
  })

  app.delete('/notebooks/:notebookId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '删除笔记本',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    deleteBookshelfNotebook(notebookId)
    return { ok: true }
  })

  app.get('/notebooks/:notebookId/tree', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取笔记本目录树',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: bookshelfNoteNodeSchema,
            },
          },
          required: ['items'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    return {
      items: listBookshelfNotebookTree(notebookId),
    }
  })

  app.post('/notebooks/:notebookId/folders', {
    schema: {
      tags: ['Bookshelf'],
      summary: '创建目录',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      body: {
        type: 'object',
        properties: {
          parentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: bookshelfNoteNodeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    try {
      const input = normalizeBookshelfFolderCreateInput(request.body)
      const item = createBookshelfFolder(notebookId, input.parentId, input.name, new Date().toISOString())

      if (!item) {
        throw new Error('创建目录失败。')
      }

      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '创建目录失败。',
      }
    }
  })

  app.post('/notebooks/:notebookId/notes', {
    schema: {
      tags: ['Bookshelf'],
      summary: '创建 Markdown 笔记',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      body: {
        type: 'object',
        properties: {
          parentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: bookshelfNoteNodeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    try {
      const input = normalizeBookshelfNoteCreateInput(request.body)
      const item = createBookshelfNote(notebookId, input.parentId, input.name, new Date().toISOString())

      if (!item) {
        throw new Error('创建笔记失败。')
      }

      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '创建笔记失败。',
      }
    }
  })

  app.patch('/nodes/:nodeId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '重命名目录或笔记',
      params: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
        },
        required: ['nodeId'],
      },
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNoteNodeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const nodeId = String((request.params as { nodeId?: string }).nodeId ?? '')
    const node = nodeId ? getBookshelfNoteNodeById(nodeId) : null

    if (!node) {
      reply.code(404)
      return { message: '节点不存在。' }
    }

    try {
      const input = normalizeBookshelfNodeRenameInput(request.body, node.type)
      const item = renameBookshelfNode(nodeId, input.name, new Date().toISOString())

      if (!item) {
        throw new Error('重命名失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '重命名失败。',
      }
    }
  })

  app.delete('/nodes/:nodeId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '删除目录或笔记',
      params: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
        },
        required: ['nodeId'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const nodeId = String((request.params as { nodeId?: string }).nodeId ?? '')
    const node = nodeId ? getBookshelfNoteNodeById(nodeId) : null

    if (!node) {
      reply.code(404)
      return { message: '节点不存在。' }
    }

    deleteBookshelfNode(nodeId, new Date().toISOString())
    return { ok: true }
  })

  app.patch('/nodes/:nodeId/move', {
    schema: {
      tags: ['Bookshelf'],
      summary: '移动目录或笔记',
      params: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
        },
        required: ['nodeId'],
      },
      body: {
        type: 'object',
        properties: {
          parentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNoteNodeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const nodeId = String((request.params as { nodeId?: string }).nodeId ?? '')
    const node = nodeId ? getBookshelfNoteNodeById(nodeId) : null

    if (!node) {
      reply.code(404)
      return { message: '节点不存在。' }
    }

    try {
      const input = normalizeBookshelfNodeMoveInput(request.body)
      const item = moveBookshelfNode(nodeId, input.parentId, new Date().toISOString())

      if (!item) {
        throw new Error('移动失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '移动失败。',
      }
    }
  })

  app.get('/notes/:nodeId/content', {
    schema: {
      tags: ['Bookshelf'],
      summary: '读取 Markdown 笔记内容',
      params: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
        },
        required: ['nodeId'],
      },
      response: {
        200: bookshelfNoteContentSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const nodeId = String((request.params as { nodeId?: string }).nodeId ?? '')
    const result = nodeId ? getBookshelfNoteContent(nodeId) : null

    if (!result) {
      reply.code(404)
      return { message: '笔记不存在。' }
    }

    return {
      item: result.node,
      content: result.content,
    }
  })

  app.put('/notes/:nodeId/content', {
    schema: {
      tags: ['Bookshelf'],
      summary: '保存 Markdown 笔记内容',
      params: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
        },
        required: ['nodeId'],
      },
      body: {
        type: 'object',
        properties: {
          content: { type: 'string' },
        },
        required: ['content'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNoteNodeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const nodeId = String((request.params as { nodeId?: string }).nodeId ?? '')
    const node = nodeId ? getBookshelfNoteNodeById(nodeId) : null

    if (!node || node.type !== 'note') {
      reply.code(404)
      return { message: '笔记不存在。' }
    }

    try {
      const input = normalizeBookshelfNoteContentUpdateInput(request.body)
      const item = updateBookshelfNoteContent(nodeId, input.content, new Date().toISOString())

      if (!item) {
        throw new Error('保存笔记失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '保存笔记失败。',
      }
    }
  })

  app.patch('/notebooks/:notebookId/uagent-access', {
    schema: {
      tags: ['Bookshelf'],
      summary: '更新笔记本的 UAgent 读取授权',
      params: {
        type: 'object',
        properties: {
          notebookId: { type: 'string' },
        },
        required: ['notebookId'],
      },
      body: {
        type: 'object',
        properties: {
          enabled: { type: 'boolean' },
        },
        required: ['enabled'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfNotebookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const notebookId = String((request.params as { notebookId?: string }).notebookId ?? '')
    const notebook = notebookId ? getBookshelfNotebookById(notebookId) : null

    if (!notebook) {
      reply.code(404)
      return { message: '笔记本不存在。' }
    }

    try {
      const input = normalizeBookshelfNotebookUAgentAccessInput(request.body)
      const item = updateBookshelfNotebookUAgentAccess(notebookId, input.enabled, new Date().toISOString())

      if (!item) {
        throw new Error('更新 UAgent 读取授权失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '更新 UAgent 读取授权失败。',
      }
    }
  })

  app.post('/books', {
    schema: {
      tags: ['Bookshelf'],
      summary: '导入一本 PDF 书籍',
      consumes: ['multipart/form-data'],
      response: {
        201: {
          type: 'object',
          properties: {
            item: bookshelfBookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    let pdfTargetPath = ''
    let thumbnailTargetPath = ''

    try {
      const parts = request.parts()
      let fileName = ''
      let nameValue: unknown = ''
      let pageCountValue: unknown = ''
      let enableMineruValue: unknown = false
      let hasPdfFile = false
      let hasThumbnailFile = false
      const bookId = randomUUID()

      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname === 'file') {
            validatePdfFile(part)
            const pdfExtension = path.extname(part.filename || '').toLowerCase() || '.pdf'
            pdfTargetPath = path.join(runtimePaths.bookshelfFilesDir, `${bookId}${pdfExtension}`)
            fileName = part.filename || ''
            hasPdfFile = true
            await writeMultipartFile(part, pdfTargetPath)
            continue
          }

          if (part.fieldname === 'thumbnail') {
            validateThumbnailFile(part)
            const thumbnailExtension = path.extname(part.filename || '').toLowerCase() || '.png'
            thumbnailTargetPath = path.join(runtimePaths.bookshelfThumbnailsDir, `${bookId}${thumbnailExtension}`)
            hasThumbnailFile = true
            await writeMultipartFile(part, thumbnailTargetPath)
            continue
          }

          part.file.resume()
          continue
        }

        if (part.fieldname === 'name') {
          nameValue = part.value
          continue
        }

        if (part.fieldname === 'pageCount') {
          pageCountValue = part.value
          continue
        }

        if (part.fieldname === 'enableMineru') {
          enableMineruValue = part.value
        }
      }

      if (!hasPdfFile) {
        throw new Error('请选择 PDF 文件。')
      }

      if (!hasThumbnailFile) {
        throw new Error('缺少封面缩略图。')
      }

      const input = normalizeBookshelfBookCreateInput({
        name: nameValue,
        pageCount: pageCountValue,
      })
      const now = new Date().toISOString()

      const item = createBookshelfBook(bookId, {
        ...input,
        fileName: fileName || `${input.name}.pdf`,
        filePath: pdfTargetPath,
        thumbnailPath: thumbnailTargetPath,
      }, now)

      if (!item) {
        throw new Error('导入书籍失败。')
      }

      if (readBooleanFormValue(enableMineruValue)) {
        void startOrRetryBookshelfMineruJob(item.id)
      }

      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      if (pdfTargetPath) {
        safeUnlink(pdfTargetPath)
      }

      if (thumbnailTargetPath) {
        safeUnlink(thumbnailTargetPath)
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '导入 PDF 失败。',
      }
    }
  })

  app.get('/books/:id', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取单本书详情',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: bookshelfReadingSlotQuerySchema,
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfBookSchema,
          },
          required: ['item'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const item = id ? getBookshelfBookById(id, readReadingSlot(request.query)) : null

    if (!item) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    return { item }
  })

  app.get('/books/:id/text-annotations', {
    schema: {
      tags: ['Bookshelf'],
      summary: '读取 PDF 指定页面的文字批注',
      params: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
      querystring: {
        type: 'object',
        properties: { pages: { type: 'string' } },
        required: ['pages'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: bookshelfTextAnnotationSchema },
          },
          required: ['items'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null
    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const pages = normalizeBookshelfTextAnnotationPages(
        (request.query as { pages?: unknown }).pages,
        book.pageCount,
      )
      return { items: listBookshelfTextAnnotations(id, pages) }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '读取文字批注失败。' }
    }
  })

  app.put('/books/:id/text-annotations/:annotationId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '保存 PDF 文字批注',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          annotationId: { type: 'string' },
        },
        required: ['id', 'annotationId'],
      },
      body: {
        type: 'object',
        properties: {
          pageNumber: { type: 'number' },
          xRatio: { type: 'number' },
          yRatio: { type: 'number' },
          content: { type: 'string' },
          fontSize: { type: 'string', enum: ['small', 'medium', 'large'] },
          color: { type: 'string', enum: ['black', 'red', 'blue'] },
        },
        required: ['pageNumber', 'xRatio', 'yRatio', 'content', 'fontSize', 'color'],
      },
      response: {
        200: {
          type: 'object',
          properties: { item: bookshelfTextAnnotationSchema },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const params = request.params as { id?: string; annotationId?: unknown }
    const id = String(params.id ?? '')
    const book = id ? getBookshelfBookById(id) : null
    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const annotationId = normalizeBookshelfTextAnnotationId(params.annotationId)
      const input = normalizeBookshelfTextAnnotationUpsertInput(request.body, book.pageCount)
      const item = upsertBookshelfTextAnnotation(annotationId, id, input, new Date().toISOString())
      if (!item) {
        reply.code(404)
        return { message: '文字批注不存在或不属于这本书。' }
      }
      return { item }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '保存文字批注失败。' }
    }
  })

  app.delete('/books/:id/text-annotations/:annotationId', {
    schema: {
      tags: ['Bookshelf'],
      summary: '删除 PDF 文字批注',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          annotationId: { type: 'string' },
        },
        required: ['id', 'annotationId'],
      },
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const params = request.params as { id?: string; annotationId?: unknown }
    const id = String(params.id ?? '')
    if (!id || !getBookshelfBookById(id)) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const annotationId = normalizeBookshelfTextAnnotationId(params.annotationId)
      if (!deleteBookshelfTextAnnotation(annotationId, id)) {
        reply.code(404)
        return { message: '文字批注不存在。' }
      }
      return { ok: true }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '删除文字批注失败。' }
    }
  })

  app.get('/books/:id/mineru', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取 PDF MinerU 解析状态',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: {
              anyOf: [bookshelfMineruJobSchema, { type: 'null' }],
            },
          },
          required: ['item'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    return {
      item: await refreshBookshelfMineruJob(id),
    }
  })

  app.post('/books/:id/mineru', {
    schema: {
      tags: ['Bookshelf'],
      summary: '开始或重试 PDF MinerU 解析',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: {
              anyOf: [bookshelfMineruJobSchema, { type: 'null' }],
            },
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const id = String((request.params as { id?: string }).id ?? '')
      const item = id ? await startOrRetryBookshelfMineruJob(id) : null

      if (!item) {
        reply.code(404)
        return { message: '书籍不存在。' }
      }

      return { item }
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)
      return {
        message: error instanceof Error ? error.message : '启动 MinerU 解析失败。',
      }
    }
  })

  app.post('/books/:id/mineru/chunks/:chunkIndex/retry', {
    schema: {
      tags: ['Bookshelf'],
      summary: '重试单个 PDF MinerU 分片解析',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          chunkIndex: { type: 'string' },
        },
        required: ['id', 'chunkIndex'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: {
              anyOf: [bookshelfMineruJobSchema, { type: 'null' }],
            },
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const params = request.params as { id?: string; chunkIndex?: number | string }
      const id = String(params.id ?? '')
      const chunkIndex = Number(params.chunkIndex)
      const item = id && Number.isInteger(chunkIndex)
        ? await retryBookshelfMineruChunk(id, chunkIndex)
        : null

      if (!item) {
        reply.code(404)
        return { message: 'MinerU 分片任务不存在。' }
      }

      return { item }
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)
      return {
        message: error instanceof Error ? error.message : '重试 MinerU 分片失败。',
      }
    }
  })

  app.get('/books/:id/pages/markdown/availability', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取 PDF 页面 Markdown 复制可用状态',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: bookshelfPageMarkdownAvailabilitySchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    return {
      available: hasBookshelfPagesMarkdown(id),
    }
  })

  app.get('/books/:id/pages/markdown', {
    schema: {
      tags: ['Bookshelf'],
      summary: '复制 PDF 页面 Markdown 内容',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'number' },
          startPage: { type: 'number' },
          endPage: { type: 'number' },
          includeNearby: { type: 'string' },
          slot: { type: 'string', enum: ['main', 'copy'] },
        },
      },
      response: {
        200: bookshelfPageMarkdownSchema,
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const id = String((request.params as { id?: string }).id ?? '')
      const query = request.query as {
        page?: number | string
        startPage?: number | string
        endPage?: number | string
        includeNearby?: string
      }
      const slot = readReadingSlot(request.query)
      const book = id ? getBookshelfBookById(id, slot) : null

      if (!book) {
        reply.code(404)
        return { message: '书籍不存在。' }
      }

      if (query.startPage != null || query.endPage != null) {
        const startPage = Number(query.startPage)
        const endPage = Number(query.endPage)
        const maxRangePage = book.coverOffset > 0 ? book.pageCount - book.coverOffset : book.pageCount
        if (
          !Number.isInteger(startPage)
          || !Number.isInteger(endPage)
          || startPage < 1
          || endPage < startPage
          || endPage > maxRangePage
        ) {
          reply.code(400)
          return { message: '页码范围无效。' }
        }

        return buildBookshelfPageRangeMarkdown({
          bookId: id,
          startPage,
          endPage,
          coverOffset: book.coverOffset,
        })
      }

      const page = Number(query.page)
      if (!Number.isInteger(page) || page < 1 || page > book.pageCount) {
        reply.code(400)
        return { message: '页码无效。' }
      }

      return buildBookshelfPagesMarkdown({
        bookId: id,
        currentPage: page,
        coverOffset: book.coverOffset,
        includeNearby: query.includeNearby === 'true',
      })
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '复制页面 Markdown 失败。',
      }
    }
  })

  app.get('/books/:id/assistant/session', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取 PDF 阅读助手会话',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: bookshelfReadingSlotQuerySchema,
      response: {
        200: bookshelfAssistantSessionSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const slot = readReadingSlot(request.query)
    const book = id ? getBookshelfBookById(id, slot) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    return getBookshelfReaderAssistantSession(id, slot)
  })

  app.put('/books/:id/assistant/session', {
    schema: {
      tags: ['Bookshelf'],
      summary: '保存 PDF 阅读助手会话',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: bookshelfReadingSlotQuerySchema,
      body: bookshelfAssistantSessionSchema,
      response: {
        200: bookshelfAssistantSessionSchema,
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const slot = readReadingSlot(request.query)
    const book = id ? getBookshelfBookById(id, slot) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const input = normalizeAssistantSessionInput(request.body)

      return saveBookshelfReaderAssistantSession({
        bookId: id,
        slot,
        sessionId: input.sessionId,
        messages: input.messages,
        updatedAt: new Date().toISOString(),
      })
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '保存 PDF 助手会话失败。',
      }
    }
  })

  app.delete('/books/:id/assistant/session', {
    schema: {
      tags: ['Bookshelf'],
      summary: '删除 PDF 阅读助手会话',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: bookshelfReadingSlotQuerySchema,
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const slot = readReadingSlot(request.query)
    const book = id ? getBookshelfBookById(id, slot) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    deleteBookshelfReaderAssistantSession(id, slot)

    return { ok: true }
  })

  app.post('/books/:id/assistant/chat', {
    schema: {
      tags: ['Bookshelf'],
      summary: 'PDF 阅读助手临时对话',
      querystring: bookshelfReadingSlotQuerySchema,
      body: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          currentPage: { type: 'number' },
          contextMode: { type: 'string', enum: ['nearby', 'deep'] },
          reasoning: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              effort: { type: 'string', enum: ['minimal', 'low', 'medium', 'high'] },
            },
          },
          message: { type: 'object' },
          messages: {
            type: 'array',
            items: { type: 'object', additionalProperties: true },
          },
          outlineItems: {
            type: 'array',
            items: { type: 'object', additionalProperties: true },
          },
        },
        required: ['id', 'currentPage'],
      },
      response: {
        200: {
          type: 'null',
          description: '返回 AI SDK UI Message stream。',
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const id = String((request.params as { id?: string }).id ?? '')
      const slot = readReadingSlot(request.query)
      let latestInputTokens: number | null = null
      const input = normalizeAssistantChatInput(id, slot, request.body)
      const prepared = await prepareBookshelfReaderAssistantChat({
        ...input,
        onStepFinish: ({ usage }) => {
          const inputTokens = readUsage(usage).inputTokens

          if (typeof inputTokens === 'number') {
            latestInputTokens = inputTokens
          }
        },
      })

      reply.hijack()
      prepared.result.pipeUIMessageStreamToResponse(reply.raw, {
        headers: buildUiMessageStreamHeaders(
          runtimeMode,
          typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
        ),
        originalMessages: prepared.originalMessages,
        generateMessageId: () => randomUUID(),
        sendReasoning: true,
        messageMetadata: ({ part }) => {
          if (part.type !== 'finish') {
            return undefined
          }

          const finishInputTokens = readUsage(part.totalUsage).inputTokens

          return {
            contextUsage: {
              inputTokens: latestInputTokens ?? finishInputTokens ?? null,
            },
          }
        },
        onError: (error) => {
          request.log.error({
            bookId: input.bookId,
            error,
          }, 'bookshelf reader assistant stream error')
          return error instanceof Error ? error.message : 'PDF 助手响应失败。'
        },
      })
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)
      return {
        message: error instanceof Error ? error.message : 'PDF 助手响应失败。',
      }
    }
  })

  app.get('/books/:id/assistant/runtime', {
    schema: {
      tags: ['Bookshelf'],
      summary: '获取 PDF 阅读助手运行配置',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfAssistantRuntimeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      return {
        item: getBookshelfReaderAssistantRuntimeInfo(),
      }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '读取 PDF 助手配置失败。',
      }
    }
  })

  app.patch('/books/:id', {
    schema: {
      tags: ['Bookshelf'],
      summary: '更新书名',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfBookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const item = renameBookshelfBook(id, normalizeBookshelfBookRenameInput(request.body), new Date().toISOString())

      if (!item) {
        throw new Error('更新书名失败。')
      }

      return {
        item,
      }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '更新书名失败。',
      }
    }
  })

  app.patch('/books/:id/reading', {
    schema: {
      tags: ['Bookshelf'],
      summary: '更新阅读状态和设置',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      querystring: bookshelfReadingSlotQuerySchema,
      body: {
        type: 'object',
        properties: {
          currentPage: { type: 'number' },
          coverOffset: { type: 'number' },
          answerPage: {
            anyOf: [{ type: 'number' }, { type: 'null' }],
          },
          preferCorrectedPageJump: { type: 'boolean' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: bookshelfBookSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const book = id ? getBookshelfBookById(id) : null

    if (!book) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    try {
      const item = updateBookshelfBookReading(
        id,
        normalizeBookshelfBookReadingUpdateInput(request.body),
        new Date().toISOString(),
        readReadingSlot(request.query),
      )

      if (!item) {
        throw new Error('保存阅读状态失败。')
      }

      return { item }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '保存阅读状态失败。',
      }
    }
  })

  app.delete('/books/:id', {
    schema: {
      tags: ['Bookshelf'],
      summary: '删除书籍',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
          },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const assets = id ? getBookshelfBookAssetsById(id) : null

    if (!assets) {
      reply.code(404)
      return { message: '书籍不存在。' }
    }

    deleteBookshelfBook(id)
    safeUnlink(assets.filePath)
    safeUnlink(assets.thumbnailPath)
    safeRm(path.join(runtimePaths.bookshelfMineruDir, id))

    return { ok: true }
  })
}

function validatePdfFile(file: MultipartFile) {
  const fileName = file.filename?.toLowerCase() ?? ''
  const mimeType = file.mimetype.toLowerCase()

  if (!fileName.endsWith('.pdf') && mimeType !== 'application/pdf') {
    throw new Error('只支持导入 PDF 文件。')
  }
}

function readReadingSlot(query: unknown): BookshelfReadingSlot {
  if (typeof query !== 'object' || query === null) {
    return 'main'
  }

  return (query as { slot?: unknown }).slot === 'copy' ? 'copy' : 'main'
}

function validateThumbnailFile(file: MultipartFile) {
  const mimeType = file.mimetype.toLowerCase()

  if (!mimeType.startsWith('image/')) {
    throw new Error('封面缩略图无效。')
  }
}

async function writeMultipartFile(file: MultipartFile, targetPath: string) {
  await pipeline(file.file, fs.createWriteStream(targetPath))
}

function safeUnlink(targetPath: string) {
  try {
    fs.unlinkSync(targetPath)
  } catch {
    // 忽略文件已经不存在的情况。
  }
}

function safeRm(targetPath: string) {
  try {
    fs.rmSync(targetPath, { recursive: true, force: true })
  } catch {
    // 忽略清理失败，避免影响书籍删除主流程。
  }
}

function readBooleanFormValue(value: unknown) {
  return value === true || value === 'true' || value === '1'
}

function normalizeAssistantSessionInput(body: unknown) {
  if (typeof body !== 'object' || body === null) {
    throw new Error('会话数据无效。')
  }

  const record = body as {
    sessionId?: unknown
    messages?: unknown
  }

  if (typeof record.sessionId !== 'string') {
    throw new Error('会话 ID 无效。')
  }

  if (!Array.isArray(record.messages)) {
    throw new Error('会话消息无效。')
  }

  return {
    sessionId: record.sessionId,
    messages: record.messages as UIMessage[],
  }
}

function normalizeAssistantChatInput(bookId: string, slot: BookshelfReadingSlot, body: unknown) {
  if (typeof body !== 'object' || body === null) {
    throw new Error('请求体无效。')
  }

  const record = body as {
    currentPage?: unknown
    contextMode?: unknown
    reasoning?: unknown
    message?: unknown
    messages?: unknown
  }
  const currentPage = Number(record.currentPage)

  if (!bookId) {
    throw new Error('书籍不存在。')
  }

  if (!Number.isFinite(currentPage) || currentPage < 1) {
    throw new Error('当前页码无效。')
  }

  const messages = Array.isArray(record.messages)
    ? record.messages
    : record.message
      ? [record.message]
      : []

  if (messages.length === 0) {
    throw new Error('请输入问题。')
  }

  return {
    bookId,
    slot,
    currentPage: Math.floor(currentPage),
    contextMode: (record.contextMode === 'deep' ? 'deep' : 'nearby') as 'nearby' | 'deep',
    reasoning: normalizeAssistantReasoning(record.reasoning),
    messages: messages as UIMessage[],
    outlineItems: normalizeAssistantOutlineItems((record as { outlineItems?: unknown }).outlineItems),
  }
}

function normalizeAssistantOutlineItems(input: unknown): ReadAgentOutlineNode[] {
  if (!Array.isArray(input)) {
    return []
  }

  return input
    .map((item) => normalizeAssistantOutlineNode(item))
    .filter((item): item is ReadAgentOutlineNode => Boolean(item))
}

function normalizeAssistantOutlineNode(input: unknown): ReadAgentOutlineNode | null {
  if (typeof input !== 'object' || input === null) {
    return null
  }

  const record = input as {
    label?: unknown
    pageNumber?: unknown
    children?: unknown
  }
  const label = typeof record.label === 'string' ? record.label.trim() : ''

  if (!label) {
    return null
  }

  return {
    label,
    pageNumber: typeof record.pageNumber === 'number' && Number.isFinite(record.pageNumber)
      ? Math.floor(record.pageNumber)
      : null,
    children: normalizeAssistantOutlineItems(record.children),
  }
}

function normalizeAssistantReasoning(input: unknown) {
  if (typeof input !== 'object' || input === null) {
    return {
      enabled: null,
      effort: null,
    }
  }

  const record = input as Record<string, unknown>
  const effort: AiReasoningEffort | null = record.effort === 'minimal' || record.effort === 'low' || record.effort === 'medium' || record.effort === 'high'
    ? record.effort as AiReasoningEffort
    : null

  return {
    enabled: typeof record.enabled === 'boolean' ? record.enabled : null,
    effort,
  }
}

function readUsage(value: unknown) {
  if (!value || typeof value !== 'object') {
    return {}
  }

  const usage = value as {
    inputTokens?: unknown
    outputTokens?: unknown
    totalTokens?: unknown
  }

  return {
    inputTokens: typeof usage.inputTokens === 'number' && usage.inputTokens > 0 ? usage.inputTokens : undefined,
    outputTokens: typeof usage.outputTokens === 'number' ? usage.outputTokens : undefined,
    totalTokens: typeof usage.totalTokens === 'number' ? usage.totalTokens : undefined,
  }
}
