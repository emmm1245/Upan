// 这个文件用于注册英语生词记录相关路由。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import { lookupEnglishWordByAi } from '../../modules/english/ai-word-lookup'
import {
  createEnglishWord,
  deleteEnglishWord,
  findEnglishAiDictionaryWord,
  getEnglishWordById,
  listHighFrequencyEnglishWordsByRecentRecordDays,
  listEnglishWords,
  upsertEnglishAiDictionaryWord,
  findDictionaryWord,
} from '../../modules/english/repository'
import { normalizeEnglishWordInput, normalizeEnglishWordQuery } from '../../modules/english/validation'
import {
  englishAiDictionaryCheckResultSchema,
  englishHighFrequencyWordSchema,
  englishWordCreateResultSchema,
  englishWordSchema,
  errorSchema,
} from './schemas'

export const englishWordRoutes: FastifyPluginAsync = async (app) => {
  app.get('/words', {
    schema: {
      tags: ['English'],
      summary: '获取生词记录列表',
      querystring: {
        type: 'object',
        properties: {
          keyword: { type: 'string' },
          date: { type: 'string' },
          page: { type: 'number' },
          pageSize: { type: 'number' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: englishWordSchema,
            },
            groups: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  items: {
                    type: 'array',
                    items: englishWordSchema,
                  },
                },
                required: ['date', 'items'],
              },
            },
            total: { type: 'number' },
            page: { type: 'number' },
            pageSize: { type: 'number' },
          },
          required: ['items', 'groups', 'total', 'page', 'pageSize'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      return listEnglishWords(normalizeEnglishWordQuery(request.query))
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取生词记录失败。',
      }
    }
  })

  app.get('/words/high-frequency', {
    schema: {
      tags: ['English'],
      summary: '获取最近记录日内的高频生词',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: englishHighFrequencyWordSchema,
            },
          },
          required: ['items'],
        },
        400: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      return {
        items: listHighFrequencyEnglishWordsByRecentRecordDays(),
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取高频生词失败。',
      }
    }
  })

  app.post('/words', {
    schema: {
      tags: ['English'],
      summary: '添加一条生词记录',
      body: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          translate: { type: 'string' },
        },
        required: ['word'],
      },
      response: {
        201: {
          ...englishWordCreateResultSchema,
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishWordInput(request.body)
      const nowIso = new Date().toISOString()
      const item = createEnglishWord(randomUUID(), input, nowIso)
      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '添加生词失败。',
      }
    }
  })

  app.post('/words/ai-dictionary-check', {
    schema: {
      tags: ['English'],
      summary: '后台核查并补录 AI 词典',
      body: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          translate: { type: 'string' },
        },
        required: ['word'],
      },
      response: {
        200: englishAiDictionaryCheckResultSchema,
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishWordInput(request.body)
      const nowIso = new Date().toISOString()

      if (findDictionaryWord(input.word) || findEnglishAiDictionaryWord(input.word)) {
        return {
          status: 'skipped' as const,
          errorMessage: '',
          aiMessage: '',
        }
      }

      if (input.translate?.trim()) {
        upsertEnglishAiDictionaryWord({
          word: input.word,
          translate: input.translate,
          nowIso,
        })

        return {
          status: 'inserted' as const,
          errorMessage: '',
          aiMessage: input.translate,
        }
      }

      const aiResult = await lookupEnglishWordByAi(input.word)

      if (!aiResult.isValidWord) {
        return {
          status: 'invalid' as const,
          errorMessage: '',
          aiMessage: '',
        }
      }

      upsertEnglishAiDictionaryWord({
        word: aiResult.word,
        translate: aiResult.translate,
        nowIso,
      })

      return {
        status: 'inserted' as const,
        errorMessage: '',
        aiMessage: aiResult.translate,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : 'AI 查词失败。',
      }
    }
  })

  app.delete('/words/:id', {
    schema: {
      tags: ['English'],
      summary: '删除一条生词记录',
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

    if (!id || !getEnglishWordById(id)) {
      reply.code(404)

      return {
        message: '生词记录不存在。',
      }
    }

    deleteEnglishWord(id)

    return {
      ok: true,
    }
  })
}
