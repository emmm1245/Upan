// 这个文件用于注册英语文章生成与收藏相关路由。
import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'

import { buildStreamResponseHeaders, type RuntimeMode } from '../../config/runtime-mode'
import { generateEnglishArticleByAi, streamEnglishArticleByAi } from '../../modules/english/ai-article'
import {
  createEnglishArticle,
  deleteEnglishArticle,
  getEnglishArticleById,
  listEnglishArticles,
  listWordsByDates,
} from '../../modules/english/repository'
import {
  normalizeEnglishArticleGenerateInput,
  normalizeEnglishArticleQuery,
  normalizeEnglishArticleSaveInput,
} from '../../modules/english/validation'
import { writeSseEvent } from '../shared/sse'
import { englishArticleSchema, errorSchema } from './schemas'

export const englishArticleRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const runtimeMode = options.runtimeMode ?? 'legacy-web'

  app.post('/articles/generate', {
    schema: {
      tags: ['English'],
      summary: '根据主题和所选日期生成英汉双语文章',
      body: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          selectedDates: {
            type: 'array',
            items: { type: 'string' },
          },
          length: {
            type: 'string',
            enum: ['short', 'medium', 'long'],
          },
          preferShiftedMeaning: { type: 'boolean' },
          preferPolysemy: { type: 'boolean' },
        },
        required: ['topic', 'selectedDates', 'length', 'preferShiftedMeaning', 'preferPolysemy'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            englishContent: { type: 'string' },
            chineseContent: { type: 'string' },
            selectedWords: {
              type: 'array',
              items: { type: 'string' },
            },
            selectedDates: {
              type: 'array',
              items: { type: 'string' },
            },
            length: {
              type: 'string',
              enum: ['short', 'medium', 'long'],
            },
            preferShiftedMeaning: { type: 'boolean' },
            preferPolysemy: { type: 'boolean' },
            wordCount: { type: 'number' },
          },
          required: [
            'topic',
            'englishContent',
            'chineseContent',
            'selectedWords',
            'selectedDates',
            'length',
            'preferShiftedMeaning',
            'preferPolysemy',
            'wordCount',
          ],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishArticleGenerateInput(request.body)
      const selectedWords = listWordsByDates(input.selectedDates)

      if (selectedWords.length === 0) {
        throw new Error('所选日期下没有可用生词，请先记录生词再生成文章。')
      }

      const article = await generateEnglishArticleByAi({
        topic: input.topic,
        selectedWords,
        length: input.length,
        preferShiftedMeaning: input.preferShiftedMeaning,
        preferPolysemy: input.preferPolysemy,
      })

      return {
        topic: input.topic,
        englishContent: article.englishContent,
        chineseContent: article.chineseContent,
        selectedWords,
        selectedDates: input.selectedDates,
        length: input.length,
        preferShiftedMeaning: input.preferShiftedMeaning,
        preferPolysemy: input.preferPolysemy,
        wordCount: article.wordCount,
      }
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'english article generate failed',
      )
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '生成文章失败。',
      }
    }
  })

  app.post('/articles/generate/stream', {
    schema: {
      tags: ['English'],
      summary: '根据主题和所选日期流式生成英汉双语文章',
      body: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          selectedDates: {
            type: 'array',
            items: { type: 'string' },
          },
          length: {
            type: 'string',
            enum: ['short', 'medium', 'long'],
          },
          preferShiftedMeaning: { type: 'boolean' },
          preferPolysemy: { type: 'boolean' },
        },
        required: ['topic', 'selectedDates', 'length', 'preferShiftedMeaning', 'preferPolysemy'],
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
      const input = normalizeEnglishArticleGenerateInput(request.body)
      const selectedWords = listWordsByDates(input.selectedDates)

      if (selectedWords.length === 0) {
        throw new Error('所选日期下没有可用生词，请先记录生词再生成文章。')
      }

      reply.hijack()
      const response = reply.raw
      streamStarted = true
      streamingResponse = response

      response.writeHead(200, buildStreamResponseHeaders(
        runtimeMode,
        typeof request.headers.origin === 'string' ? request.headers.origin : undefined,
      ))

      await streamEnglishArticleByAi({
        topic: input.topic,
        selectedWords,
        length: input.length,
        preferShiftedMeaning: input.preferShiftedMeaning,
        preferPolysemy: input.preferPolysemy,
      }, (event) => {
        if (event.type === 'stage') {
          writeSseEvent(response, 'stage', {
            step: event.step,
            status: event.status,
            ...(typeof event.attempt === 'number' ? { attempt: event.attempt } : {}),
          })
          return
        }

        if (event.type === 'delta') {
          writeSseEvent(response, event.step === 'english' ? 'english-delta' : 'chinese-delta', {
            text: event.text,
          })
          return
        }

        if (event.type === 'done') {
          writeSseEvent(response, event.step === 'english' ? 'english-done' : 'chinese-done', {
            text: event.text,
            mode: event.mode,
            attempt: event.attempt,
          })
          return
        }

        writeSseEvent(response, 'final', {
          topic: input.topic,
          englishContent: event.englishContent,
          chineseContent: event.chineseContent,
          selectedWords,
          selectedDates: input.selectedDates,
          length: input.length,
          preferShiftedMeaning: input.preferShiftedMeaning,
          preferPolysemy: input.preferPolysemy,
          wordCount: event.wordCount,
        })
      })
      response.end()
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'english article generate stream failed',
      )

      if (streamStarted && streamingResponse) {
        writeSseEvent(streamingResponse, 'error', {
          message: error instanceof Error ? error.message : '生成文章失败。',
        })
        streamingResponse.end()
        return
      }

      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '生成文章失败。',
      }
    }
  })

  app.post('/articles', {
    schema: {
      tags: ['English'],
      summary: '收藏一篇文章',
      body: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          englishContent: { type: 'string' },
          chineseContent: { type: 'string' },
          selectedWords: {
            type: 'array',
            items: { type: 'string' },
          },
          selectedDates: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['topic', 'englishContent', 'chineseContent', 'selectedWords', 'selectedDates'],
      },
      response: {
        201: {
          type: 'object',
          properties: {
            item: englishArticleSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeEnglishArticleSaveInput(request.body)
      const item = createEnglishArticle(randomUUID(), input, new Date().toISOString())

      reply.code(201)

      return {
        item,
      }
    } catch (error) {
      request.log.error(
        {
          error,
          body: request.body,
        },
        'english article save failed',
      )
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '收藏文章失败。',
      }
    }
  })

  app.get('/articles', {
    schema: {
      tags: ['English'],
      summary: '获取已收藏文章列表',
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
              items: englishArticleSchema,
            },
            groups: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  items: {
                    type: 'array',
                    items: englishArticleSchema,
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
      return listEnglishArticles(normalizeEnglishArticleQuery(request.query))
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '读取文章集失败。',
      }
    }
  })

  app.get('/articles/:id', {
    schema: {
      tags: ['English'],
      summary: '获取单篇收藏文章详情',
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
            item: englishArticleSchema,
          },
          required: ['item'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const item = getEnglishArticleById(id)

    if (!item) {
      reply.code(404)

      return {
        message: '文章不存在。',
      }
    }

    return {
      item,
    }
  })

  app.delete('/articles/:id', {
    schema: {
      tags: ['English'],
      summary: '取消收藏一篇文章',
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

    if (!id || !getEnglishArticleById(id)) {
      reply.code(404)

      return {
        message: '文章不存在。',
      }
    }

    deleteEnglishArticle(id)

    return {
      ok: true,
    }
  })
}
