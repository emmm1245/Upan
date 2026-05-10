// 这个文件用于把真实流式文本平滑转换为前端可见的打字机文本。
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

const FRAME_INTERVAL_MS = 24

export function useTypewriterText(source: Ref<string>, streaming: Ref<boolean>) {
  const displayText = ref(source.value)
  let frameId: number | null = null
  let lastFrameTime = 0

  const renderedText = computed(() => streaming.value ? displayText.value : source.value)

  watch(
    [source, streaming],
    ([content, isStreaming]) => {
      if (!isStreaming || prefersReducedMotion()) {
        stopFrame()
        displayText.value = content
        return
      }

      if (!content.startsWith(displayText.value)) {
        displayText.value = ''
      }

      scheduleFrame()
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    stopFrame()
  })

  function scheduleFrame() {
    if (frameId !== null) {
      return
    }

    frameId = window.requestAnimationFrame(flushFrame)
  }

  function flushFrame(timestamp: number) {
    frameId = null

    if (!streaming.value) {
      displayText.value = source.value
      return
    }

    if (timestamp - lastFrameTime < FRAME_INTERVAL_MS) {
      scheduleFrame()
      return
    }

    lastFrameTime = timestamp

    const content = source.value
    const currentLength = displayText.value.length
    const remainingLength = content.length - currentLength

    if (remainingLength <= 0) {
      return
    }

    displayText.value = content.slice(0, currentLength + readFrameSize(remainingLength))

    if (displayText.value.length < content.length) {
      scheduleFrame()
    }
  }

  function stopFrame() {
    if (frameId === null) {
      return
    }

    window.cancelAnimationFrame(frameId)
    frameId = null
  }

  return {
    renderedText,
  }
}

function readFrameSize(remainingLength: number) {
  if (remainingLength > 1200) {
    return 80
  }

  if (remainingLength > 600) {
    return 40
  }

  if (remainingLength > 300) {
    return 18
  }

  if (remainingLength > 120) {
    return 8
  }

  if (remainingLength > 40) {
    return 3
  }

  if (remainingLength > 12) {
    return 2
  }

  return 1
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
