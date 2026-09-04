// 这个文件用于注册墨墨背单词同步状态与当日生词读取接口。
import type { FastifyPluginAsync } from 'fastify'

import { fetchMaimemoTodayWords, hasMaimemoToken } from '../../modules/english/maimemo'
import { errorSchema } from './schemas'

export const englishMaimemoRoutes: FastifyPluginAsync = async (app) => {
  app.get('/maimemo/status', {
    schema: {
      tags: ['English'],
      summary: '获取墨墨背单词同步配置状态',
      response: {
        200: {
          type: 'object',
          properties: {
            tokenConfigured: { type: 'boolean' },
          },
          required: ['tokenConfigured'],
        },
      },
    },
  }, async () => ({
    tokenConfigured: hasMaimemoToken(),
  }))

  app.post('/maimemo/today-words', {
    schema: {
      tags: ['English'],
      summary: '获取墨墨当日模糊和忘记词',
      response: {
        200: {
          type: 'object',
          properties: {
            words: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['words'],
        },
        400: errorSchema,
        401: errorSchema,
        502: errorSchema,
      },
    },
  }, async (_request, reply) => {
    try {
      return {
        words: await fetchMaimemoTodayWords(),
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取墨墨当日生词失败。'

      if (message.includes('Token 无效') || message.includes('Token，请')) {
        reply.code(401)
      } else {
        reply.code(502)
      }

      return { message }
    }
  })
}
