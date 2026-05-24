// 这个文件用于管理全局显示偏好等本地设置。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { studyModules, type StudyModule } from '../config/modules'
import { readStorageValue, writeStorageValue } from '../utils/storage'

const STORAGE_KEY = 'upan:global-settings'
const LOCKED_MODULE_KEYS = new Set(['setting'])

type GlobalSettings = {
  hiddenModuleKeys: string[]
  moduleOrderKeys: string[]
  closeToMinimize: boolean
}

const defaultSettings: GlobalSettings = {
  hiddenModuleKeys: [],
  moduleOrderKeys: [],
  closeToMinimize: true,
}

export const useGlobalSettingsStore = defineStore('global-settings', () => {
  const settings = ref<GlobalSettings>(readSettings())

  const visibleModules = computed(() => orderModules(studyModules).filter((module) => isModuleVisible(module.key)))
  const configurableModules = computed(() => orderModules(studyModules))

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

  function setModuleOrder(moduleKeys: string[]) {
    settings.value = {
      ...settings.value,
      moduleOrderKeys: moduleKeys.filter(isKnownModuleOrderKey),
    }
    writeSettings(settings.value)
  }

  function setCloseToMinimize(enabled: boolean) {
    settings.value = {
      ...settings.value,
      closeToMinimize: enabled,
    }
    writeSettings(settings.value)
  }

  function orderModules<T extends { key: string }>(modules: T[]) {
    const orderIndex = new Map(settings.value.moduleOrderKeys.map((key, index) => [key, index]))

    return [...modules].sort((moduleA, moduleB) => {
      const indexA = orderIndex.get(moduleA.key)
      const indexB = orderIndex.get(moduleB.key)

      if (indexA === undefined && indexB === undefined) {
        return 0
      }

      if (indexA === undefined) {
        return 1
      }

      if (indexB === undefined) {
        return -1
      }

      return indexA - indexB
    })
  }

  return {
    settings,
    visibleModules,
    configurableModules,
    orderModules,
    isModuleVisible,
    setModuleVisible,
    setModuleOrder,
    setCloseToMinimize,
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
      moduleOrderKeys: Array.isArray(parsed.moduleOrderKeys)
        ? parsed.moduleOrderKeys.filter(isKnownModuleOrderKey)
        : defaultSettings.moduleOrderKeys,
      closeToMinimize: typeof parsed.closeToMinimize === 'boolean'
        ? parsed.closeToMinimize
        : defaultSettings.closeToMinimize,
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

function isKnownModuleOrderKey(moduleKey: unknown): moduleKey is StudyModule['key'] {
  return typeof moduleKey === 'string'
    && (studyModules.some((module) => module.key === moduleKey) || moduleKey.startsWith('generic:'))
}
