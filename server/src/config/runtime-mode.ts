// 这个文件用于统一定义本地服务在 Electron 内嵌模式与旧式 Web 调试模式下的运行策略。
export type RuntimeMode = 'embedded' | 'legacy-web'

export function isEmbeddedRuntimeMode(mode: RuntimeMode) {
  return mode === 'embedded'
}

export function buildStreamResponseHeaders(mode: RuntimeMode, requestOrigin?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  }

  if (!isEmbeddedRuntimeMode(mode)) {
    headers['Access-Control-Allow-Origin'] = requestOrigin || '*'
    headers.Vary = 'Origin'
  }

  return headers
}
