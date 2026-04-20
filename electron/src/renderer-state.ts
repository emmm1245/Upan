// 这个文件用于在 Electron 主进程中持久化前端界面状态键值对。
import fs from 'node:fs'
import path from 'node:path'

export type RendererStateStore = {
  get: (key: string) => string | null
  set: (key: string, value: string) => void
  remove: (key: string) => void
}

type RendererStateData = Record<string, string>

export function createRendererStateStore(userDataDir: string): RendererStateStore {
  const storeFile = path.join(userDataDir, 'renderer-state.json')
  let cache = readStoreFile(storeFile)

  return {
    get(key: string) {
      return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null
    },
    set(key: string, value: string) {
      cache[key] = value
      writeStoreFile(storeFile, cache)
    },
    remove(key: string) {
      if (!Object.prototype.hasOwnProperty.call(cache, key)) {
        return
      }

      delete cache[key]
      writeStoreFile(storeFile, cache)
    },
  }
}

function readStoreFile(storeFile: string): RendererStateData {
  try {
    if (!fs.existsSync(storeFile)) {
      return {}
    }

    const rawValue = fs.readFileSync(storeFile, 'utf-8')
    const parsed = JSON.parse(rawValue) as unknown

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] =>
        typeof entry[0] === 'string' && typeof entry[1] === 'string',
      ),
    )
  } catch {
    return {}
  }
}

function writeStoreFile(storeFile: string, data: RendererStateData) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true })
  fs.writeFileSync(storeFile, JSON.stringify(data, null, 2), 'utf-8')
}
