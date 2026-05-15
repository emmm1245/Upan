// 这个文件用于管理全局显示偏好等本地设置。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { studyModules, type StudyModule } from '../config/modules'
import { readStorageValue, writeStorageValue } from '../utils/storage'

const STORAGE_KEY = 'upan:global-settings'
const LOCKED_MODULE_KEYS = new Set(['setting'])

type GlobalSettings = {
  hiddenModuleKeys: string[]
}

const defaultSettings: GlobalSettings = {
  hiddenModuleKeys: [],
}

export const useGlobalSettingsStore = defineStore('global-settings', () => {
  const settings = ref<GlobalSettings>(readSettings())

  const visibleModules = computed(() => studyModules.filter((module) => isModuleVisible(module.key)))
  const configurableModules = computed(() => studyModules.filter((module) => !LOCKED_MODULE_KEYS.has(module.key)))

  function isModuleVisible(moduleKey: string) {
    return !settings.value.hiddenModuleKeys.includes(moduleKey)
  }

  function setModuleVisible(moduleKey: string, visible: boolean) {
    if (LOCKED_MODULE_KEYS.has(moduleKey)) {
      return
    }

    const hiddenKeys = new Set(settings.value.hiddenModuleKeys)

    if (visible) {
      hiddenKeys.delete(moduleKey)
    } else {
      hiddenKeys.add(moduleKey)
    }

    settings.value = {
      ...settings.value,
      hiddenModuleKeys: Array.from(hiddenKeys).filter(isKnownConfigurableModuleKey),
    }
    writeSettings(settings.value)
  }

  return {
    settings,
    visibleModules,
    configurableModules,
    isModuleVisible,
    setModuleVisible,
  }
})

function readSettings(): GlobalSettings {
  try {
    const rawValue = readStorageValue(STORAGE_KEY)
    const parsed = rawValue ? JSON.parse(rawValue) as Partial<GlobalSettings> : {}

    return {
      hiddenModuleKeys: Array.isArray(parsed.hiddenModuleKeys)
        ? parsed.hiddenModuleKeys.filter(isKnownConfigurableModuleKey)
        : defaultSettings.hiddenModuleKeys,
    }
  } catch {
    return { ...defaultSettings }
  }
}

function writeSettings(settings: GlobalSettings) {
  writeStorageValue(STORAGE_KEY, JSON.stringify(settings))
}

function isKnownConfigurableModuleKey(moduleKey: unknown): moduleKey is StudyModule['key'] {
  return typeof moduleKey === 'string'
    && !LOCKED_MODULE_KEYS.has(moduleKey)
    && (studyModules.some((module) => module.key === moduleKey) || moduleKey.startsWith('generic:'))
}
