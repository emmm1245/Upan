// 这个文件用于管理智能伙伴资源列表、激活智能伙伴和导入状态。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  activatePetAsset,
  deletePetAsset,
  fetchPetAssets,
  importPetZip,
  type PetAssetRecord,
} from '../api/pet'

export const usePetStore = defineStore('pet', () => {
  const items = ref<PetAssetRecord[]>([])
  const activePetId = ref('')
  const assetsRootPath = ref('')
  const loading = ref(false)
  const importing = ref(false)

  const activePet = computed(() =>
    items.value.find((item) => item.id === activePetId.value) ?? items.value[0] ?? null,
  )

  async function refresh() {
    loading.value = true

    try {
      const result = await fetchPetAssets()
      items.value = result.items
      activePetId.value = result.activePetId
      assetsRootPath.value = result.assetsRootPath
    } finally {
      loading.value = false
    }
  }

  async function importZip(file: File) {
    importing.value = true

    try {
      const result = await importPetZip(file)
      await refresh()
      activePetId.value = result.activePetId
      return result.item
    } finally {
      importing.value = false
    }
  }

  async function activate(id: string) {
    const result = await activatePetAsset(id)
    activePetId.value = result.activePetId
    items.value = items.value.map((item) => (item.id === result.item.id ? result.item : item))
  }

  async function remove(id: string) {
    await deletePetAsset(id)
    items.value = items.value.filter((item) => item.id !== id)

    if (activePetId.value === id) {
      activePetId.value = ''
    }
  }

  return {
    items,
    activePetId,
    activePet,
    assetsRootPath,
    loading,
    importing,
    refresh,
    importZip,
    activate,
    remove,
  }
})
