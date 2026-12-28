// 这个文件用于注册 UAgent 会话、运行与流式对话骨架路由。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { MultipartFile } from '@fastify/multipart'
import type { FastifyPluginAsync } from 'fastify'
import { getToolName, isToolUIPart, pipeUIMessageStreamToResponse, type UIMessageChunk } from 'ai'

import { getRuntimePaths } from '../config/paths'
import { buildStreamResponseHeaders, type RuntimeMode } from '../config/runtime-mode'
import {
  cancelActiveUAgentRun,
  createUAgentSessionRecord,
  deleteUAgentSessionRecord,
  getUAgentRuntimeInfo,
  getUAgentSessionDetail,
  listUAgentSessionSummaries,
  prepareUAgentChat,
  renameUAgentSessionRecord,
} from '../modules/uagent/runtime'
import { UAGENT_MAX_ATTACHMENT_FILE_BYTES } from '../modules/uagent/constants'
import { uiSchemas } from '../modules/uagent/tools/ui-schemas'
import {
  normalizeUAgentChatInput,
  normalizeUAgentScheduleTaskInput,
  normalizeUAgentSessionCreateInput,
  normalizeUAgentSessionRenameInput,
} from '../modules/uagent/validation'
import {
  createUAgentScheduleTask,
  deleteUAgentScheduleTask,
  getUAgentScheduleTaskById,
  listUAgentScheduleTasks,
  updateUAgentScheduleTask,
} from '../modules/uagent/task-repository'
import { getUAgentRunById } from '../modules/uagent/repository'
import { runUAgentScheduleTaskNow } from '../modules/uagent/scheduler'
import { readUAgentMemory, resetUAgentMemory, UAGENT_MEMORY_MAX_CHARS, writeUAgentMemory } from '../modules/uagent/memory'
import { readUAgentSettings, writeUAgentSettings } from '../modules/uagent/settings'
import {
  appendUAgentRunStreamChunk,
  beginUAgentRunStream,
  closeUAgentRunStream,
  emitUAgentRunEvent,
  openUAgentRunStream,
  subscribeUAgentTaskEvents,
} from '../modules/uagent/task-events'
import { buildUiMessageStreamHeaders } from './math/helpers'
import { writeSseEvent } from './shared/sse'
import { registerWorkspaceRoutes } from './uagent-workspace'

const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

const uagentSessionSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'string' },
    projectId: { type: 'string' },
    approvalMode: { type: 'string' },
    featureKey: { type: 'string' },
    todos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          activeForm: { type: 'string' },
          status: { type: 'string' },
        },
        required: ['content', 'activeForm', 'status'],
      },
    },
    templateId: { type: 'string' },
    model: { type: 'string' },
    lastRunId: { type: 'string' },
    lastRunStatus: { type: 'string' },
    lastMessageAt: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    runCount: { type: 'number' },
  },
  required: ['id', 'title', 'status', 'featureKey', 'todos', 'templateId', 'model', 'lastRunId', 'lastRunStatus', 'lastMessageAt', 'createdAt', 'updatedAt', 'runCount'],
} as const

const uagentRunSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    sessionId: { type: 'string' },
    status: { type: 'string' },
    userPrompt: { type: 'string' },
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    model: { type: 'string' },
    outputFile: { type: 'string' },
    outputOffset: { type: 'number' },
    stepCount: { type: 'number' },
    errorMessage: { type: 'string' },
    startedAt: { type: 'string' },
    finishedAt: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'sessionId', 'status', 'userPrompt', 'featureKey', 'templateId', 'model', 'outputFile', 'outputOffset', 'stepCount', 'errorMessage', 'startedAt', 'finishedAt', 'createdAt', 'updatedAt'],
} as const

const uagentMessagePartSchema = {
  type: 'object',
  properties: {
    type: { type: 'string' },
    text: { type: 'string' },
    state: { type: 'string' },
    toolName: { type: 'string' },
    mediaType: { type: 'string' },
    filename: { type: 'string' },
    url: { type: 'string' },
  },
  required: ['type'],
} as const

const uagentMessageSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    role: { type: 'string' },
    parts: {
      type: 'array',
      items: {
        ...uagentMessagePartSchema,
        properties: {
          ...uagentMessagePartSchema.properties,
          toolCallId: { type: 'string' },
          input: { type: 'object', additionalProperties: true },
          output: { type: 'object', additionalProperties: true },
        },
      },
    },
  },
  required: ['id', 'role', 'parts'],
} as const

const uagentUploadSchema = {
  type: 'object',
  properties: {
    fileName: { type: 'string' },
    mediaType: { type: 'string' },
    url: { type: 'string' },
  },
  required: ['fileName', 'mediaType', 'url'],
} as const

const uagentRuntimeSchema = {
  type: 'object',
  properties: {
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    templateName: { type: 'string' },
    model: { type: 'string' },
    contextWindowTokens: { type: 'integer' },
    providerType: { type: 'string' },
    reasoningControl: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['none', 'toggle', 'effort'] },
        defaultEnabled: { type: 'boolean' },
        defaultEffort: { type: 'string', enum: ['minimal', 'low', 'medium', 'high', 'max'] },
        efforts: {
          type: 'array',
          items: { type: 'string', enum: ['minimal', 'low', 'medium', 'high', 'max'] },
        },
      },
      required: ['mode'],
    },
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
  },
  required: ['featureKey', 'templateId', 'templateName', 'model', 'contextWindowTokens', 'providerType', 'reasoningControl', 'tools'],
} as const

const uagentContextUsageSchema = {
  type: 'object',
  properties: {
    inputTokens: { type: ['number', 'null'] },
  },
  required: ['inputTokens'],
} as const

const uagentScheduleTaskSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    scheduleType: { type: 'string', enum: ['daily', 'weekly'] },
    timeHm: { type: 'string' },
    weekday: { type: ['integer', 'null'] },
    prompt: { type: 'string' },
    enabled: { type: 'boolean' },
    lastRunDay: { type: 'string' },
    lastSessionId: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'name', 'scheduleType', 'timeHm', 'weekday', 'prompt', 'enabled', 'lastRunDay', 'lastSessionId', 'createdAt', 'updatedAt'],
} as const

const uagentTaskRunResultSchema = {
  type: 'object',
  properties: {
    taskId: { type: 'string' },
    sessionId: { type: 'string' },
    runId: { type: 'string' },
  },
  required: ['taskId', 'sessionId', 'runId'],
} as const

const uagentSettingsSchema = {
  type: 'object',
  properties: {
    memoryEnabled: { type: 'boolean' },
    visualRepliesEnabled: { type: 'boolean' },
    memoryText: { type: 'string' },
    memoryMaxChars: { type: 'integer' },
  },
  required: ['memoryEnabled', 'visualRepliesEnabled', 'memoryText', 'memoryMaxChars'],
} as const

export const uagentRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const runtimeMode = options.runtimeMode ?? 'legacy-web'
  const runtimePaths = getRuntimePaths()

  registerWorkspaceRoutes(app)

  app.post('/uploads', {
    schema: {
      tags: ['UAgent'],
      summary: '上传 UAgent 会话附件',
      consumes: ['multipart/form-data'],
      response: {
        201: {
          type: 'object',
          properties: {
            item: uagentUploadSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    let targetPath = ''

    try {
      const parts = request.parts({
        limits: {
          files: 1,
          fileSize: UAGENT_MAX_ATTACHMENT_FILE_BYTES,
          parts: 2,
        },
      })
      let uploadedFile: MultipartFile | null = null

      for await (const part of parts) {
        if (part.type === 'file' && part.fieldname === 'file') {
          uploadedFile = part
          break
        }

        if (part.type === 'file') {
          part.file.resume()
        }
      }

      if (!uploadedFile) {
        throw new Error('请选择附件文件。')
      }

      validateUAgentUploadFile(uploadedFile)
      const extension = path.extname(uploadedFile.filename || '').toLowerCase() || resolveUAgentUploadExtension(uploadedFile.mimetype)
      const storedName = `${randomUUID()}${extension}`
      targetPath = path.join(runtimePaths.uagentUploadsDir, storedName)
      await pipeline(uploadedFile.file, fs.createWriteStream(targetPath))

      reply.code(201)

      return {
        item: {
          fileName: uploadedFile.filename || storedName,
          mediaType: uploadedFile.mimetype,
          url: `/assets/uagent/uploads/${storedName}`,
        },
      }
    } catch (error) {
      if (targetPath && fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true })
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '上传附件失败。',
      }
    }
  })

  app.get('/runtime', {
    schema: {
      tags: ['UAgent'],
      summary: '获取 UAgent 当前绑定模型信息',
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentRuntimeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      return {
        item: getUAgentRuntimeInfo(),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取 UAgent 配置失败。',
      }
    }
  })

  app.get('/settings', {
    schema: {
      tags: ['UAgent'],
      summary: '获取 UAgent 设置与长期记忆原文',
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentSettingsSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      const settings = readUAgentSettings()

      return {
        item: {
          ...settings,
          memoryText: readUAgentMemory(),
          memoryMaxChars: UAGENT_MEMORY_MAX_CHARS,
        },
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取 UAgent 设置失败。',
      }
    }
  })

  app.patch('/settings', {
    schema: {
      tags: ['UAgent'],
      summary: '更新 UAgent 设置',
      body: {
        type: 'object',
        properties: {
          memoryEnabled: { type: 'boolean' },
          visualRepliesEnabled: { type: 'boolean' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentSettingsSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const body = request.body as { memoryEnabled?: unknown; visualRepliesEnabled?: unknown } | null
      const settings = writeUAgentSettings({
        ...(typeof body?.visualRepliesEnabled === 'boolean' ? { visualRepliesEnabled: body.visualRepliesEnabled } : {}),
        ...(typeof body?.memoryEnabled === 'boolean' ? { memoryEnabled: body.memoryEnabled } : {}),
      })

      return {
        item: {
          ...settings,
          memoryText: readUAgentMemory(),
          memoryMaxChars: UAGENT_MEMORY_MAX_CHARS,
        },
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新 UAgent 设置失败。',
      }
    }
  })

  app.put('/memory', {
    schema: {
      tags: ['UAgent'],
      summary: '保存 UAgent 长期记忆 Markdown 原文',
      body: {
        type: 'object',
        properties: {
          memoryText: { type: 'string' },
        },
        required: ['memoryText'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentSettingsSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const body = request.body as { memoryText?: unknown } | null

      if (typeof body?.memoryText !== 'string') {
        throw new Error('长期记忆内容无效。')
      }

      writeUAgentMemory(body.memoryText)
      const settings = readUAgentSettings()

      return {
        item: {
          ...settings,
          memoryText: readUAgentMemory(),
          memoryMaxChars: UAGENT_MEMORY_MAX_CHARS,
        },
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '保存 UAgent 长期记忆失败。',
      }
    }
  })

  app.post('/memory/reset', {
    schema: {
      tags: ['UAgent'],
      summary: '重置 UAgent 长期记忆 Markdown 模板',
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentSettingsSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      resetUAgentMemory()
      const settings = readUAgentSettings()

      return {
        item: {
          ...settings,
          memoryText: readUAgentMemory(),
          memoryMaxChars: UAGENT_MEMORY_MAX_CHARS,
        },
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '重置 UAgent 长期记忆失败。',
      }
    }
  })

  app.get('/sessions', {
    schema: {
      tags: ['UAgent'],
      summary: '获取 UAgent 会话列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: uagentSessionSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listUAgentSessionSummaries(),
  }))

  app.post('/sessions', {
    schema: {
      tags: ['UAgent'],
      summary: '创建一个新的 UAgent 会话',
      body: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          title: { type: 'string' },
        },
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: uagentSessionSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const item = createUAgentSessionRecord(normalizeUAgentSessionCreateInput(request.body))
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建 UAgent 会话失败。',
      }
    }
  })

  app.get('/schedule-tasks', {
    schema: {
      tags: ['UAgent'],
      summary: '获取 UAgent 定时任务列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: uagentScheduleTaskSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listUAgentScheduleTasks(),
  }))

  app.post('/schedule-tasks', {
    schema: {
      tags: ['UAgent'],
      summary: '创建一个 UAgent 定时任务',
      body: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          scheduleType: { type: 'string', enum: ['daily', 'weekly'] },
          timeHm: { type: 'string' },
          weekday: { type: ['integer', 'null'] },
          prompt: { type: 'string' },
          enabled: { type: 'boolean' },
        },
        required: ['name', 'scheduleType', 'prompt'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: uagentScheduleTaskSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeUAgentScheduleTaskInput(request.body)
      const item = createUAgentScheduleTask({
        id: randomUUID(),
        ...input,
        createdAt: new Date().toISOString(),
      })

      reply.code(201)
      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建定时任务失败。',
      }
    }
  })

  app.patch('/schedule-tasks/:id', {
    schema: {
      tags: ['UAgent'],
      summary: '更新一个 UAgent 定时任务',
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
          scheduleType: { type: 'string', enum: ['daily', 'weekly'] },
          timeHm: { type: 'string' },
          weekday: { type: ['integer', 'null'] },
          prompt: { type: 'string' },
          enabled: { type: 'boolean' },
        },
        required: ['name', 'scheduleType', 'prompt'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentScheduleTaskSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    if (!id || !getUAgentScheduleTaskById(id)) {
      reply.code(404)

      return {
        message: '定时任务不存在。',
      }
    }

    try {
      const input = normalizeUAgentScheduleTaskInput(request.body)
      const item = updateUAgentScheduleTask(id, {
        ...input,
        updatedAt: new Date().toISOString(),
      })

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新定时任务失败。',
      }
    }
  })

  app.delete('/schedule-tasks/:id', {
    schema: {
      tags: ['UAgent'],
      summary: '删除一个 UAgent 定时任务',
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

    if (!id || !deleteUAgentScheduleTask(id)) {
      reply.code(404)

      return {
        message: '定时任务不存在。',
      }
    }

    return {
      ok: true,
    }
  })

  app.post('/schedule-tasks/:id/run', {
    schema: {
      tags: ['UAgent'],
      summary: '立即执行一个 UAgent 定时任务',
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
            item: uagentTaskRunResultSchema,
          },
          required: ['item'],
        },
        404: errorSchema,
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    try {
      const item = await runUAgentScheduleTaskNow(id)

      return {
        item,
      }
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)

      return {
        message: error instanceof Error ? error.message : '立即执行定时任务失败。',
      }
    }
  })

  app.get('/task-events', {
    schema: {
      tags: ['UAgent'],
      summary: '监听 UAgent 定时任务事件',
      response: {
        200: {
          type: 'null',
          description: '返回 text/event-stream 事件流。',
        },
      },
    },
  }, async (request, reply) => {
    reply.hijack()
    const headers = buildStreamResponseHeaders(
      runtimeMode,
      typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
    )

    for (const [key, value] of Object.entries(headers)) {
      reply.raw.setHeader(key, value)
    }

    reply.raw.flushHeaders?.()
    writeSseEvent(reply.raw, 'ready', { ok: true })

    const unsubscribe = subscribeUAgentTaskEvents((payload) => {
      writeSseEvent(reply.raw, payload.type, payload)
    })

    request.raw.on('close', () => {
      unsubscribe()
      reply.raw.end()
    })
  })

  app.get('/chat/:id/stream', {
    schema: {
      tags: ['UAgent'],
      summary: '恢复 UAgent 定时任务的 UI Message stream',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      response: {
        200: {
          type: 'null',
          description: '返回 AI SDK UI Message stream。',
        },
        204: {
          type: 'null',
          description: '当前没有可恢复的定时任务流。',
        },
      },
    },
  }, async (request, reply) => {
    const sessionId = String((request.params as { id?: string }).id ?? '')
    const stream = sessionId ? openUAgentRunStream(sessionId) : null

    if (!stream) {
      reply.code(204)
      return null
    }

    reply.hijack()
    pipeUIMessageStreamToResponse({
      response: reply.raw,
      stream,
      headers: buildUiMessageStreamHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ),
    })
  })

  app.get('/sessions/:id', {
    schema: {
      tags: ['UAgent'],
      summary: '获取 UAgent 单个会话详情',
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
            session: uagentSessionSchema,
            runs: {
              type: 'array',
              items: uagentRunSchema,
            },
            messages: {
              type: 'array',
              items: uagentMessageSchema,
            },
            contextUsage: uagentContextUsageSchema,
          },
          required: ['session', 'runs', 'messages', 'contextUsage'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const detail = id ? getUAgentSessionDetail(id) : null

    if (!detail) {
      reply.code(404)

      return {
        message: 'UAgent 会话不存在。',
      }
    }

    // 历史回放只携带明确展示的卡片数据，不附带其他工具的原始输入输出。
    return {
      ...detail,
      messages: detail.messages.map((message) => ({
        ...message,
        parts: message.parts.map((part) => {
          if (!isToolUIPart(part)) return part
          const toolName = getToolName(part)
          const summary = { type: part.type, toolName, toolCallId: part.toolCallId, state: part.state }
          if (part.state !== 'output-available' || part.preliminary) return summary
          const output = part.output
          if ((toolName === 'write_file' || toolName === 'edit_file') && output && typeof output === 'object') {
            const { scope, path, size } = output as { scope?: string; path?: string; size?: number }
            if (scope && path) return { ...summary, output: { scope, path, size } }
          }
          if (!output || typeof output !== 'object' || !('display' in output) || output.display !== true) return summary
          if (Object.hasOwn(uiSchemas, toolName)) return { ...summary, input: part.input, output }
          if (['get_english_words', 'search_calendar_events', 'read_bookshelf_note_lines'].includes(toolName)) {
            return { ...summary, output }
          }
          return summary
        }),
      })),
    }
  })

  app.patch('/sessions/:id', {
    schema: {
      tags: ['UAgent'],
      summary: '重命名一个 UAgent 会话',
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
          title: { type: 'string' },
        },
        required: ['title'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: uagentSessionSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const detail = id ? getUAgentSessionDetail(id) : null

    if (!detail) {
      reply.code(404)

      return {
        message: 'UAgent 会话不存在。',
      }
    }

    try {
      const item = renameUAgentSessionRecord(id, normalizeUAgentSessionRenameInput(request.body))

      if (!item) {
        throw new Error('重命名 UAgent 会话失败。')
      }

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '重命名 UAgent 会话失败。',
      }
    }
  })

  app.delete('/sessions/:id', {
    schema: {
      tags: ['UAgent'],
      summary: '删除一个 UAgent 会话',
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

    if (!id || !deleteUAgentSessionRecord(id)) {
      reply.code(404)

      return {
        message: 'UAgent 会话不存在。',
      }
    }

    return {
      ok: true,
    }
  })

  app.post('/sessions/:id/stop', {
    schema: {
      tags: ['UAgent'],
      summary: '停止当前 UAgent 运行',
      params: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
      },
    },
  }, async (request) => {
    const sessionId = String((request.params as { id?: string }).id ?? '')
    cancelActiveUAgentRun(sessionId)
    return { ok: true }
  })

  app.post('/chat', {
    schema: {
      tags: ['UAgent'],
      summary: '向 UAgent 发送一条消息并获取流式回复',
      body: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          message: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              role: { type: 'string' },
              parts: {
                type: 'array',
                items: uagentMessagePartSchema,
              },
            },
            required: ['id', 'role', 'parts'],
          },
          reasoning: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              effort: { type: 'string', enum: ['minimal', 'low', 'medium', 'high', 'max'] },
            },
          },
        },
        required: ['id', 'message'],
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
      const input = await normalizeUAgentChatInput(request.body)
      const prepared = await prepareUAgentChat(input)

      request.log.info({
        sessionId: input.id,
        runId: prepared.runId,
        messageId: input.message.id,
        partTypes: input.message.parts.map((part) => part.type),
      }, 'uagent chat input')

      reply.hijack()
      const stream = prepared.result.toUIMessageStream({
        originalMessages: prepared.originalMessages,
        generateMessageId: () => randomUUID(),
        sendReasoning: true,
        // 工具报错留给模型继续处理，只有流错误才能终止整轮。
        redactToolErrors: false,
        onFinish: prepared.onFinish,
        onError: prepared.onError,
      })
      const [responseStream, replayStream] = stream.tee()

      beginUAgentRunStream(input.id, prepared.runId)
      emitUAgentRunEvent({
        type: 'uagent-run-started',
        source: 'chat',
        sessionId: input.id,
        runId: prepared.runId,
        runStatus: 'running',
      })
      void cacheUAgentChatRunStream(input.id, prepared.runId, replayStream)

      pipeUIMessageStreamToResponse({
        response: reply.raw,
        stream: responseStream,
        headers: buildUiMessageStreamHeaders(
          runtimeMode,
          typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
        ),
      })
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)

      return {
        message: error instanceof Error ? error.message : 'UAgent 响应失败。',
      }
    }
  })
}

async function cacheUAgentChatRunStream(
  sessionId: string,
  runId: string,
  stream: ReadableStream<UIMessageChunk>,
) {
  const reader = stream.getReader()

  try {
    while (true) {
      const result = await reader.read()

      if (result.done) {
        break
      }

      appendUAgentRunStreamChunk(runId, result.value)
    }

    const run = getUAgentRunById(runId)
    const runStatus = run?.status === 'failed'
      ? 'failed'
      : run?.status === 'cancelled'
        ? 'cancelled'
        : 'completed'

    closeUAgentRunStream(runId)
    emitUAgentRunEvent({
      type: 'uagent-run-finished',
      source: 'chat',
      sessionId,
      runId,
      runStatus,
    })
  } catch {
    closeUAgentRunStream(runId)
    emitUAgentRunEvent({
      type: 'uagent-run-finished',
      source: 'chat',
      sessionId,
      runId,
      runStatus: 'failed',
    })
  } finally {
    reader.releaseLock()
  }
}

const ALLOWED_UAGENT_UPLOAD_MIME_TYPES = new Set([
  'application/json',
  'application/pdf',
  'text/csv',
  'text/markdown',
  'text/plain',
])

function validateUAgentUploadFile(file: MultipartFile) {
  const mimeType = file.mimetype.toLowerCase()

  if (mimeType.startsWith('image/')) {
    return
  }

  if (ALLOWED_UAGENT_UPLOAD_MIME_TYPES.has(mimeType)) {
    return
  }

  throw new Error('当前支持图片、PDF、txt、md、csv、json 附件。')
}

function resolveUAgentUploadExtension(mimeType: string) {
  switch (mimeType.toLowerCase()) {
    case 'application/json':
      return '.json'
    case 'application/pdf':
      return '.pdf'
    case 'image/gif':
      return '.gif'
    case 'image/jpeg':
      return '.jpg'
    case 'image/png':
      return '.png'
    case 'image/webp':
      return '.webp'
    case 'text/csv':
      return '.csv'
    case 'text/markdown':
      return '.md'
    case 'text/plain':
      return '.txt'
    default:
      return '.bin'
  }
}
