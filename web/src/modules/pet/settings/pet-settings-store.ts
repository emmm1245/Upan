// 这个文件用于保存宠物模块的功能开关设置。
import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

const STORAGE_KEY = 'upan.pet.settings'

type StoredPetSettings = {
  hourlyReminderEnabled?: boolean
}

function readStoredSettings(): StoredPetSettings {
  const raw = window.localStorage.getItem(STORAGE_KEY)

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
  const hourlyReminderEnabled = ref(stored.hourlyReminderEnabled ?? false)

  watch(
    hourlyReminderEnabled,
    () => {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          hourlyReminderEnabled: hourlyReminderEnabled.value,
        }),
      )
    },
    { immediate: true },
  )

  return {
    hourlyReminderEnabled,
  }
})
