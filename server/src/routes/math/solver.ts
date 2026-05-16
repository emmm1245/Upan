// 这个文件用于注册数学解题助手相关路由。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { MultipartFile } from '@fastify/multipart'
import type { FastifyPluginAsync } from 'fastify'

import { getRuntimePaths } from '../../config/paths'
import type { RuntimeMode } from '../../config/runtime-mode'
import {
  createMathSolverSessionRecord,
  deleteMathSolverSessionWithFiles,
  getMathSolverRuntimeInfo,
  getMathSolverSessionDetail,
  listMathSolverSessionSummaries,
  prepareMathSolverChat,
} from '../../modules/math/mathAgent/runtime'
import { normalizeMathSolverChatInput, normalizeMathSolverSessionCreateInput } from '../../modules/math/solver-validation'
import { buildUiMessageStreamHeaders, resolveImageExtensionByMimeType, validateMathSolverImage } from './helpers'
import {
  errorSchema,
  mathSolverMessagePartSchema,
  mathSolverMessageSchema,
  mathSolverRuntimeSchema,
  mathSolverSessionSchema,
  mathSolverUploadSchema,
} from './schemas'

export const mathSolverRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const runtimeMode = options.runtimeMode ?? 'legacy-web'
  const runtimePaths = getRuntimePaths()

  app.post('/solver/uploads', {
    schema: {
      tags: ['Math'],
      summary: '上传数学解题助手的图片附件',
      consumes: ['multipart/form-data'],
      response: {
        201: {
          type: 'object',
          properties: {
            item: mathSolverUploadSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    let targetPath = ''

    try {
      const parts = request.parts()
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
        throw new Error('请选择图片文件。')
      }

      validateMathSolverImage(uploadedFile)
      const extension = path.extname(uploadedFile.filename || '').toLowerCase() || resolveImageExtensionByMimeType(uploadedFile.mimetype)
      const storedName = `${randomUUID()}${extension}`
      targetPath = path.join(runtimePaths.mathSolverUploadsDir, storedName)
      await pipeline(uploadedFile.file, fs.createWriteStream(targetPath))

      reply.code(201)

      return {
        item: {
          fileName: uploadedFile.filename || storedName,
          mediaType: uploadedFile.mimetype,
          url: `/assets/math-solver/uploads/${storedName}`,
        },
      }
    } catch (error) {
      if (targetPath && fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true })
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '上传图片失败。',
      }
    }
  })

  app.get('/solver/runtime', {
    schema: {
      tags: ['Math'],
      summary: '获取数学解题助手当前绑定模型与图片能力',
      response: {
        200: {
          type: 'object',
          properties: {
            item: mathSolverRuntimeSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      return {
        item: getMathSolverRuntimeInfo(),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取解题助手配置失败。',
      }
    }
  })

  app.get('/solver/sessions', {
    schema: {
      tags: ['Math'],
      summary: '获取数学解题助手会话列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: mathSolverSessionSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listMathSolverSessionSummaries(),
  }))

  app.post('/solver/sessions', {
    schema: {
      tags: ['Math'],
      summary: '创建一个新的数学解题助手会话',
      body: {
        type: 'object',
        properties: {
          title: { type: 'string' },
        },
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: mathSolverSessionSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const item = createMathSolverSessionRecord(normalizeMathSolverSessionCreateInput(request.body))
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建解题会话失败。',
      }
    }
  })

  app.get('/solver/sessions/:id', {
    schema: {
      tags: ['Math'],
      summary: '获取数学解题助手单个会话详情',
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
            session: mathSolverSessionSchema,
            messages: {
              type: 'array',
              items: mathSolverMessageSchema,
            },
          },
          required: ['session', 'messages'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const detail = id ? getMathSolverSessionDetail(id) : null

    if (!detail) {
      reply.code(404)

      return {
        message: '解题会话不存在。',
      }
    }

    return detail
  })

  app.delete('/solver/sessions/:id', {
    schema: {
      tags: ['Math'],
      summary: '删除一个数学解题助手会话',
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

    if (!id || !deleteMathSolverSessionWithFiles(id)) {
      reply.code(404)

      return {
        message: '解题会话不存在。',
      }
    }

    return {
      ok: true,
    }
  })

  app.post('/solver/chat', {
    schema: {
      tags: ['Math'],
      summary: '向数学解题助手发送一条消息并获取流式回复',
      body: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          reasoning: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              effort: { type: 'string' },
            },
          },
          message: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              role: { type: 'string' },
              parts: {
                type: 'array',
                items: mathSolverMessagePartSchema,
              },
            },
            required: ['id', 'role', 'parts'],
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
      const input = await normalizeMathSolverChatInput(request.body)
      request.log.info({
        sessionId: input.id,
        messageId: input.message.id,
        role: input.message.role,
        partTypes: input.message.parts.map((part) => part.type),
      }, 'math solver chat input')
      const prepared = await prepareMathSolverChat(input)

      reply.hijack()
      prepared.result.pipeUIMessageStreamToResponse(reply.raw, {
        headers: buildUiMessageStreamHeaders(
          runtimeMode,
          typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
        ),
        originalMessages: prepared.originalMessages,
        generateMessageId: () => randomUUID(),
        sendReasoning: true,
        onFinish: prepared.onFinish,
        onError: (error) => {
          request.log.error({
            sessionId: input.id,
            error,
          }, 'math solver stream error')
          return error instanceof Error ? error.message : '解题助手响应失败。'
        },
      })
    } catch (error) {
      reply.code(error instanceof Error && error.message.includes('不存在') ? 404 : 400)

      return {
        message: error instanceof Error ? error.message : '解题助手响应失败。',
      }
    }
  })
}
