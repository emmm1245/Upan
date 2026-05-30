// 这个文件用于启动独立后端入口，并将本地数据写入桌面端用户目录。
import path from 'node:path'
import os from 'node:os'

import { startServer } from './server'

process.env.NODE_ENV ??= 'development'

function resolveDesktopDataDir() {
  const appName = 'Upan'

  if (process.platform === 'win32') {
    const appDataDir = process.env.APPDATA?.trim()

    if (appDataDir) {
      return path.join(appDataDir, appName, 'data')
    }
  }

  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', appName, 'data')
  }

  const xdgDataHome = process.env.XDG_DATA_HOME?.trim()

  if (xdgDataHome) {
    return path.join(xdgDataHome, appName, 'data')
  }

  return path.join(os.homedir(), '.local', 'share', appName, 'data')
}

async function start() {
  const port = Number(process.env.PORT ?? 42713)
  const host = process.env.HOST ?? '127.0.0.1'
  const serverRoot = path.resolve(__dirname, '..')
  const dataDir = resolveDesktopDataDir()

  try {
    const server = await startServer({
      host,
      port,
      resourceDir: serverRoot,
      dataDir,
      runtimeMode: 'legacy-web',
    })
    server.app.log.info(`server data directory: ${dataDir}`)
    server.app.log.info(`server listening on http://${host}:${port}`)
  } catch (error) {
    console.error(error)
    process.exit(1)
  }
}

void start()
