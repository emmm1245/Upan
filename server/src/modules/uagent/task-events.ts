// 这个文件用于维护 UAgent 定时任务相关的轻量 SSE 事件广播。
import type { UIMessageChunk } from 'ai'

type UAgentTaskEventPayload = {
  type: 'task-run-started' | 'task-run-finished'
  taskId: string
  sessionId: string
  runId: string
  runStatus?: 'running' | 'completed' | 'failed'
}

type UAgentTaskEventListener = (payload: UAgentTaskEventPayload) => void
type ActiveTaskStream = {
  sessionId: string
  runId: string
  chunks: UIMessageChunk[]
  subscribers: Set<ReadableStreamDefaultController<UIMessageChunk>>
  closed: boolean
}

const listeners = new Set<UAgentTaskEventListener>()
const activeStreamsBySessionId = new Map<string, ActiveTaskStream>()
const activeStreamsByRunId = new Map<string, ActiveTaskStream>()
const ACTIVE_STREAM_REPLAY_MAX_CHUNKS = 5000
const ACTIVE_STREAM_CLEANUP_DELAY_MS = 60_000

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

export function beginUAgentTaskStream(sessionId: string, runId: string) {
  const previous = activeStreamsBySessionId.get(sessionId)

  if (previous) {
    closeUAgentTaskStream(previous.runId)
  }

  const stream: ActiveTaskStream = {
    sessionId,
    runId,
    chunks: [],
    subscribers: new Set(),
    closed: false,
  }

  activeStreamsBySessionId.set(sessionId, stream)
  activeStreamsByRunId.set(runId, stream)
}

export function appendUAgentTaskStreamChunk(runId: string, chunk: UIMessageChunk) {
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

export function closeUAgentTaskStream(runId: string) {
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

export function openUAgentTaskStream(sessionId: string) {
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
