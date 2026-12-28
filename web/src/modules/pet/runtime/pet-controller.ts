// 这个文件把智能伙伴行为事件转换成当前动画与气泡状态。
import { ref } from 'vue'

import type { PetAnimationId } from '../core/animation'
import type { PetRuntimeEvent } from '../core/event-types'
import { getPetEventPriority } from '../core/priority'
import { resolvePetAnimation } from '../core/state-map'

export type PetRuntimeSnapshot = {
  animation: PetAnimationId
  bubbleText: string
  bubbleTtlMs: number
}

const DEFAULT_ACTION_TTL_MS = 2600

export function createPetController() {
  const animation = ref<PetAnimationId>('idle')
  const bubbleText = ref('')
  const bubbleTtlMs = ref(0)
  let activePriority = 0
  let resetTimer: number | undefined
  let bubbleTimer: number | undefined

  function dispatch(event: PetRuntimeEvent) {
    const nextPriority = getPetEventPriority(event)

    if (nextPriority < activePriority) {
      return
    }

    activePriority = nextPriority
    animation.value = resolvePetAnimation(event)

    if (event.bubbleText) {
      showBubble(event.bubbleText, event.ttlMs)
    }

    window.clearTimeout(resetTimer)
    resetTimer = window.setTimeout(() => {
      activePriority = 0
      animation.value = 'idle'
    }, event.ttlMs ?? DEFAULT_ACTION_TTL_MS)
  }

  function showBubble(text: string, ttlMs = 4200) {
    bubbleText.value = text
    bubbleTtlMs.value = ttlMs
    window.clearTimeout(bubbleTimer)
    bubbleTimer = window.setTimeout(() => {
      bubbleText.value = ''
      bubbleTtlMs.value = 0
    }, ttlMs)
  }

  return {
    animation,
    bubbleText,
    bubbleTtlMs,
    dispatch,
  }
}
