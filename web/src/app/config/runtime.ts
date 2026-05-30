// 这个文件用于统一读取前端运行时配置并生成接口地址。
export type UpanRuntimeConfig = {
  apiBaseUrl?: string
}

export function getRuntimeConfig(): UpanRuntimeConfig {
  if (typeof window === 'undefined') {
    return {}
  }

  const candidate = (window as typeof window & { __UPAN_RUNTIME__?: UpanRuntimeConfig }).__UPAN_RUNTIME__

  if (!candidate || typeof candidate !== 'object') {
    return {}
  }

  return candidate
}

export function getApiBaseUrl() {
  return getRuntimeConfig().apiBaseUrl || '/api'
}

export function getServerOrigin() {
  const baseUrl = getApiBaseUrl()

  if (/^https?:\/\//i.test(baseUrl)) {
    return baseUrl.replace(/\/api\/?$/, '/')
  }

  if (typeof window === 'undefined') {
    return 'http://127.0.0.1:42713/'
  }

  return new URL(baseUrl.replace(/^\//, '').replace(/\/api\/?$/, '/'), window.location.origin).toString()
}
