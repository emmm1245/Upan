// 这个文件用于聚合注册英语模块的各子域路由。
import type { FastifyPluginAsync } from 'fastify'

import type { RuntimeMode } from '../config/runtime-mode'
import { englishArticleRoutes } from './english/articles'
import { englishDictionaryReviewRoutes } from './english/dictionary-review'
import { englishMaimemoRoutes } from './english/maimemo'
import { englishWordRoutes } from './english/words'

export const englishRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const routeOptions = {
    runtimeMode: options.runtimeMode,
  }

  await app.register(englishDictionaryReviewRoutes, routeOptions)
  await app.register(englishMaimemoRoutes)
  await app.register(englishWordRoutes)
  await app.register(englishArticleRoutes, routeOptions)
}
