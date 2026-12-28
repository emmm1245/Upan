// 等待本轮的用户回复或单次授权，停止和超时均撤销请求。
import { randomUUID } from 'node:crypto'

type Prompt = { title: string; detail: string; kind: 'question' | 'approval'; before?: string; pathGrant?: boolean }
type Interaction = Prompt & { id: string; sessionId: string; runId: string }
const pending = new Map<string, { request: Interaction; finish: (answer: string | null) => void }>()

export function pendingInteractions() {
  return Array.from(pending.values(), item => item.request)
}

export function answerInteraction(id: string, sessionId: string, answer: string | null) {
  const item = pending.get(id)
  if (!item || item.request.sessionId !== sessionId) throw new Error('请求已结束。')
  item.finish(answer)
}

export function ask(sessionId: string, runId: string, prompt: Prompt, signal: AbortSignal) {
  signal.throwIfAborted()
  const id = randomUUID()
  return new Promise<string>((resolve, reject) => {
    const cancel = () => finish(null)
    const timer = setTimeout(cancel, 5 * 60_000)
    function finish(answer: string | null) {
      pending.delete(id)
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      const extended = prompt.pathGrant && (answer === 'session' || answer === 'trusted')
      if (answer === null || (prompt.kind === 'approval' && answer !== 'yes' && !extended)) reject(new Error('用户拒绝或请求已过期，不得重试该操作。'))
      else resolve(answer)
    }
    pending.set(id, { request: { ...prompt, id, sessionId, runId }, finish })
    signal.addEventListener('abort', cancel, { once: true })
  })
}
