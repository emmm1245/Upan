// 这个文件用于维护 UAgent 运行相关的轻量 SSE 事件广播与流恢复缓存。
import type { UIMessageChunk } from 'ai'

type UAgentRunEventPayload = {
  type: 'uagent-run-started' | 'uagent-run-finished' | 'task-run-started' | 'task-run-finished'
  taskId?: string
  sessionId: string
  runId: string
  source?: 'chat' | 'task'
  runStatus?: 'running' | 'completed' | 'failed' | 'cancelled'
}

type UAgentRunEventListener = (payload: UAgentRunEventPayload) => void
type ActiveRunStream = {
  sessionId: string
  runId: string
  chunks: UIMessageChunk[]
  subscribers: Set<ReadableStreamDefaultController<UIMessageChunk>>
  closed: boolean
}

const listeners = new Set<UAgentRunEventListener>()
const activeStreamsBySessionId = new Map<string, ActiveRunStream>()
const activeStreamsByRunId = new Map<string, ActiveRunStream>()
const ACTIVE_STREAM_REPLAY_MAX_CHUNKS = 5000
const ACTIVE_STREAM_CLEANUP_DELAY_MS = 60_000

export function emitUAgentRunEvent(payload: UAgentRunEventPayload) {
  for (const listener of listeners) {
    listener(payload)
  }
}

export function subscribeUAgentRunEvents(listener: UAgentRunEventListener) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export function beginUAgentRunStream(sessionId: string, runId: string) {
  const previous = activeStreamsBySessionId.get(sessionId)

  if (previous) {
    closeUAgentRunStream(previous.runId)
  }

  const stream: ActiveRunStream = {
    sessionId,
    runId,
    chunks: [],
    subscribers: new Set(),
    closed: false,
  }

  activeStreamsBySessionId.set(sessionId, stream)
  activeStreamsByRunId.set(runId, stream)
}

export function appendUAgentRunStreamChunk(runId: string, chunk: UIMessageChunk) {
  const stream = activeStreamsByRunId.get(runId)

  if (!stream || stream.closed) {
    return
  }

  stream.chunks.push(chunk)

  if (stream.chunks.length > ACTIVE_STREAM_REPLAY_MAX_CHUNKS) {
    stream.chunks.shift()
  }

  for (const subscriber of stream.subscribers) {
    subscriber.enqueue(chunk)
  }
}

export function closeUAgentRunStream(runId: string) {
  const stream = activeStreamsByRunId.get(runId)

  if (!stream || stream.closed) {
    return
  }

  stream.closed = true

  for (const subscriber of stream.subscribers) {
    subscriber.close()
  }

  stream.subscribers.clear()
  setTimeout(() => {
    activeStreamsByRunId.delete(stream.runId)
    if (activeStreamsBySessionId.get(stream.sessionId) === stream) {
      activeStreamsBySessionId.delete(stream.sessionId)
    }
  }, ACTIVE_STREAM_CLEANUP_DELAY_MS)
}

export function openUAgentRunStream(sessionId: string) {
  const stream = activeStreamsBySessionId.get(sessionId)

  if (!stream) {
    return null
  }

  let currentController: ReadableStreamDefaultController<UIMessageChunk> | null = null

  return new ReadableStream<UIMessageChunk>({
    start(controller) {
      currentController = controller
      stream.subscribers.add(controller)

      for (const chunk of stream.chunks) {
        controller.enqueue(chunk)
      }

      if (stream.closed) {
        controller.close()
        stream.subscribers.delete(controller)
      }
    },
    cancel() {
      if (currentController) {
        stream.subscribers.delete(currentController)
        currentController = null
      }
    },
  })
}

export const emitUAgentTaskEvent = emitUAgentRunEvent
export const subscribeUAgentTaskEvents = subscribeUAgentRunEvents
export const beginUAgentTaskStream = beginUAgentRunStream
export const appendUAgentTaskStreamChunk = appendUAgentRunStreamChunk
export const closeUAgentTaskStream = closeUAgentRunStream
export const openUAgentTaskStream = openUAgentRunStream
