// 这个文件用于注册英语总览、词典和背诵相关路由。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import { buildStreamResponseHeaders, type RuntimeMode } from '../../config/runtime-mode'
import { streamEnglishReviewExampleByAi } from '../../modules/english/ai-review-example'
import { lookupEnglishWordByAi, streamEnglishWordLookupByAi } from '../../modules/english/ai-word-lookup'
import {
  buildEnglishDictationSession,
  createEnglishWord,
  deleteEnglishAiDictionaryWord,
  findEnglishAiDictionaryWord,
  findEnglishDictionaryLookup,
  getEnglishOverviewStats,
  getEnglishReviewSession,
  listEnglishWordDateGroups,
  submitEnglishReviewFeedback,
  upsertEnglishAiDictionaryWord,
} from '../../modules/english/repository'
import {
  normalizeEnglishDictationSessionInput,
  normalizeEnglishDictionaryLookupQuery,
  normalizeEnglishReviewFeedbackInput,
  normalizeEnglishReviewSessionQuery,
  normalizeEnglishWordInput,
} from '../../modules/english/validation'
import { writeSseEvent } from '../shared/sse'
import {
  dictionaryLookupMetaSchema,
  dictionaryWordSchema,
  englishDictationItemSchema,
  englishReviewSchema,
  englishReviewSessionItemSchema,
  errorSchema,
} from './schemas'

function buildDictionaryLookupResponse(word: string, aiResult?: Awaited<ReturnType<typeof lookupEnglishWordByAi>>) {
  const localItem = findEnglishDictionaryLookup(word)

  if (localItem) {
    return {
      item: {
        word: localItem.word,
        translate: localItem.translate,
      },
      meta: {
        source: localItem.source,
        aiTried: false,
        isValidWord: true,
      },
    }
  }

  if (!aiResult) {
    return {
      item: null,
      meta: {
        source: 'none' as const,
        aiTried: false,
        isValidWord: null,
      },
    }
  }

  return {
    item: aiResult.isValidWord
      ? {
        word: aiResult.word,
        translate: aiResult.translate,
      }
      : null,
    meta: {
      source: aiResult.isValidWord ? 'ai' as const : 'none' as const,
      aiTried: true,
      isValidWord: aiResult.isValidWord,
    },
  }
}

export const englishDictionaryReviewRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const runtimeMode = options.runtimeMode ?? 'legacy-web'

  app.get('/overview', {
    schema: {
      tags: ['English'],
      summary: '获取英语模块总览统计',
      response: {
        200: {
          type: 'object',
          properties: {
            wordCount: { type: 'number' },
            wordUpdatedAt: { type: 'string' },
            articleCount: { type: 'number' },
            articleUpdatedAt: { type: 'string' },
          },
          required: ['wordCount', 'wordUpdatedAt', 'articleCount', 'articleUpdatedAt'],
        },
      },
    },
  }, async () => getEnglishOverviewStats())

  app.get('/dictionary', {
    schema: {
      tags: ['English'],
      summary: '按单词查询本地词典',
      querystring: {
        type: 'object',
        properties: {
          word: { type: 'string' },
        },
        required: ['word'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: {
              anyOf: [dictionaryWordSchema, { type: 'null' }],
            },
            meta: dictionaryLookupMetaSchema,
          },
          required: ['item', 'meta'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const { word } = normalizeEnglishDictionaryLookupQuery(request.query)
      return buildDictionaryLookupResponse(word)
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '查询词典失败。',
      }
    }
  })

  app.delete('/ai-dictionary/:word', {
    schema: {
      tags: ['English'],
      summary: '删除一条 AI 词典缓存',
      params: {
        type: 'object',
        properties: {
          word: { type: 'string' },
        },
        required: ['word'],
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
    try {
      const { word } = normalizeEnglishDictionaryLookupQuery(request.params)

      if (!findEnglishAiDictionaryWord(word)) {
        reply.code(404)
        return {
          message: 'AI 词典记录不存在。',
        }
      }

      deleteEnglishAiDictionaryWord(word)

      return {
        ok: true,
      }
    } catch (error) {
      reply.code(404)
      return {
        message: error instanceof Error ? error.message : 'AI 词典记录不存在。',
      }
    }
  })

  app.post('/dictionary/stream', {
    schema: {
      tags: ['English'],
      summary: '流式查询 AI 词典',
      body: {
        type: 'object',
        properties: {
          word: { type: 'string' },
        },
        required: ['word'],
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
      const input = normalizeEnglishWordInput(request.body)

      reply.hijack()
      const response = reply.raw
      streamStarted = true
      streamingResponse = response

      response.writeHead(200, buildStreamResponseHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ))

      writeSseEvent(response, 'stage', { step: 'searching-ai', status: 'started' })

      const finalAiResult = await streamEnglishWordLookupByAi(input.word, (event) => {
        if (event.type === 'status') {
          writeSseEvent(response, 'status', {
            isValidWord: event.isValidWord,
          })
          return
        }

        if (event.type === 'word') {
          writeSseEvent(response, 'word', { text: event.text })
          return
        }

        if (event.type === 'translate') {
          writeSseEvent(response, 'translate-delta', { text: event.text })
          return
        }

        writeSseEvent(response, 'final', {
          item: event.result.isValidWord
            ? {
              word: event.result.word,
              translate: event.result.translate,
            }
            : null,
          meta: {
            source: event.result.isValidWord ? 'ai' : 'none',
            aiTried: true,
            isValidWord: event.result.isValidWord,
          },
        })
      })

      if (finalAiResult.isValidWord) {
        upsertEnglishAiDictionaryWord({
          word: finalAiResult.word,
          translate: finalAiResult.translate,
          nowIso: new Date().toISOString(),
        })
      }

      response.end()
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'english dictionary stream failed',
      )

      if (streamStarted && streamingResponse) {
        writeSseEvent(streamingResponse, 'error', {
          message: error instanceof Error ? error.message : '流式查询词典失败。',
        })
        streamingResponse.end()
        return
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '流式查询词典失败。',
      }
    }
  })

  app.get('/words/date-groups', {
    schema: {
      tags: ['English'],
      summary: '获取按日期汇总的生词选择信息',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  words: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  count: { type: 'number' },
                },
                required: ['date', 'words', 'count'],
              },
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listEnglishWordDateGroups(),
  }))

  app.get('/review/session', {
    schema: {
      tags: ['English'],
      summary: '获取今日单词背诵任务',
      querystring: {
        type: 'object',
        properties: {
          newCount: { type: 'number' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            newCount: { type: 'number' },
            dueCount: { type: 'number' },
            totalCount: { type: 'number' },
            items: {
              type: 'array',
              items: englishReviewSessionItemSchema,
            },
          },
          required: ['newCount', 'dueCount', 'totalCount', 'items'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const query = normalizeEnglishReviewSessionQuery(request.query)

      return getEnglishReviewSession(query.newCount, new Date().toISOString())
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取背诵任务失败。',
      }
    }
  })

  app.post('/dictation/session', {
    schema: {
      tags: ['English'],
      summary: '按日期获取生词默写任务',
      body: {
        type: 'object',
        properties: {
          selectedDates: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['selectedDates'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: englishDictationItemSchema,
            },
            skippedWords: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['items', 'skippedWords'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishDictationSessionInput(request.body)

      return buildEnglishDictationSession(input.selectedDates)
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取默写任务失败。',
      }
    }
  })

  app.post('/review/feedback', {
    schema: {
      tags: ['English'],
      summary: '提交单词背诵反馈并更新复习进度',
      body: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          rating: { type: 'string' },
          autoAddToNotebook: { type: 'boolean' },
        },
        required: ['word', 'rating'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: englishReviewSchema,
            addedToNotebook: { type: 'boolean' },
          },
          required: ['item', 'addedToNotebook'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishReviewFeedbackInput(request.body)
      const item = submitEnglishReviewFeedback({
        word: input.word,
        rating: input.rating,
        nowIso: new Date().toISOString(),
      })

      if (!item) {
        throw new Error('更新复习进度失败。')
      }

      let addedToNotebook = false

      if (input.autoAddToNotebook && input.rating === 'forgot') {
        createEnglishWord(randomUUID(), { word: input.word }, new Date().toISOString())
        addedToNotebook = true
      }

      return {
        item,
        addedToNotebook,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '保存背诵反馈失败。',
      }
    }
  })

  app.post('/review/example/stream', {
    schema: {
      tags: ['English'],
      summary: '为背诵单词流式生成极简中英例句',
      body: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          translate: { type: 'string' },
        },
        required: ['word'],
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
      const input = normalizeEnglishWordInput(request.body)

      reply.hijack()
      const response = reply.raw
      streamStarted = true
      streamingResponse = response

      response.writeHead(200, buildStreamResponseHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ))

      await streamEnglishReviewExampleByAi(input.word, (event) => {
        if (event.type === 'delta') {
          writeSseEvent(response, 'delta', { text: event.text })
          return
        }

        writeSseEvent(response, 'final', {
          text: event.text,
          mode: event.mode,
        })
      })
      response.end()
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'english review example stream failed',
      )

      if (streamStarted && streamingResponse) {
        writeSseEvent(streamingResponse, 'error', {
          message: error instanceof Error ? error.message : '生成例句失败。',
        })
        streamingResponse.end()
        return
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '生成例句失败。',
      }
    }
  })
}
