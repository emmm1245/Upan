// 这个文件用于统一处理前端业务接口的底层 SSE 读流和事件解析，不承载聊天协议或 @ai-sdk/vue 语义。
import { apiClient } from './client'

export type ParsedSseEvent = {
  name: string
  data: unknown
}

export async function openJsonSseStream(
  path: string,
  input: unknown,
  fallbackMessage: string,
  signal?: AbortSignal,
) {
  const response = await fetch(`${apiClient.defaults.baseURL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(input),
    signal,
  })

  if (!response.ok) {
    throw new Error(await getSseErrorMessage(response, fallbackMessage))
  }

  return response
}

export async function getSseErrorMessage(response: Response, fallbackMessage: string) {
  const error = await response.json().catch(() => null) as { message?: string } | null

  return error?.message || fallbackMessage
}

export async function readSseEvents(
  response: Response,
  onEvent: (event: ParsedSseEvent) => void | Promise<void>,
) {
  if (!response.body) {
    throw new Error('流式响应不可用。')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()

    if (done) {
      break
    }

    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''

    for (const chunk of chunks) {
      const event = parseSseEvent(chunk)

      if (!event) {
        continue
      }

      await onEvent(event)
    }
  }

  const lastEvent = parseSseEvent(buffer)

  if (lastEvent) {
    await onEvent(lastEvent)
  }
}

function parseSseEvent(chunk: string) {
  const lines = chunk
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean)

  let name = 'message'
  const dataLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('event:')) {
      name = line.slice('event:'.length).trim()
    }

    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trim())
    }
  }

  if (dataLines.length === 0) {
    return null
  }

  return {
    name,
    data: JSON.parse(dataLines.join('\n')) as unknown,
  }
}
