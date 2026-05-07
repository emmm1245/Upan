// 这个文件用于注册数学标签、错题和知识点相关路由。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import { resolveMathTagIdsForCreateByAi } from '../../modules/math/ai-tag-suggest'
import {
  createMathMistake,
  createMathPoint,
  createMathTag,
  deleteMathItem,
  deleteMathTag,
  getMathItemById,
  getMathOverviewStats,
  getMathTagById,
  hasAllMathTags,
  listMathMistakeBookItems,
  listMathMistakes,
  listMathPoints,
  listMathTags,
  updateMathMistake,
  updateMathPoint,
} from '../../modules/math/repository'
import {
  normalizeMathItemQuery,
  normalizeMathMistakeInput,
  normalizeMathMistakeUpdateInput,
  normalizeMathPointInput,
  normalizeMathPointUpdateInput,
  normalizeMathTagInput,
  normalizeMathTagQuery,
} from '../../modules/math/validation'
import { normalizeQueryTagIds } from './helpers'
import { errorSchema, mathItemSchema, mathTagSchema } from './schemas'

export const mathCatalogRoutes: FastifyPluginAsync = async (app) => {
  app.get('/overview', {
    schema: {
      tags: ['Math'],
      summary: '获取数学模块总览统计',
      response: {
        200: {
          type: 'object',
          properties: {
            mistakeCount: { type: 'number' },
            mistakeUpdatedAt: { type: 'string' },
            pointCount: { type: 'number' },
            pointUpdatedAt: { type: 'string' },
            favoriteCount: { type: 'number' },
            tagCount: { type: 'number' },
            tagUpdatedAt: { type: 'string' },
          },
          required: ['mistakeCount', 'mistakeUpdatedAt', 'pointCount', 'pointUpdatedAt', 'favoriteCount', 'tagCount', 'tagUpdatedAt'],
        },
      },
    },
  }, async () => getMathOverviewStats())

  app.get('/tags', {
    schema: {
      tags: ['Math'],
      summary: '获取数学标签列表',
      querystring: {
        type: 'object',
        properties: {
          keyword: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: mathTagSchema,
            },
          },
          required: ['items'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      return {
        items: listMathTags(normalizeMathTagQuery(request.query)),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取标签失败。',
      }
    }
  })

  app.post('/tags', {
    schema: {
      tags: ['Math'],
      summary: '新增数学标签',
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
            item: mathTagSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const item = createMathTag(randomUUID(), normalizeMathTagInput(request.body), new Date().toISOString())
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '新增标签失败。',
      }
    }
  })

  app.delete('/tags/:id', {
    schema: {
      tags: ['Math'],
      summary: '删除数学标签',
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
    const item = id ? getMathTagById(id) : null

    if (!item) {
      reply.code(404)

      return {
        message: '标签不存在。',
      }
    }

    deleteMathTag(id)

    return {
      ok: true,
    }
  })

  app.post('/mistakes', {
    schema: {
      tags: ['Math'],
      summary: '录入一条错题',
      body: {
        type: 'object',
        properties: {
          contentMd: { type: 'string' },
          answerMd: { type: 'string' },
          pitfallMd: { type: 'string' },
          recordedAt: { type: 'string' },
          tagIds: {
            type: 'array',
            items: { type: 'string' },
          },
          useAiTags: { type: 'boolean' },
        },
        required: ['contentMd', 'recordedAt'],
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
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeMathMistakeInput(request.body)
      const finalTagIds = await resolveMathTagIdsForCreateByAi({
        contentMd: input.contentMd,
        answerMd: input.answerMd,
        tagIds: input.tagIds,
        useAiTags: input.useAiTags,
      })

      if (!hasAllMathTags(finalTagIds)) {
        throw new Error('存在无效标签。')
      }

      const item = createMathMistake(randomUUID(), { ...input, tagIds: finalTagIds }, new Date().toISOString())
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '录入错题失败。',
      }
    }
  })

  app.get('/mistakes', {
    schema: {
      tags: ['Math'],
      summary: '获取错题列表',
      querystring: {
        type: 'object',
        properties: {
          keyword: { type: 'string' },
          dateRangeStart: { type: 'string' },
          dateRangeEnd: { type: 'string' },
          page: { type: 'number' },
          pageSize: { type: 'number' },
          tagIds: {
            anyOf: [
              { type: 'array', items: { type: 'string' } },
              { type: 'string' },
            ],
          },
          includeFavorites: { type: 'boolean' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: mathItemSchema,
            },
            total: { type: 'number' },
            page: { type: 'number' },
            pageSize: { type: 'number' },
          },
          required: ['items', 'total', 'page', 'pageSize'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const query = normalizeMathItemQuery(normalizeQueryTagIds(request.query))
      const data = query.includeFavorites ? listMathMistakeBookItems(query) : listMathMistakes(query)

      return data
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取错题失败。',
      }
    }
  })

  app.delete('/mistakes/:id', {
    schema: {
      tags: ['Math'],
      summary: '删除一条错题',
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

    if (!item || item.type !== 'mistake') {
      reply.code(404)

      return {
        message: '错题不存在。',
      }
    }

    deleteMathItem(id)

    return {
      ok: true,
    }
  })

  app.patch('/mistakes/:id', {
    schema: {
      tags: ['Math'],
      summary: '更新一条错题',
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
          pitfallMd: { type: 'string' },
          recordedAt: { type: 'string' },
        },
        required: ['contentMd', 'recordedAt'],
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

    if (!item || item.type !== 'mistake') {
      reply.code(404)

      return {
        message: '错题不存在。',
      }
    }

    try {
      return {
        item: updateMathMistake(id, normalizeMathMistakeUpdateInput(request.body), new Date().toISOString()),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新错题失败。',
      }
    }
  })

  app.post('/points', {
    schema: {
      tags: ['Math'],
      summary: '录入一条知识点',
      body: {
        type: 'object',
        properties: {
          contentMd: { type: 'string' },
          recordedAt: { type: 'string' },
          tagIds: {
            type: 'array',
            items: { type: 'string' },
          },
          useAiTags: { type: 'boolean' },
        },
        required: ['contentMd', 'recordedAt'],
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
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeMathPointInput(request.body)
      const finalTagIds = await resolveMathTagIdsForCreateByAi({
        contentMd: input.contentMd,
        answerMd: '',
        tagIds: input.tagIds,
        useAiTags: input.useAiTags,
      })

      if (!hasAllMathTags(finalTagIds)) {
        throw new Error('存在无效标签。')
      }

      const item = createMathPoint(randomUUID(), { ...input, tagIds: finalTagIds }, new Date().toISOString())
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '录入知识点失败。',
      }
    }
  })

  app.get('/points', {
    schema: {
      tags: ['Math'],
      summary: '获取知识点列表',
      querystring: {
        type: 'object',
        properties: {
          keyword: { type: 'string' },
          dateRangeStart: { type: 'string' },
          dateRangeEnd: { type: 'string' },
          page: { type: 'number' },
          pageSize: { type: 'number' },
          tagIds: {
            anyOf: [
              { type: 'array', items: { type: 'string' } },
              { type: 'string' },
            ],
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: mathItemSchema,
            },
            total: { type: 'number' },
            page: { type: 'number' },
            pageSize: { type: 'number' },
          },
          required: ['items', 'total', 'page', 'pageSize'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      return listMathPoints(normalizeMathItemQuery(normalizeQueryTagIds(request.query)))
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取知识点失败。',
      }
    }
  })

  app.delete('/points/:id', {
    schema: {
      tags: ['Math'],
      summary: '删除一条知识点',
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

    if (!item || item.type !== 'point') {
      reply.code(404)

      return {
        message: '知识点不存在。',
      }
    }

    deleteMathItem(id)

    return {
      ok: true,
    }
  })

  app.patch('/points/:id', {
    schema: {
      tags: ['Math'],
      summary: '更新一条知识点',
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
          recordedAt: { type: 'string' },
        },
        required: ['contentMd', 'recordedAt'],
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

    if (!item || item.type !== 'point') {
      reply.code(404)

      return {
        message: '知识点不存在。',
      }
    }

    try {
      return {
        item: updateMathPoint(id, normalizeMathPointUpdateInput(request.body), new Date().toISOString()),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新知识点失败。',
      }
    }
  })
}
