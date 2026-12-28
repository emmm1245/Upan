// 这个文件用于保存智能伙伴模块的功能开关设置。
import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { readStorageValue, writeStorageValue } from '../../../app/utils/storage'

const STORAGE_KEY = 'upan:pet-settings'
const LEGACY_STORAGE_KEY = 'upan.pet.settings'

export type PetHighFrequencyWordReminderFrequency = 'low' | 'medium' | 'high' | 'extreme'

type StoredPetSettings = {
  desktopPetEnabled?: boolean
  hourlyReminderEnabled?: boolean
  highFrequencyWordReminderEnabled?: boolean
  highFrequencyWordReminderFrequency?: PetHighFrequencyWordReminderFrequency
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

function normalizeHighFrequencyWordReminderFrequency(value: StoredPetSettings['highFrequencyWordReminderFrequency']) {
  if (value === 'low' || value === 'medium' || value === 'high' || value === 'extreme') {
    return value
  }

  return 'medium'
}

export const usePetSettingsStore = defineStore('pet-settings', () => {
  const stored = readStoredSettings()
  const desktopPetEnabled = ref(stored.desktopPetEnabled ?? false)
  const hourlyReminderEnabled = ref(stored.hourlyReminderEnabled ?? false)
  const highFrequencyWordReminderEnabled = ref(stored.highFrequencyWordReminderEnabled ?? false)
  const highFrequencyWordReminderFrequency = ref<PetHighFrequencyWordReminderFrequency>(
    normalizeHighFrequencyWordReminderFrequency(stored.highFrequencyWordReminderFrequency),
  )
  const uagentEnabled = ref(stored.uagentEnabled ?? true)

  watch(
    [
      desktopPetEnabled,
      hourlyReminderEnabled,
      highFrequencyWordReminderEnabled,
      highFrequencyWordReminderFrequency,
      uagentEnabled,
    ],
    () => {
      writeStorageValue(
        STORAGE_KEY,
        JSON.stringify({
          desktopPetEnabled: desktopPetEnabled.value,
          hourlyReminderEnabled: hourlyReminderEnabled.value,
          highFrequencyWordReminderEnabled: highFrequencyWordReminderEnabled.value,
          highFrequencyWordReminderFrequency: highFrequencyWordReminderFrequency.value,
          uagentEnabled: uagentEnabled.value,
        }),
      )
    },
    { immediate: true },
  )

  return {
    desktopPetEnabled,
    hourlyReminderEnabled,
    highFrequencyWordReminderEnabled,
    highFrequencyWordReminderFrequency,
    uagentEnabled,
  }
})
