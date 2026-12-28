<!-- 这个文件负责按固定 atlas 契约播放智能伙伴精灵图。 -->
<template>
  <div
    role="img"
    :aria-label="`${label} 智能伙伴`"
    class="pet-sprite"
    :style="spriteStyle"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
  PET_ATLAS,
  getPetAnimation,
  getPetFrameAtTime,
  getPetFrameOffset,
  getPetRenderScale,
  getPetSpriteSize,
  type PetAnimationId,
} from '../core/animation'

const props = withDefaults(defineProps<{
  spritesheetUrl: string
  animationId: PetAnimationId
  label?: string
  scale?: number
  reducedMotion?: boolean
}>(), {
  label: 'Upan',
  scale: 1,
  reducedMotion: false,
})

const elapsedMs = ref(0)
let frameId = 0

const animation = computed(() => getPetAnimation(props.reducedMotion ? 'idle' : props.animationId))
const frame = computed(() => props.reducedMotion ? 0 : getPetFrameAtTime(animation.value, elapsedMs.value))
const spriteSize = computed(() => getPetSpriteSize(props.scale))
const frameOffset = computed(() => getPetFrameOffset(animation.value, frame.value, props.scale))
const renderScale = computed(() => getPetRenderScale(props.scale))
const spriteStyle = computed(() => ({
  width: `${spriteSize.value.width}px`,
  height: `${spriteSize.value.height}px`,
  backgroundImage: `url("${props.spritesheetUrl}")`,
  backgroundSize: `${PET_ATLAS.width * renderScale.value}px ${PET_ATLAS.height * renderScale.value}px`,
  backgroundPosition: `${frameOffset.value.x}px ${frameOffset.value.y}px`,
}))

onMounted(() => {
  startAnimation()
})

onBeforeUnmount(() => {
  stopAnimation()
})

watch(() => [props.animationId, props.reducedMotion] as const, () => {
  elapsedMs.value = 0
  startAnimation()
})

function startAnimation() {
  stopAnimation()

  if (props.reducedMotion) {
    return
  }

  const startedAt = performance.now()
  const tick = (now: number) => {
    elapsedMs.value = now - startedAt
    frameId = window.requestAnimationFrame(tick)
  }

  frameId = window.requestAnimationFrame(tick)
}

function stopAnimation() {
  if (!frameId) {
    return
  }

  window.cancelAnimationFrame(frameId)
  frameId = 0
}
</script>

<style scoped>
.pet-sprite {
  display: block;
  background-repeat: no-repeat;
  background-color: transparent;
  image-rendering: auto;
  filter: drop-shadow(0 12px 18px rgba(0, 0, 0, 0.18));
}
</style>
