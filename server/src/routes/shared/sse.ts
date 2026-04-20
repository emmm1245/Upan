// 这个文件用于提供通用的 SSE 事件写入工具。
import type { Writable } from 'node:stream'

export function writeSseEvent(response: Writable, event: string, data: unknown) {
  response.write(`event: ${event}\n`)
  response.write(`data: ${JSON.stringify(data)}\n\n`)
}
