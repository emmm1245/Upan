// 这个文件用于注册智能伙伴模块的资源导入、扫描和激活接口。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { MultipartFile } from '@fastify/multipart'

import { getRuntimePaths } from '../config/paths'
import { importPetZip } from '../modules/pet/import-service'
import { deletePetAsset, getActivePetId, getPetAssetById, listPetAssets, setActivePetId } from '../modules/pet/repository'

const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

const petAssetSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    displayName: { type: 'string' },
    description: { type: 'string' },
    spritesheetPath: { type: 'string' },
    assetUrl: { type: 'string' },
    directoryName: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'displayName', 'description', 'spritesheetPath', 'assetUrl', 'directoryName', 'createdAt', 'updatedAt'],
} as const

export const petRoutes: FastifyPluginAsync = async (app) => {
  app.get('/assets', {
    schema: {
      tags: ['Pet'],
      summary: '获取本地智能伙伴列表',
      response: {
        200: {
          type: 'object',
          properties: {
            items: { type: 'array', items: petAssetSchema },
            activePetId: { type: 'string' },
            assetsRootPath: { type: 'string' },
          },
          required: ['items', 'activePetId', 'assetsRootPath'],
        },
      },
    },
  }, async () => ({
    items: listPetAssets(),
    activePetId: getActivePetId(),
    assetsRootPath: getRuntimePaths().petAssetsDir,
  }))

  app.post('/assets/import-zip', {
    schema: {
      tags: ['Pet'],
      summary: '导入智能伙伴 zip 包',
      consumes: ['multipart/form-data'],
      response: {
        201: {
          type: 'object',
          properties: {
            item: petAssetSchema,
            activePetId: { type: 'string' },
          },
          required: ['item', 'activePetId'],
        },
        400: errorSchema,
      },
    },
  }, async (request, reply) => {
    const tempZipPath = path.join(os.tmpdir(), `upan-pet-${randomUUID()}.zip`)

    try {
      const file = await readZipFilePart(request)
      await pipeline(file.file, fs.createWriteStream(tempZipPath))
      const petId = await importPetZip(tempZipPath)
      const item = getPetAssetById(petId)

      if (!item) {
        throw new Error('智能伙伴导入后未能读取。')
      }

      setActivePetId(item.id)
      reply.code(201)

      return {
        item,
        activePetId: item.id,
      }
    } catch (error) {
      reply.code(400)
      return {
        message: error instanceof Error ? error.message : '导入智能伙伴失败。',
      }
    } finally {
      fs.rmSync(tempZipPath, { force: true })
    }
  })

  app.patch('/assets/:id/active', {
    schema: {
      tags: ['Pet'],
      summary: '设置当前智能伙伴',
      params: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: {
            item: petAssetSchema,
            activePetId: { type: 'string' },
          },
          required: ['item', 'activePetId'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')
    const item = id ? getPetAssetById(id) : null

    if (!item) {
      reply.code(404)
      return { message: '智能伙伴不存在。' }
    }

    setActivePetId(item.id)
    return {
      item,
      activePetId: item.id,
    }
  })

  app.delete('/assets/:id', {
    schema: {
      tags: ['Pet'],
      summary: '删除本地智能伙伴',
      params: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
      response: {
        200: {
          type: 'object',
          properties: { ok: { type: 'boolean' } },
          required: ['ok'],
        },
        404: errorSchema,
      },
    },
  }, async (request, reply) => {
    const id = String((request.params as { id?: string }).id ?? '')

    if (!deletePetAsset(id)) {
      reply.code(404)
      return { message: '智能伙伴不存在。' }
    }

    return { ok: true }
  })
}

async function readZipFilePart(request: FastifyRequest) {
  for await (const part of request.parts()) {
    if (part.type === 'file' && part.fieldname === 'file') {
      validateZipFile(part)
      return part
    }

    if (part.type === 'file') {
      part.file.resume()
    }
  }

  throw new Error('请选择智能伙伴 zip 包。')
}

function validateZipFile(file: MultipartFile) {
  const fileName = file.filename?.toLowerCase() ?? ''
  const mimeType = file.mimetype.toLowerCase()

  if (!fileName.endsWith('.zip') && !mimeType.includes('zip')) {
    throw new Error('只支持导入 zip 文件。')
  }
}
