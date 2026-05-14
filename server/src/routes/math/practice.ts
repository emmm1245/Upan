// 这个文件用于注册数学练习、AI 出题和收藏相关路由。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import { buildStreamResponseHeaders, type RuntimeMode } from '../../config/runtime-mode'
import {
  normalizeMathPointSensitivityExplainChatInput,
  prepareMathPointSensitivityExplainChat,
} from '../../modules/math/ai-point-sensitivity-explain'
import { streamMathPointSensitivityCards } from '../../modules/math/ai-point-sensitivity'
import { streamMathProblemByAi } from '../../modules/math/ai-problem-generate'
import { resolveMathTagSuggestionByAi } from '../../modules/math/ai-tag-suggest'
import {
  createMathAiFavorite,
  deleteMathItem,
  findMathItemByContent,
  getMathItemById,
  hasAllMathTags,
  pickMathPracticeMistake,
  reviewMathPracticeItem,
  updateMathGeneratedFavorite,
} from '../../modules/math/repository'
import {
  normalizeMathAiFavoriteInput,
  normalizeMathGeneratedFavoriteUpdateInput,
  normalizeMathPracticeAiGenerateInput,
  normalizeMathPracticePickInput,
  normalizeMathPracticeReviewInput,
} from '../../modules/math/validation'
import { writeSseEvent } from '../shared/sse'
import { buildUiMessageStreamHeaders } from './helpers'
import { errorSchema, mathItemSchema, mathPracticeItemSchema, mathReviewStatsSchema } from './schemas'

export const mathPracticeRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const runtimeMode = options.runtimeMode ?? 'legacy-web'

  app.post('/practice/local-pick', {
    schema: {
      tags: ['Math'],
      summary: '按标签抽取一条本地错题',
      body: {
        type: 'object',
        properties: {
          tagIds: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: {
              anyOf: [mathPracticeItemSchema, { type: 'null' }],
            },
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeMathPracticePickInput(request.body)

      if (!hasAllMathTags(input.tagIds)) {
        throw new Error('存在无效标签。')
      }

      return {
        item: pickMathPracticeMistake(input.tagIds),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '抽题失败。',
      }
    }
  })

  app.post('/sensitivity/generate/stream', {
    schema: {
      tags: ['Math'],
      summary: '按快捷范围流式生成知识点敏感度测试卡片',
      body: {
        type: 'object',
        properties: {
          preset: { type: 'string' },
        },
        required: ['preset'],
      },
      response: {
        200: {
          type: 'null',
          description: '返回 text/event-stream 事件流。',
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    let streamStarted = false
    let streamingResponse: typeof reply.raw | null = null

    try {
      const body = request.body as { preset?: string }
      const preset = body.preset === 'yesterday'
        || body.preset === 'latest-10'
        || body.preset === 'random-3'
        || body.preset === 'recent-3d-random-10'
        || body.preset === 'recent-7d-random-15'
        || body.preset === 'today'
        ? body.preset
        : null

      if (!preset) {
        throw new Error('快捷范围无效。')
      }

      reply.hijack()
      const response = reply.raw
      streamStarted = true
      streamingResponse = response

      response.writeHead(200, buildStreamResponseHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ))

      await streamMathPointSensitivityCards(preset, (event) => {
        if (event.type === 'stage') {
          writeSseEvent(response, 'stage', {
            step: event.step,
            totalPlanned: event.totalPlanned,
          })
          return
        }

        if (event.type === 'card') {
          writeSseEvent(response, 'card', {
            card: event.card,
          })
          return
        }

        if (event.type === 'item-error') {
          writeSseEvent(response, 'item-error', {
            pointId: event.pointId,
            message: event.message,
          })
          return
        }

        writeSseEvent(response, 'final', {
          totalPlanned: event.totalPlanned,
          generatedCount: event.generatedCount,
          skippedCount: event.skippedCount,
        })
      })
      response.end()
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'math sensitivity stream failed',
      )

      if (streamStarted && streamingResponse) {
        writeSseEvent(streamingResponse, 'error', {
          message: error instanceof Error ? error.message : '知识点敏感度测试生成失败。',
        })
        streamingResponse.end()
        return
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '知识点敏感度测试生成失败。',
      }
    }
  })

  app.post('/sensitivity/explain/chat', {
    schema: {
      tags: ['Math'],
      summary: '围绕敏感度测试来源知识点进行轻量 AI 讲解对话',
      body: {
        type: 'object',
        properties: {
          pointId: { type: 'string' },
          pointContentMd: { type: 'string' },
          tagNames: {
            type: 'array',
            items: { type: 'string' },
          },
          messages: {
            type: 'array',
            items: { type: 'object' },
          },
          message: { type: 'object' },
        },
        required: ['pointId', 'pointContentMd', 'messages', 'message'],
      },
      response: {
        200: {
          type: 'null',
          description: '返回 AI SDK UI Message stream。',
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = await normalizeMathPointSensitivityExplainChatInput(request.body)
      const prepared = await prepareMathPointSensitivityExplainChat(input)

      reply.hijack()
      prepared.result.pipeUIMessageStreamToResponse(reply.raw, {
        headers: buildUiMessageStreamHeaders(
          runtimeMode,
          typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
        ),
        originalMessages: prepared.originalMessages,
        generateMessageId: () => randomUUID(),
        sendReasoning: true,
        onError: (error) => {
          request.log.error({
            pointId: input.pointId,
            error,
          }, 'math point sensitivity explain stream error')
          return error instanceof Error ? error.message : '知识点讲解失败。'
        },
      })
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '知识点讲解失败。',
      }
    }
  })

  app.post('/practice/review', {
    schema: {
      tags: ['Math'],
      summary: '提交本地错题复习反馈并更新复习状态',
      body: {
        type: 'object',
        properties: {
          itemId: { type: 'string' },
          rating: { type: 'string' },
        },
        required: ['itemId', 'rating'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: mathItemSchema,
            reviewStats: mathReviewStatsSchema,
          },
          required: ['item', 'reviewStats'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeMathPracticeReviewInput(request.body)
      const result = reviewMathPracticeItem(input.itemId, input.rating, new Date().toISOString())

      if (!result || !result.item) {
        reply.code(404)

        return {
          message: '本地错题不存在。',
        }
      }

      return result
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '保存复习反馈失败。',
      }
    }
  })

  app.post('/generated-favorites', {
    schema: {
      tags: ['Math'],
      summary: '收藏一条 AI 生成题到本地',
      body: {
        type: 'object',
        properties: {
          contentMd: { type: 'string' },
          answerMd: { type: 'string' },
          tagIds: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['contentMd', 'answerMd'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: mathItemSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        409: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeMathAiFavoriteInput(request.body)

      if (!hasAllMathTags(input.tagIds)) {
        throw new Error('存在无效标签。')
      }

      if (findMathItemByContent(input.contentMd)) {
        reply.code(409)

        return {
          message: '本地已经存在相同题目，不能重复收藏。',
        }
      }

      const item = createMathAiFavorite(randomUUID(), input, new Date().toISOString())
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      if (reply.statusCode === 409) {
        return {
          message: error instanceof Error ? error.message : '本地已经存在相同题目，不能重复收藏。',
        }
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '收藏 AI 题失败。',
      }
    }
  })

  app.post('/practice/ai-generate/stream', {
    schema: {
      tags: ['Math'],
      summary: '根据知识点或错题素材流式生成 AI 数学题目',
      body: {
        type: 'object',
        properties: {
          mode: { type: 'string' },
          dateRangeStart: { type: 'string' },
          dateRangeEnd: { type: 'string' },
          tagIds: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['mode'],
      },
      response: {
        200: {
          type: 'null',
          description: '返回 text/event-stream 事件流。',
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    let streamStarted = false
    let streamingResponse: typeof reply.raw | null = null

    try {
      const input = normalizeMathPracticeAiGenerateInput(request.body)

      if (!hasAllMathTags(input.tagIds)) {
        throw new Error('存在无效标签。')
      }

      if (input.dateRangeStart && input.dateRangeEnd && input.dateRangeStart > input.dateRangeEnd) {
        throw new Error('开始时间不能晚于结束时间。')
      }

      reply.hijack()
      const response = reply.raw
      streamStarted = true
      streamingResponse = response

      response.writeHead(200, buildStreamResponseHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ))

      await streamMathProblemByAi(input, (event) => {
        if (event.type === 'stage') {
          writeSseEvent(response, 'stage', { step: event.step, status: event.status })
          return
        }

        if (event.type === 'question-delta') {
          writeSseEvent(response, 'question-delta', { text: event.text })
          return
        }

        if (event.type === 'answer-delta') {
          writeSseEvent(response, 'answer-delta', { text: event.text })
          return
        }

        writeSseEvent(response, 'final', {
          item: event.item,
        })
      })
      response.end()
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'math practice stream failed',
      )

      if (streamStarted && streamingResponse) {
        writeSseEvent(streamingResponse, 'error', {
          message: error instanceof Error ? error.message : 'AI 出题失败。',
        })
        streamingResponse.end()
        return
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : 'AI 出题失败。',
      }
    }
  })

  app.patch('/generated-favorites/:id', {
    schema: {
      tags: ['Math'],
      summary: '更新一条 AI 收藏题',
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
          contentMd: { type: 'string' },
          answerMd: { type: 'string' },
        },
        required: ['contentMd', 'answerMd'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: mathItemSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const item = id ? getMathItemById(id) : null

    if (!item || item.type !== 'generated_favorite') {
      reply.code(404)

      return {
        message: 'AI 收藏题不存在。',
      }
    }

    try {
      return {
        item: updateMathGeneratedFavorite(
          id,
          normalizeMathGeneratedFavoriteUpdateInput(request.body),
          new Date().toISOString(),
        ),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新 AI 收藏题失败。',
      }
    }
  })

  app.delete('/generated-favorites/:id', {
    schema: {
      tags: ['Math'],
      summary: '删除一条 AI 收藏题',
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
    const item = id ? getMathItemById(id) : null

    if (!item || item.type !== 'generated_favorite') {
      reply.code(404)

      return {
        message: 'AI 收藏题不存在。',
      }
    }

    deleteMathItem(id)

    return {
      ok: true,
    }
  })

  app.post('/tag-suggestions', {
    schema: {
      tags: ['Math'],
      summary: '预览数学内容的 AI 标签推荐结果',
      body: {
        type: 'object',
        properties: {
          type: { type: 'string' },
          contentMd: { type: 'string' },
          answerMd: { type: 'string' },
        },
        required: ['type', 'contentMd'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            tagIds: {
              type: 'array',
              items: { type: 'string' },
            },
            tagNames: {
              type: 'array',
              items: { type: 'string' },
            },
            usedFallback: { type: 'boolean' },
          },
          required: ['tagIds', 'tagNames', 'usedFallback'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const body = request.body as {
        type?: 'mistake' | 'point'
        contentMd?: string
        answerMd?: string
      }
      const type = body.type === 'mistake' ? 'mistake' : body.type === 'point' ? 'point' : null

      if (!type) {
        throw new Error('内容类型无效。')
      }

      const contentMd = typeof body.contentMd === 'string' ? body.contentMd.trim() : ''
      const answerMd = typeof body.answerMd === 'string' ? body.answerMd.trim() : ''

      if (!contentMd) {
        throw new Error(type === 'point' ? '知识点正文不能为空。' : '题目正文不能为空。')
      }

      const resolved = await resolveMathTagSuggestionByAi({
        contentMd,
        answerMd,
      })

      return {
        tagIds: resolved.tagIds,
        tagNames: resolved.tagNames,
        usedFallback: resolved.usedFallback,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '预览 AI 标签失败。',
      }
    }
  })
}
