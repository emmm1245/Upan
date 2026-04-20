// 这个文件用于管理前端骨架阶段的界面状态。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  findModuleByPath,
  findTabByKey,
  getDefaultTabKey,
  type StudyModule,
} from '../config/modules'
import { readBooleanPreference, writeBooleanPreference } from '../utils/storage'

const DARK_MODE_STORAGE_KEY = 'upan:dark-mode'

function getDarkModeFallback() {
  if (typeof window === 'undefined') {
    return false
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export const useUiStore = defineStore('ui', () => {
  const activeModulePath = ref('')
  const activeTabKey = ref('')
  const isDarkMode = ref(readBooleanPreference(DARK_MODE_STORAGE_KEY, getDarkModeFallback()))
  const pendingDesktopAction = ref('')

  const activeModule = computed<StudyModule | undefined>(() => findModuleByPath(activeModulePath.value))

  const activeTab = computed(() =>
    findTabByKey(activeModule.value, activeTabKey.value) ??
    findTabByKey(activeModule.value, getDefaultTabKey(activeModule.value)),
  )

  function syncByRoute(path: string, tabKey: string | null) {
    activeModulePath.value = path
    activeTabKey.value = tabKey ?? getDefaultTabKey(findModuleByPath(path))
  }

  function setActiveModule(path: string) {
    activeModulePath.value = path
  }

  function setActiveTab(tabKey: string) {
    activeTabKey.value = tabKey
  }

  function setDarkMode(value: boolean) {
    isDarkMode.value = value
    writeBooleanPreference(DARK_MODE_STORAGE_KEY, value)
  }

  function toggleDarkMode() {
    setDarkMode(!isDarkMode.value)
  }

  function setPendingDesktopAction(value: string) {
    pendingDesktopAction.value = value
  }

  return {
    activeModulePath,
    activeTabKey,
    activeModule,
    activeTab,
    isDarkMode,
    pendingDesktopAction,
    syncByRoute,
    setActiveModule,
    setActiveTab,
    setDarkMode,
    setPendingDesktopAction,
    toggleDarkMode,
  }
})
