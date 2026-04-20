// 这个文件用于聚合注册数学模块的各子域路由。
import type { FastifyPluginAsync } from 'fastify'

import type { RuntimeMode } from '../config/runtime-mode'
import { mathCatalogRoutes } from './math/catalog'
import { mathPracticeRoutes } from './math/practice'
import { mathSolverRoutes } from './math/solver'

export const mathRoutes: FastifyPluginAsync<{ runtimeMode: RuntimeMode }> = async (app, options) => {
  const routeOptions = {
    runtimeMode: options.runtimeMode,
  }

  await app.register(mathSolverRoutes, routeOptions)
  await app.register(mathCatalogRoutes)
  await app.register(mathPracticeRoutes, routeOptions)
}
