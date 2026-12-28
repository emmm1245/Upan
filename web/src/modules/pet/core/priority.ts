// 这个文件用于定义智能伙伴多行为同时发生时的优先级。
import type { PetRuntimeEvent } from './event-types'

const KIND_PRIORITY: Record<PetRuntimeEvent['kind'], number> = {
  failed: 90,
  success: 80,
  running: 70,
  review: 60,
  waiting: 50,
  message: 40,
  attention: 30,
  idle: 0,
}

export function getPetEventPriority(event: PetRuntimeEvent) {
  return event.priority ?? KIND_PRIORITY[event.kind]
}
