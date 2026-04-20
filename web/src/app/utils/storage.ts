// 这个文件用于统一调用 Electron 主进程的存储 API。
function getStorage() {
  if (typeof window === 'undefined') {
    return null
  }

  const desktop = window.upanDesktop

  if (!desktop?.isDesktop) {
    throw new Error('Storage API is only available in Electron environment')
  }

  return {
    get: (key: string) => desktop.storageGet(key),
    set: (key: string, value: string) => desktop.storageSet(key, value),
    remove: (key: string) => desktop.storageRemove(key),
  }
}

export function readStorageValue(key: string) {
  const storage = getStorage()
  return storage?.get(key) ?? null
}

export function writeStorageValue(key: string, value: string) {
  const storage = getStorage()
  storage?.set(key, value)
}

export function removeStorageValue(key: string) {
  const storage = getStorage()
  storage?.remove(key)
}

export function readBooleanPreference(key: string, fallback: boolean) {
  const rawValue = readStorageValue(key)

  if (rawValue === 'true') {
    return true
  }

  if (rawValue === 'false') {
    return false
  }

  return fallback
}

export function writeBooleanPreference(key: string, value: boolean) {
  writeStorageValue(key, String(value))
}
