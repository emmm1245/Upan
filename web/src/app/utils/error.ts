// 这个文件用于统一提取接口请求和运行时错误的提示文案。
export function getErrorMessage(error: unknown, fallback: string) {
  const axiosError = error as { response?: { data?: { message?: string } } }
  const message = axiosError?.response?.data?.message
  
  if (typeof message === 'string' && message) {
    return message
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}
