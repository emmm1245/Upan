// 这个文件定义未来所有模块向智能伙伴模块发送行为事件的统一结构。
import type { PetAnimationId } from './animation'

export type PetEventSource =
  | 'pet'
  | 'uagent'
  | 'pomodoro'
  | 'english-word'
  | 'reader-assistant'

export type PetEventKind =
  | 'idle'
  | 'attention'
  | 'success'
  | 'failed'
  | 'waiting'
  | 'running'
  | 'review'
  | 'message'

export type PetRuntimeEvent = {
  source: PetEventSource
  kind: PetEventKind
  animation?: PetAnimationId
  bubbleText?: string
  ttlMs?: number
  priority?: number
}
