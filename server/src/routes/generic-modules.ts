// 这个文件用于注册用户自定义通用模块的模块、标签和条目接口。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync, FastifyReply } from 'fastify'

import {
  resolveGenericTagIdsForCreateByAi,
  resolveGenericTagSuggestionByAi,
} from '../modules/generic-module/ai-tag-suggest'
import {
  createGenericMistake,
  createGenericModule,
  createGenericPoint,
  createGenericTag,
  deleteGenericItem,
  deleteGenericModule,
  deleteGenericTag,
  getGenericItemById,
  getGenericModuleById,
  getGenericOverviewStats,
  getGenericTagById,
  hasAllGenericTags,
  listGenericMistakes,
  listGenericModules,
  listGenericPoints,
  listGenericTags,
  updateGenericMistake,
  updateGenericModule,
  updateGenericPoint,
} from '../modules/generic-module/repository'
import {
  normalizeGenericItemQuery,
  normalizeGenericMistakeInput,
  normalizeGenericMistakeUpdateInput,
  normalizeGenericModuleInput,
  normalizeGenericPointInput,
  normalizeGenericPointUpdateInput,
  normalizeGenericTagInput,
  normalizeGenericTagQuery,
  normalizeGenericTagSuggestionInput,
} from '../modules/generic-module/validation'
import { normalizeQueryTagIds } from './math/helpers'
import { errorSchema, mathItemSchema, mathTagSchema } from './math/schemas'

const genericModuleSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    kind: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'name', 'kind', 'createdAt', 'updatedAt'],
} as const

export const genericModuleRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', {
    schema: {
      tags: ['GenericModules'],
      summary: '获取用户自定义通用模块列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: genericModuleSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listGenericModules(),
  }))

  app.post('/', {
    schema: {
      tags: ['GenericModules'],
      summary: '创建用户自定义通用模块',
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
            item: genericModuleSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const item = createGenericModule(randomUUID(), normalizeGenericModuleInput(request.body), new Date().toISOString())
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建通用模块失败。',
      }
    }
  })

  app.patch('/:moduleId', {
    schema: {
      tags: ['GenericModules'],
      summary: '更新用户自定义通用模块名称',
      params: moduleIdParamsSchema(),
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
            item: genericModuleSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)

      return {
        message: '通用模块不存在。',
      }
    }

    try {
      const item = updateGenericModule(moduleId, normalizeGenericModuleInput(request.body), new Date().toISOString())

      if (!item) {
        reply.code(404)

        return {
          message: '通用模块不存在。',
        }
      }

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新通用模块失败。',
      }
    }
  })

  app.delete('/:moduleId', {
    schema: {
      tags: ['GenericModules'],
      summary: '删除用户自定义通用模块',
      params: moduleIdParamsSchema(),
      response: {
        200: okSchema(),
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !deleteGenericModule(moduleId)) {
      reply.code(404)

      return {
        message: '通用模块不存在。',
      }
    }

    return {
      ok: true,
    }
  })

  app.get('/:moduleId/overview', {
    schema: {
      tags: ['GenericModules'],
      summary: '获取通用模块总览统计',
      params: moduleIdParamsSchema(),
      response: {
        200: {
          type: 'object',
          properties: {
            mistakeCount: { type: 'number' },
            mistakeUpdatedAt: { type: 'string' },
            pointCount: { type: 'number' },
            pointUpdatedAt: { type: 'string' },
            tagCount: { type: 'number' },
            tagUpdatedAt: { type: 'string' },
          },
          required: ['mistakeCount', 'mistakeUpdatedAt', 'pointCount', 'pointUpdatedAt', 'tagCount', 'tagUpdatedAt'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)

      return {
        message: '通用模块不存在。',
      }
    }

    return getGenericOverviewStats(moduleId)
  })

  app.get('/:moduleId/tags', {
    schema: {
      tags: ['GenericModules'],
      summary: '获取通用模块标签列表',
      params: moduleIdParamsSchema(),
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
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      return {
        items: listGenericTags(moduleId, normalizeGenericTagQuery(request.query)),
      }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '读取标签失败。' }
    }
  })

  app.post('/:moduleId/tags', {
    schema: {
      tags: ['GenericModules'],
      summary: '新增通用模块标签',
      params: moduleIdParamsSchema(),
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
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      const item = createGenericTag(moduleId, randomUUID(), normalizeGenericTagInput(request.body), new Date().toISOString())
      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '新增标签失败。' }
    }
  })

  app.delete('/:moduleId/tags/:id', {
    schema: {
      tags: ['GenericModules'],
      summary: '删除通用模块标签',
      params: idParamsSchema(),
      response: {
        200: okSchema(),
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const { moduleId, id } = readIdParams(request.params)

    if (!moduleId || !id || !getGenericTagById(moduleId, id)) {
      reply.code(404)
      return { message: '标签不存在。' }
    }

    deleteGenericTag(moduleId, id)
    return { ok: true }
  })

  app.post('/:moduleId/mistakes', {
    schema: {
      tags: ['GenericModules'],
      summary: '录入通用模块错题',
      params: moduleIdParamsSchema(),
      body: itemCreateBodySchema(true),
      response: {
        201: {
          type: 'object',
          properties: { item: mathItemSchema },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      const input = normalizeGenericMistakeInput(request.body)
      const tagIds = await resolveGenericTagIdsForCreateByAi({
        moduleId,
        contentMd: input.contentMd,
        answerMd: input.answerMd,
        tagIds: input.tagIds,
        useAiTags: input.useAiTags,
      })

      if (!hasAllGenericTags(moduleId, tagIds)) {
        throw new Error('存在无效标签。')
      }

      const item = createGenericMistake(moduleId, randomUUID(), { ...input, tagIds }, new Date().toISOString())
      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '录入错题失败。' }
    }
  })

  app.get('/:moduleId/mistakes', {
    schema: listItemsSchema('获取通用模块错题列表'),
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      return listGenericMistakes(moduleId, normalizeGenericItemQuery(normalizeQueryTagIds(request.query)))
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '读取错题失败。' }
    }
  })

  app.patch('/:moduleId/mistakes/:id', {
    schema: updateItemSchema('更新通用模块错题', true),
  }, async (request, reply) => {
    const { moduleId, id } = readIdParams(request.params)
    const item = moduleId && id ? getGenericItemById(moduleId, id) : null

    if (!moduleId || !id || !item || item.type !== 'mistake') {
      reply.code(404)
      return { message: '错题不存在。' }
    }

    try {
      return {
        item: updateGenericMistake(moduleId, id, normalizeGenericMistakeUpdateInput(request.body), new Date().toISOString()),
      }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '更新错题失败。' }
    }
  })

  app.delete('/:moduleId/mistakes/:id', {
    schema: deleteItemSchema('删除通用模块错题'),
  }, async (request, reply) => deleteItem(request.params, 'mistake', reply))

  app.post('/:moduleId/points', {
    schema: {
      tags: ['GenericModules'],
      summary: '录入通用模块知识点',
      params: moduleIdParamsSchema(),
      body: itemCreateBodySchema(false),
      response: {
        201: {
          type: 'object',
          properties: { item: mathItemSchema },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      const input = normalizeGenericPointInput(request.body)
      const tagIds = await resolveGenericTagIdsForCreateByAi({
        moduleId,
        contentMd: input.contentMd,
        answerMd: '',
        tagIds: input.tagIds,
        useAiTags: input.useAiTags,
      })

      if (!hasAllGenericTags(moduleId, tagIds)) {
        throw new Error('存在无效标签。')
      }

      const item = createGenericPoint(moduleId, randomUUID(), { ...input, tagIds }, new Date().toISOString())
      reply.code(201)
      return { item }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '录入知识点失败。' }
    }
  })

  app.get('/:moduleId/points', {
    schema: listItemsSchema('获取通用模块知识点列表'),
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      return listGenericPoints(moduleId, normalizeGenericItemQuery(normalizeQueryTagIds(request.query)))
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '读取知识点失败。' }
    }
  })

  app.patch('/:moduleId/points/:id', {
    schema: updateItemSchema('更新通用模块知识点', false),
  }, async (request, reply) => {
    const { moduleId, id } = readIdParams(request.params)
    const item = moduleId && id ? getGenericItemById(moduleId, id) : null

    if (!moduleId || !id || !item || item.type !== 'point') {
      reply.code(404)
      return { message: '知识点不存在。' }
    }

    try {
      return {
        item: updateGenericPoint(moduleId, id, normalizeGenericPointUpdateInput(request.body), new Date().toISOString()),
      }
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : '更新知识点失败。' }
    }
  })

  app.delete('/:moduleId/points/:id', {
    schema: deleteItemSchema('删除通用模块知识点'),
  }, async (request, reply) => deleteItem(request.params, 'point', reply))

  app.post('/:moduleId/tag-suggestions', {
    schema: {
      tags: ['GenericModules'],
      summary: '预览通用模块 AI 标签推荐',
      params: moduleIdParamsSchema(),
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
            tagIds: { type: 'array', items: { type: 'string' } },
            tagNames: { type: 'array', items: { type: 'string' } },
            usedFallback: { type: 'boolean' },
          },
          required: ['tagIds', 'tagNames', 'usedFallback'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const moduleId = readModuleId(request.params)

    if (!moduleId || !getGenericModuleById(moduleId)) {
      reply.code(404)
      return { message: '通用模块不存在。' }
    }

    try {
      const input = normalizeGenericTagSuggestionInput(request.body)
      return resolveGenericTagSuggestionByAi({
        moduleId,
        contentMd: input.contentMd,
        answerMd: input.answerMd,
      })
    } catch (error) {
      reply.code(400)
      return { message: error instanceof Error ? error.message : 'AI 标签推荐失败。' }
    }
  })
}

function readModuleId(params: unknown) {
  return String((params as { moduleId?: string }).moduleId ?? '')
}

function readIdParams(params: unknown) {
  const record = params as { moduleId?: string; id?: string }

  return {
    moduleId: String(record.moduleId ?? ''),
    id: String(record.id ?? ''),
  }
}

function moduleIdParamsSchema() {
  return {
    type: 'object',
    properties: {
      moduleId: { type: 'string' },
    },
    required: ['moduleId'],
  } as const
}

function idParamsSchema() {
  return {
    type: 'object',
    properties: {
      moduleId: { type: 'string' },
      id: { type: 'string' },
    },
    required: ['moduleId', 'id'],
  } as const
}

function okSchema() {
  return {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
    },
    required: ['ok'],
  } as const
}

function itemCreateBodySchema(withAnswer: boolean) {
  return {
    type: 'object',
    properties: {
      contentMd: { type: 'string' },
      ...(withAnswer ? { answerMd: { type: 'string' } } : {}),
      recordedAt: { type: 'string' },
      tagIds: {
        type: 'array',
        items: { type: 'string' },
      },
      useAiTags: { type: 'boolean' },
    },
    required: ['contentMd', 'recordedAt'],
  } as const
}

function listItemsSchema(summary: string) {
  return {
    tags: ['GenericModules'],
    summary,
    params: moduleIdParamsSchema(),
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
          items: { type: 'array', items: mathItemSchema },
          total: { type: 'number' },
          page: { type: 'number' },
          pageSize: { type: 'number' },
        },
        required: ['items', 'total', 'page', 'pageSize'],
      },
      400: errorSchema,
      404: errorSchema,
    },
  } as const
}

function updateItemSchema(summary: string, withAnswer: boolean) {
  return {
    tags: ['GenericModules'],
    summary,
    params: idParamsSchema(),
    body: {
      type: 'object',
      properties: {
        contentMd: { type: 'string' },
        ...(withAnswer ? { answerMd: { type: 'string' } } : {}),
        recordedAt: { type: 'string' },
      },
      required: ['contentMd', 'recordedAt'],
    },
    response: {
      200: {
        type: 'object',
        properties: { item: mathItemSchema },
        required: ['item'],
      },
      400: errorSchema,
      404: errorSchema,
    },
  } as const
}

function deleteItemSchema(summary: string) {
  return {
    tags: ['GenericModules'],
    summary,
    params: idParamsSchema(),
    response: {
      200: okSchema(),
      404: errorSchema,
    },
  } as const
}

function deleteItem(params: unknown, type: 'mistake' | 'point', reply: FastifyReply) {
  const { moduleId, id } = readIdParams(params)
  const item = moduleId && id ? getGenericItemById(moduleId, id) : null

  if (!moduleId || !id || !item || item.type !== type) {
    reply.code(404)
    return { message: type === 'mistake' ? '错题不存在。' : '知识点不存在。' }
  }

  deleteGenericItem(moduleId, id)
  return { ok: true }
}
