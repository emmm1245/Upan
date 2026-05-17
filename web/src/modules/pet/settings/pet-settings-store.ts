// 这个文件用于保存宠物模块的功能开关设置。
import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { readStorageValue, writeStorageValue } from '../../../app/utils/storage'

const STORAGE_KEY = 'upan:pet-settings'
const LEGACY_STORAGE_KEY = 'upan.pet.settings'

type StoredPetSettings = {
  desktopPetEnabled?: boolean
  hourlyReminderEnabled?: boolean
  uagentEnabled?: boolean
}

function readStoredSettings(): StoredPetSettings {
  const raw = readStorageValue(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY)

  if (!raw) {
    return {}
  }

  try {
    return JSON.parse(raw) as StoredPetSettings
  } catch {
    return {}
  }
}

export const usePetSettingsStore = defineStore('pet-settings', () => {
  const stored = readStoredSettings()
  const desktopPetEnabled = ref(stored.desktopPetEnabled ?? false)
  const hourlyReminderEnabled = ref(stored.hourlyReminderEnabled ?? false)
  const uagentEnabled = ref(stored.uagentEnabled ?? true)

  watch(
    [desktopPetEnabled, hourlyReminderEnabled, uagentEnabled],
    () => {
      writeStorageValue(
        STORAGE_KEY,
        JSON.stringify({
          desktopPetEnabled: desktopPetEnabled.value,
          hourlyReminderEnabled: hourlyReminderEnabled.value,
          uagentEnabled: uagentEnabled.value,
        }),
      )
    },
    { immediate: true },
  )

  return {
    desktopPetEnabled,
    hourlyReminderEnabled,
    uagentEnabled,
  }
})
