// 这个文件用于维护 UAgent 定时任务相关的轻量 SSE 事件广播。
import type { UIMessageChunk } from 'ai'

type UAgentTaskEventPayload = {
  type: 'task-run-started' | 'task-run-finished'
  taskId: string
  sessionId: string
  runId: string
  runStatus?: 'running' | 'completed' | 'failed'
}
| {
  type: 'task-run-chunk'
  taskId: string
  sessionId: string
  runId: string
  chunk: UIMessageChunk
}

type UAgentTaskEventListener = (payload: UAgentTaskEventPayload) => void

const listeners = new Set<UAgentTaskEventListener>()

export function emitUAgentTaskEvent(payload: UAgentTaskEventPayload) {
  for (const listener of listeners) {
    listener(payload)
  }
}

export function subscribeUAgentTaskEvents(listener: UAgentTaskEventListener) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}
