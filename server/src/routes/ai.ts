// 这个文件用于注册 AI 模块的接口骨架。
import type { FastifyPluginAsync } from 'fastify'
import { randomUUID } from 'node:crypto'

import {
  countBindingsByTemplateId,
  createAiTemplate,
  deleteAiTemplate,
  getAiTemplateById,
  hasAiApiBindingDefinition,
  hasAiFeatureDefinition,
  listAiApiBindings,
  listAiFeatures,
  listAiTemplates,
  saveAiApiBinding,
  saveAiFeatureBinding,
  updateAiTemplate,
} from '../modules/ai/repository'
import { testAiTemplateConnectionBySdk, testAiTemplateStructuredOutputsBySdk } from '../modules/ai/generate'
import { normalizeAiApiBindingInput, normalizeFeatureBindingInput, normalizeTemplateInput } from '../modules/ai/validation'
import {
  createAiMcpServer,
  deleteAiMcpServer,
  getAiMcpServerById,
  listAiMcpServers,
  updateAiMcpServer,
} from '../modules/mcp/repository'
import { testAiMcpServerConnection } from '../modules/mcp/service'
import { normalizeAiMcpServerInput } from '../modules/mcp/validation'

const templateSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    providerType: { type: 'string', enum: ['deepseek', 'volcengine', 'siliconflow', 'modelscope', 'openai-compatible'] },
    name: { type: 'string' },
    baseUrl: { type: 'string' },
    apiKey: { type: 'string' },
    models: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          supportsStructuredOutputs: { type: 'boolean' },
          visionOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          reasoningOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          toolCallingOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          manualSupportsEmbedding: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
          manualSupportsRerank: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
          manualContextWindowTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
          manualMaxOutputTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
          supportsVision: { type: 'boolean' },
          supportsReasoning: { type: 'boolean' },
          supportsToolCalling: { type: 'boolean' },
          supportsEmbedding: { type: 'boolean' },
          supportsRerank: { type: 'boolean' },
          contextWindowTokens: { type: 'integer' },
          maxOutputTokens: { type: 'integer' },
        },
        required: [
          'id',
          'supportsStructuredOutputs',
          'visionOverride',
          'reasoningOverride',
          'toolCallingOverride',
          'manualSupportsEmbedding',
          'manualSupportsRerank',
          'manualContextWindowTokens',
          'manualMaxOutputTokens',
          'supportsVision',
          'supportsReasoning',
          'supportsToolCalling',
          'supportsEmbedding',
          'supportsRerank',
          'contextWindowTokens',
          'maxOutputTokens',
        ],
      },
    },
    defaultModel: { type: 'string' },
    stream: { type: 'boolean' },
    isPreset: { type: 'boolean' },
  },
  required: ['id', 'providerType', 'name', 'baseUrl', 'apiKey', 'models', 'defaultModel', 'stream', 'isPreset'],
} as const

const templateInputSchema = {
  type: 'object',
  properties: {
    providerType: { type: 'string', enum: ['deepseek', 'volcengine', 'siliconflow', 'modelscope', 'openai-compatible'] },
    name: { type: 'string' },
    baseUrl: { type: 'string' },
    apiKey: { type: 'string' },
    models: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          supportsStructuredOutputs: { type: 'boolean' },
          visionOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          reasoningOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          toolCallingOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
          manualSupportsEmbedding: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
          manualSupportsRerank: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
          manualContextWindowTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
          manualMaxOutputTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        },
        required: ['id', 'supportsStructuredOutputs'],
      },
    },
    defaultModel: { type: 'string' },
    stream: { type: 'boolean' },
  },
  required: ['providerType', 'name', 'baseUrl', 'apiKey', 'models', 'defaultModel', 'stream'],
} as const

const apiBindingSchema = {
  type: 'object',
  properties: {
    key: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    apiKey: { type: 'string' },
  },
  required: ['key', 'name', 'description', 'apiKey'],
} as const

const apiBindingInputSchema = {
  type: 'object',
  properties: {
    apiKey: { type: 'string' },
  },
  required: ['apiKey'],
} as const

const mcpRemoteConfigSchema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['http', 'sse'] },
    url: { type: 'string' },
    headers: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
  },
  required: ['type', 'url', 'headers'],
} as const

const mcpStdioConfigSchema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['stdio'] },
    command: { type: 'string' },
    args: {
      type: 'array',
      items: { type: 'string' },
    },
    env: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
  },
  required: ['type', 'command', 'args', 'env'],
} as const

const mcpConfigSchema = {
  anyOf: [mcpRemoteConfigSchema, mcpStdioConfigSchema],
} as const

const mcpServerSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    enabled: { type: 'boolean' },
    allowedTools: {
      type: 'array',
      items: { type: 'string' },
    },
    discoveredTools: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['name', 'description'],
      },
    },
    rawConfigText: { type: 'string' },
    config: mcpConfigSchema,
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'name', 'description', 'enabled', 'allowedTools', 'discoveredTools', 'rawConfigText', 'config', 'createdAt', 'updatedAt'],
} as const

const mcpServerInputSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    enabled: { type: 'boolean' },
    allowedTools: {
      type: 'array',
      items: { type: 'string' },
    },
    discoveredTools: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['name', 'description'],
      },
    },
    rawConfigText: { type: 'string' },
    config: mcpConfigSchema,
  },
  required: ['name', 'enabled', 'allowedTools', 'discoveredTools', 'rawConfigText', 'config'],
} as const

const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

const featureBindingSchema = {
  type: 'object',
  properties: {
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    model: { type: 'string' },
    temperature: { type: 'number' },
    timeoutMs: { type: 'integer' },
  },
  required: ['featureKey', 'templateId', 'model', 'temperature', 'timeoutMs'],
} as const

const featureItemSchema = {
  type: 'object',
  properties: {
    key: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    binding: {
      anyOf: [featureBindingSchema, { type: 'null' }],
    },
  },
  required: ['key', 'name', 'description', 'binding'],
} as const

const featureBindingInputSchema = {
  type: 'object',
  properties: {
    templateId: { type: 'string' },
    model: { type: 'string' },
    temperature: { type: 'number', default: 0.7 },
    timeoutMs: { type: 'integer', default: 30000 },
  },
  required: ['templateId', 'model', 'temperature', 'timeoutMs'],
} as const

export const aiRoutes: FastifyPluginAsync = async (app) => {
  app.get('/templates', {
    schema: {
      tags: ['AI'],
      summary: '获取模板列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: templateSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listAiTemplates(),
  }))

  app.get('/api-bindings', {
    schema: {
      tags: ['AI'],
      summary: '获取其他 API 绑定列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: apiBindingSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listAiApiBindings(),
  }))

  app.put('/api-bindings/:bindingKey', {
    schema: {
      tags: ['AI'],
      summary: '保存某个其他 API 绑定',
      params: {
        type: 'object',
        properties: {
          bindingKey: { type: 'string' },
        },
        required: ['bindingKey'],
      },
      body: apiBindingInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            item: apiBindingSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const bindingKey = String((request.params as { bindingKey?: string }).bindingKey ?? '')

    if (!hasAiApiBindingDefinition(bindingKey)) {
      reply.code(404)

      return {
        message: 'API 绑定项不存在。',
      }
    }

    try {
      const input = normalizeAiApiBindingInput(request.body)
      const item = saveAiApiBinding(bindingKey, input.apiKey)

      if (!item) {
        reply.code(404)

        return {
          message: 'API 绑定项不存在。',
        }
      }

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '保存 API 绑定失败。',
      }
    }
  })

  app.post('/templates', {
    schema: {
      tags: ['AI'],
      summary: '创建模板',
      body: templateInputSchema,
      response: {
        201: {
          type: 'object',
          properties: {
            item: templateSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeTemplateInput(request.body)

      if (input.providerType !== 'openai-compatible') {
        reply.code(400)

        return {
          message: '预设供应商不能新建，请直接编辑对应配置。',
        }
      }

      const template = createAiTemplate(randomUUID(), input)
      reply.code(201)

      return {
        item: template,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建模板失败。',
      }
    }
  })

  app.put('/templates/:id', {
    schema: {
      tags: ['AI'],
      summary: '更新模板',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: templateInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            item: templateSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const templateId = String((request.params as { id?: string }).id ?? '')

    if (!templateId) {
      reply.code(400)

      return { message: '模板 id 无效。' }
    }

    try {
      const existing = getAiTemplateById(templateId)

      if (!existing) {
        reply.code(404)

        return {
          message: '模板不存在。',
        }
      }

      const input = normalizeTemplateInput(request.body)

      if (existing.providerType !== input.providerType) {
        reply.code(400)

        return {
          message: '不能修改供应商类型，请在当前供应商内编辑。',
        }
      }

      const template = updateAiTemplate(templateId, input)

      if (!template) {
        reply.code(404)

        return {
          message: '模板不存在。',
        }
      }

      return {
        item: template,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新模板失败。',
      }
    }
  })

  app.delete('/templates/:id', {
    schema: {
      tags: ['AI'],
      summary: '删除模板',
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
        400: errorSchema,
        404: errorSchema,
        409: errorSchema,
      },
    },
  }, async (request, reply) => {
    const templateId = String((request.params as { id?: string }).id ?? '')

    if (!templateId) {
      reply.code(400)

      return { message: '模板 id 无效。' }
    }

    const template = getAiTemplateById(templateId)

    if (!template) {
      reply.code(404)

      return {
        message: '模板不存在。',
      }
    }

    if (template.isPreset) {
      reply.code(400)

      return {
        message: '预设供应商不能删除。',
      }
    }

    if (countBindingsByTemplateId(templateId) > 0) {
      reply.code(409)

      return {
        message: '该模板正在被功能使用，请先修改绑定。',
      }
    }

    deleteAiTemplate(templateId)

    return {
      ok: true,
    }
  })

  app.post('/templates/test', {
    schema: {
      tags: ['AI'],
      summary: '测试模板连接',
      body: templateInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            message: { type: 'string' },
            preview: { type: 'string' },
          },
          required: ['ok', 'message'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const result = await testAiTemplateConnectionBySdk(normalizeTemplateInput(request.body))

      return result
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '测试连接失败。',
      }
    }
  })

  app.post('/templates/test-structured', {
    schema: {
      tags: ['AI'],
      summary: '检测模板是否支持 Schema 级 JSON',
      body: templateInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            message: { type: 'string' },
            preview: { type: 'string' },
          },
          required: ['ok', 'message'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const result = await testAiTemplateStructuredOutputsBySdk(normalizeTemplateInput(request.body))

      return result
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : 'Schema 级 JSON 能力检测失败。',
      }
    }
  })

  app.get('/mcp-servers', {
    schema: {
      tags: ['AI'],
      summary: '获取 MCP 服务配置列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: mcpServerSchema,
            },
          },
          required: ['items'],
        },
      },
    },
  }, async () => ({
    items: listAiMcpServers(),
  }))

  app.post('/mcp-servers', {
    schema: {
      tags: ['AI'],
      summary: '创建 MCP 服务配置',
      body: mcpServerInputSchema,
      response: {
        201: {
          type: 'object',
          properties: {
            item: mcpServerSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeAiMcpServerInput(request.body)
      const now = new Date().toISOString()
      const item = createAiMcpServer({
        id: randomUUID(),
        ...input,
        createdAt: now,
        updatedAt: now,
      })

      reply.code(201)
      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '创建 MCP 服务失败。',
      }
    }
  })

  app.put('/mcp-servers/:id', {
    schema: {
      tags: ['AI'],
      summary: '更新 MCP 服务配置',
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: mcpServerInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            item: mcpServerSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    if (!id || !getAiMcpServerById(id)) {
      reply.code(404)

      return {
        message: 'MCP 服务不存在。',
      }
    }

    try {
      const input = normalizeAiMcpServerInput(request.body)
      const item = updateAiMcpServer(id, {
        ...input,
        updatedAt: new Date().toISOString(),
      })

      if (!item) {
        reply.code(404)

        return {
          message: 'MCP 服务不存在。',
        }
      }

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '更新 MCP 服务失败。',
      }
    }
  })

  app.delete('/mcp-servers/:id', {
    schema: {
      tags: ['AI'],
      summary: '删除 MCP 服务配置',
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

    if (!id || !deleteAiMcpServer(id)) {
      reply.code(404)

      return {
        message: 'MCP 服务不存在。',
      }
    }

    return {
      ok: true,
    }
  })

  app.post('/mcp-servers/test', {
    schema: {
      tags: ['AI'],
      summary: '测试 MCP 服务连接',
      body: mcpServerInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            message: { type: 'string' },
            tools: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  description: { type: 'string' },
                },
                required: ['name', 'description'],
              },
            },
            serverInfo: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                version: { type: 'string' },
                title: { type: 'string' },
              },
              required: ['name', 'version'],
            },
          },
          required: ['ok', 'message', 'tools'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    try {
      const input = normalizeAiMcpServerInput(request.body)
      const result = await testAiMcpServerConnection(input.config)

      return result
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '测试 MCP 服务失败。',
      }
    }
  })

  app.get('/features', {
    schema: {
      tags: ['AI'],
      summary: '获取功能绑定页所需数据',
      response: {
        200: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: featureItemSchema,
            },
            templates: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  providerType: { type: 'string', enum: ['deepseek', 'volcengine', 'siliconflow', 'modelscope', 'openai-compatible'] },
                  name: { type: 'string' },
                  models: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        supportsStructuredOutputs: { type: 'boolean' },
                        visionOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
                        reasoningOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
                        toolCallingOverride: { type: 'string', enum: ['auto', 'enabled', 'disabled'] },
                        manualSupportsEmbedding: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
                        manualSupportsRerank: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
                        manualContextWindowTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
                        manualMaxOutputTokens: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
                        supportsVision: { type: 'boolean' },
                        supportsReasoning: { type: 'boolean' },
                        supportsToolCalling: { type: 'boolean' },
                        supportsEmbedding: { type: 'boolean' },
                        supportsRerank: { type: 'boolean' },
                        contextWindowTokens: { type: 'integer' },
                        maxOutputTokens: { type: 'integer' },
                      },
                      required: [
                        'id',
                        'supportsStructuredOutputs',
                        'visionOverride',
                        'reasoningOverride',
                        'toolCallingOverride',
                        'manualSupportsEmbedding',
                        'manualSupportsRerank',
                        'manualContextWindowTokens',
                        'manualMaxOutputTokens',
                        'supportsVision',
                        'supportsReasoning',
                        'supportsToolCalling',
                        'supportsEmbedding',
                        'supportsRerank',
                        'contextWindowTokens',
                        'maxOutputTokens',
                      ],
                    },
                  },
                  defaultModel: { type: 'string' },
                },
                required: ['id', 'providerType', 'name', 'models', 'defaultModel'],
              },
            },
          },
          required: ['items', 'templates'],
        },
      },
    },
  }, async () => ({
    items: listAiFeatures(),
    templates: listAiTemplates().map((template) => ({
      id: template.id,
      providerType: template.providerType,
      name: template.name,
      models: template.models,
      defaultModel: template.defaultModel,
    })),
  }))

  app.put('/features/:featureKey', {
    schema: {
      tags: ['AI'],
      summary: '保存某个功能的绑定',
      params: {
        type: 'object',
        properties: {
          featureKey: { type: 'string' },
        },
        required: ['featureKey'],
      },
      body: featureBindingInputSchema,
      response: {
        200: {
          type: 'object',
          properties: {
            item: featureItemSchema,
          },
          required: ['item'],
        },
        400: errorSchema,
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const featureKey = String((request.params as { featureKey?: string }).featureKey ?? '')

    if (!hasAiFeatureDefinition(featureKey)) {
      reply.code(404)

      return {
        message: '功能不存在。',
      }
    }

    try {
      const input = normalizeFeatureBindingInput(request.body)
      const template = getAiTemplateById(input.templateId)

      if (!template) {
        reply.code(404)

        return {
          message: '选择的模板不存在。',
        }
      }

      if (!template.models.some((model) => model.id === input.model)) {
        reply.code(400)

        return {
          message: '选择的模型不在当前模板的模型列表中。',
        }
      }

      const item = saveAiFeatureBinding(featureKey, input)

      return {
        item,
      }
    } catch (error) {
      reply.code(400)

      return {
        message: error instanceof Error ? error.message : '保存功能绑定失败。',
      }
    }
  })
}
