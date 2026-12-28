// 这个文件提供智能伙伴模块内部统一的行为事件入口。
import type { PetRuntimeEvent } from '../core/event-types'

type PetEventListener = (event: PetRuntimeEvent) => void

const listeners = new Set<PetEventListener>()

export function emitPetEvent(event: PetRuntimeEvent) {
  listeners.forEach((listener) => listener(event))
}

export function onPetEvent(listener: PetEventListener) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}
