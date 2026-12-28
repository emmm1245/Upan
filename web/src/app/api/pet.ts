// 这个文件用于封装智能伙伴模块的前端接口请求。
import { getServerOrigin } from '../config/runtime'
import { apiClient } from './client'

export type PetAssetRecord = {
  id: string
  displayName: string
  description: string
  spritesheetPath: string
  assetUrl: string
  directoryName: string
  createdAt: string
  updatedAt: string
}

export type PetAssetsResponse = {
  items: PetAssetRecord[]
  activePetId: string
  assetsRootPath: string
}

export async function fetchPetAssets() {
  const response = await apiClient.get<PetAssetsResponse>('/pet/assets')

  return {
    ...response.data,
    items: response.data.items.map(normalizePetAsset),
  }
}

export async function importPetZip(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await apiClient.post<{ item: PetAssetRecord; activePetId: string }>('/pet/assets/import-zip', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })

  return {
    ...response.data,
    item: normalizePetAsset(response.data.item),
  }
}

export async function activatePetAsset(id: string) {
  const response = await apiClient.patch<{ item: PetAssetRecord; activePetId: string }>(`/pet/assets/${id}/active`)

  return {
    ...response.data,
    item: normalizePetAsset(response.data.item),
  }
}

export async function deletePetAsset(id: string) {
  await apiClient.delete(`/pet/assets/${id}`)
}

function normalizePetAsset(item: PetAssetRecord): PetAssetRecord {
  return {
    ...item,
    assetUrl: toServerAssetUrl(item.assetUrl),
  }
}

function toServerAssetUrl(url: string) {
  if (/^https?:\/\//i.test(url)) {
    return url
  }

  return new URL(url.replace(/^\//, ''), getServerOrigin()).toString()
}
