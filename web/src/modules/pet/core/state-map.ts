// 这个文件集中维护智能伙伴行为事件到动画状态的映射。
import type { PetRuntimeEvent } from './event-types'
import type { PetAnimationId } from './animation'

export function resolvePetAnimation(event: PetRuntimeEvent): PetAnimationId {
  if (event.animation) {
    return event.animation
  }

  switch (event.kind) {
    case 'attention':
      return 'waving'
    case 'success':
      return 'jumping'
    case 'failed':
      return 'failed'
    case 'waiting':
      return 'waiting'
    case 'running':
      return 'running'
    case 'review':
      return 'review'
    case 'message':
      return 'waving'
    case 'idle':
    default:
      return 'idle'
  }
}
