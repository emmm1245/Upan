// 这个文件用于封装用户自定义通用模块的前端接口请求。
import { apiClient } from './client'

export type GenericModuleRecord = {
  id: string
  name: string
  kind: 'generic'
  createdAt: string
  updatedAt: string
}

export type GenericTagRecord = {
  id: string
  moduleId: string
  name: string
  sort: number
  createdAt: string
}

export type GenericItemRecord = {
  id: string
  moduleId: string
  type: 'mistake' | 'point'
  contentMd: string
  answerMd: string
  source: 'manual'
  recordedAt: string
  tags: GenericTagRecord[]
  createdAt: string
  updatedAt: string
}

export type GenericItemListResult = {
  items: GenericItemRecord[]
  total: number
  page: number
  pageSize: number
}

export type GenericOverviewStats = {
  mistakeCount: number
  mistakeUpdatedAt: string
  pointCount: number
  pointUpdatedAt: string
  tagCount: number
  tagUpdatedAt: string
}

export async function fetchGenericModules() {
  const response = await apiClient.get<{ items: GenericModuleRecord[] }>('/generic-modules')

  return response.data.items
}

export async function createGenericModule(input: { name: string }) {
  const response = await apiClient.post<{ item: GenericModuleRecord }>('/generic-modules', input)

  return response.data.item
}

export async function updateGenericModule(moduleId: string, input: { name: string }) {
  const response = await apiClient.patch<{ item: GenericModuleRecord }>(`/generic-modules/${moduleId}`, input)

  return response.data.item
}

export async function deleteGenericModule(moduleId: string) {
  await apiClient.delete(`/generic-modules/${moduleId}`)
}

export async function fetchGenericOverviewStats(moduleId: string) {
  const response = await apiClient.get<GenericOverviewStats>(`/generic-modules/${moduleId}/overview`)

  return response.data
}

export async function fetchGenericTags(moduleId: string, keyword = '') {
  const response = await apiClient.get<{ items: GenericTagRecord[] }>(`/generic-modules/${moduleId}/tags`, {
    params: { keyword },
  })

  return response.data.items
}

export async function createGenericTag(moduleId: string, input: { name: string }) {
  const response = await apiClient.post<{ item: GenericTagRecord }>(`/generic-modules/${moduleId}/tags`, input)

  return response.data.item
}

export async function deleteGenericTag(moduleId: string, id: string) {
  await apiClient.delete(`/generic-modules/${moduleId}/tags/${id}`)
}

export async function createGenericMistake(moduleId: string, input: {
  contentMd: string
  answerMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}) {
  const response = await apiClient.post<{ item: GenericItemRecord }>(`/generic-modules/${moduleId}/mistakes`, input)

  return response.data.item
}

export async function createGenericPoint(moduleId: string, input: {
  contentMd: string
  recordedAt: string
  tagIds: string[]
  useAiTags: boolean
}) {
  const response = await apiClient.post<{ item: GenericItemRecord }>(`/generic-modules/${moduleId}/points`, input)

  return response.data.item
}

export async function previewGenericTagSuggestion(moduleId: string, input: {
  type: 'point' | 'mistake'
  contentMd: string
  answerMd?: string
}) {
  const response = await apiClient.post<{
    tagIds: string[]
    tagNames: string[]
    usedFallback: boolean
  }>(`/generic-modules/${moduleId}/tag-suggestions`, input)

  return response.data
}

export async function fetchGenericMistakes(moduleId: string, params: {
  keyword?: string
  tagIds?: string[]
  dateRangeStart?: string
  dateRangeEnd?: string
  page?: number
  pageSize?: number
} = {}) {
  const response = await apiClient.get<GenericItemListResult>(`/generic-modules/${moduleId}/mistakes`, {
    params: {
      keyword: params.keyword ?? '',
      tagIds: params.tagIds ?? [],
      dateRangeStart: params.dateRangeStart ?? '',
      dateRangeEnd: params.dateRangeEnd ?? '',
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
    },
    paramsSerializer: {
      indexes: null,
    },
  })

  return response.data
}

export async function fetchGenericPoints(moduleId: string, params: {
  keyword?: string
  tagIds?: string[]
  dateRangeStart?: string
  dateRangeEnd?: string
  page?: number
  pageSize?: number
} = {}) {
  const response = await apiClient.get<GenericItemListResult>(`/generic-modules/${moduleId}/points`, {
    params: {
      keyword: params.keyword ?? '',
      tagIds: params.tagIds ?? [],
      dateRangeStart: params.dateRangeStart ?? '',
      dateRangeEnd: params.dateRangeEnd ?? '',
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 10,
    },
    paramsSerializer: {
      indexes: null,
    },
  })

  return response.data
}

export async function updateGenericMistake(moduleId: string, id: string, input: {
  contentMd: string
  answerMd: string
  recordedAt: string
}) {
  const response = await apiClient.patch<{ item: GenericItemRecord }>(`/generic-modules/${moduleId}/mistakes/${id}`, input)

  return response.data.item
}

export async function updateGenericPoint(moduleId: string, id: string, input: {
  contentMd: string
  recordedAt: string
}) {
  const response = await apiClient.patch<{ item: GenericItemRecord }>(`/generic-modules/${moduleId}/points/${id}`, input)

  return response.data.item
}

export async function deleteGenericMistake(moduleId: string, id: string) {
  await apiClient.delete(`/generic-modules/${moduleId}/mistakes/${id}`)
}

export async function deleteGenericPoint(moduleId: string, id: string) {
  await apiClient.delete(`/generic-modules/${moduleId}/points/${id}`)
}
