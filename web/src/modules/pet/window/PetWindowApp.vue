<!-- 这个文件是 Electron 独立宠物窗口的透明渲染入口。 -->
<template>
  <main class="pet-window-shell" :style="surfaceStyle">
    <PetBubble
      class="pet-window-bubble"
      :class="`is-${bubblePlacement}`"
      :style="bubbleStyle"
      :text="bubbleText"
      :placement="bubblePlacement"
    />

    <button
      v-if="activePet"
      ref="hitTargetRef"
      type="button"
      class="pet-hit-target"
      :style="hitTargetStyle"
      :aria-label="activePet.displayName"
      @click="handlePetClick"
      @contextmenu.prevent="openContextMenu"
      @pointerdown="handlePointerDown"
    >
      <PetSprite
        :spritesheet-url="activePet.assetUrl"
        :animation-id="animation"
        :label="activePet.displayName"
        :scale="petScale"
      />
    </button>

    <div
      v-if="contextMenu"
      ref="contextMenuRef"
      class="pet-context-menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      role="menu"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button type="button" role="menuitem" @click="handleClosePetWindow">关闭宠物</button>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { fetchPetAssets, type PetAssetRecord } from '../../../app/api/pet'
import { getPetSpriteSize, type PetAnimationId } from '../core/animation'
import PetBubble from './PetBubble.vue'
import PetSprite from './PetSprite.vue'

type DragState = {
  pointerId: number
  startScreenX: number
  startScreenY: number
  latestScreenX: number
  latestScreenY: number
  startWindowX: number
  startWindowY: number
  moved: boolean
  animation: PetAnimationId
}

const petScale = 0.6
const bubbleReserveHeight = 112
const bubbleAboveTop = 52
const shellPaddingX = 28
const petGroundOffset = 24
const dragStartDistancePx = 4
const dragDirectionDistancePx = 3

const pets = ref<PetAssetRecord[]>([])
const activePetId = ref('')
const animation = ref<PetAnimationId>('idle')
const bubbleText = ref('')
const bubblePlacement = ref<'above' | 'below'>('above')
const contextMenu = ref<{ x: number; y: number } | null>(null)
const hitTargetRef = ref<HTMLElement | null>(null)
const contextMenuRef = ref<HTMLElement | null>(null)
const dragState = ref<DragState | null>(null)
const suppressNextClick = ref(false)
let removeSnapshotListener: (() => void) | undefined
let cursorPollTimer = 0
let localActionTimer = 0
let mouseEventsIgnored: boolean | null = null

const activePet = computed(() => pets.value.find((item) => item.id === activePetId.value) ?? pets.value[0] ?? null)
const spriteSize = computed(() => getPetSpriteSize(petScale))
const surfaceSize = computed(() => ({
  width: Math.max(360, spriteSize.value.width + shellPaddingX * 2),
  height: spriteSize.value.height + bubbleReserveHeight * 2 + petGroundOffset,
}))
const surfaceStyle = computed(() => ({
  width: `${surfaceSize.value.width}px`,
  height: `${surfaceSize.value.height}px`,
}))
const hitTargetStyle = computed(() => ({
  top: `${bubbleReserveHeight}px`,
}))
const bubbleStyle = computed(() => ({
  top: bubblePlacement.value === 'above'
    ? `${bubbleAboveTop}px`
    : `${bubbleReserveHeight + spriteSize.value.height + 10}px`,
}))

onMounted(() => {
  void loadPets()
  removeSnapshotListener = window.upanDesktop?.onPetSnapshot?.((snapshot) => {
    animation.value = snapshot.animation
    bubbleText.value = snapshot.bubbleText
    void updateBubblePlacement()
  })
  cursorPollTimer = window.setInterval(() => {
    void syncMousePassThrough()
  }, 80)
  window.addEventListener('pointerdown', handleWindowPointerDown, true)
  void requestWindowSize()
})

onBeforeUnmount(() => {
  removeSnapshotListener?.()
  window.clearInterval(cursorPollTimer)
  window.clearTimeout(localActionTimer)
  window.removeEventListener('pointerdown', handleWindowPointerDown, true)
  removeDragListeners()
  void setMouseEventsIgnored(false)
})

watch(surfaceSize, () => {
  void requestWindowSize()
})

async function loadPets() {
  const result = await fetchPetAssets()
  pets.value = result.items
  activePetId.value = result.activePetId
  await nextTick()
  await requestWindowSize()
  await updateBubblePlacement()
}

async function requestWindowSize() {
  await window.upanDesktop?.resizePetWindow?.(surfaceSize.value)
  await updateBubblePlacement()
}

async function updateBubblePlacement() {
  const result = await window.upanDesktop?.getPetWindowBounds?.()
  const bounds = result?.bounds

  if (!bounds) {
    return
  }

  bubblePlacement.value = bounds.y < bubbleReserveHeight ? 'below' : 'above'
}

function handlePetClick() {
  if (suppressNextClick.value) {
    suppressNextClick.value = false
    return
  }

  playLocalAction('waving')
}

function playLocalAction(action: PetAnimationId) {
  contextMenu.value = null
  animation.value = action
  window.clearTimeout(localActionTimer)
  localActionTimer = window.setTimeout(() => {
    animation.value = 'idle'
  }, 1200)
}

async function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) {
    return
  }

  const result = await window.upanDesktop?.getPetWindowBounds?.()
  const bounds = result?.bounds

  if (!bounds) {
    return
  }

  contextMenu.value = null
  window.clearTimeout(localActionTimer)
  dragState.value = {
    pointerId: event.pointerId,
    startScreenX: event.screenX,
    startScreenY: event.screenY,
    latestScreenX: event.screenX,
    latestScreenY: event.screenY,
    startWindowX: bounds.x,
    startWindowY: bounds.y,
    moved: false,
    animation: animation.value,
  }
  animation.value = 'jumping'
  addDragListeners()
  event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture(event.pointerId)
  await setMouseEventsIgnored(false)
}

function handleGlobalPointerMove(event: PointerEvent) {
  const state = dragState.value

  if (!state || state.pointerId !== event.pointerId) {
    return
  }

  state.latestScreenX = event.screenX
  state.latestScreenY = event.screenY

  if (!state.moved) {
    const distance = Math.hypot(
      state.latestScreenX - state.startScreenX,
      state.latestScreenY - state.startScreenY,
    )

    if (distance < dragStartDistancePx) {
      return
    }

    state.moved = true
    suppressNextClick.value = true
    window.clearTimeout(localActionTimer)
  }

  updateDragAnimation(state.latestScreenX - state.startScreenX)

  window.upanDesktop?.movePetWindowFast?.({
    x: state.startWindowX + state.latestScreenX - state.startScreenX,
    y: state.startWindowY + state.latestScreenY - state.startScreenY,
  })
}

function handleGlobalPointerUp() {
  finishDrag()
}

function finishDrag() {
  const state = dragState.value
  const hadDragState = Boolean(state)
  dragState.value = null
  removeDragListeners()
  if (hadDragState) {
    animation.value = state?.moved ? 'idle' : state?.animation ?? animation.value
    window.upanDesktop?.finishPetWindowDrag?.()
    void updateBubblePlacement()
  }
  void syncMousePassThrough()
}

function updateDragAnimation(deltaX: number) {
  if (Math.abs(deltaX) < dragDirectionDistancePx) {
    animation.value = 'jumping'
    return
  }

  if (deltaX > 0) {
    animation.value = 'running-right'
    return
  }

  if (deltaX < 0) {
    animation.value = 'running-left'
  }
}

function addDragListeners() {
  window.addEventListener('pointermove', handleGlobalPointerMove)
  window.addEventListener('pointerup', handleGlobalPointerUp)
  window.addEventListener('mouseup', handleGlobalPointerUp)
  window.addEventListener('blur', handleGlobalPointerUp)
}

function removeDragListeners() {
  window.removeEventListener('pointermove', handleGlobalPointerMove)
  window.removeEventListener('pointerup', handleGlobalPointerUp)
  window.removeEventListener('mouseup', handleGlobalPointerUp)
  window.removeEventListener('blur', handleGlobalPointerUp)
}

function openContextMenu(event: MouseEvent) {
  const menuWidth = 160
  const menuHeight = 52
  contextMenu.value = {
    x: Math.min(Math.max(8, event.clientX), Math.max(8, surfaceSize.value.width - menuWidth - 8)),
    y: Math.min(Math.max(8, event.clientY), Math.max(8, surfaceSize.value.height - menuHeight - 8)),
  }
  void setMouseEventsIgnored(false)
}

function handleWindowPointerDown(event: PointerEvent) {
  if (!contextMenu.value) {
    return
  }

  if (contextMenuRef.value?.contains(event.target as Node)) {
    return
  }

  contextMenu.value = null
  void syncMousePassThrough()
}

async function handleClosePetWindow() {
  contextMenu.value = null
  await window.upanDesktop?.closePetWindow?.()
}

async function syncMousePassThrough() {
  if (!window.upanDesktop?.getPetCursorSnapshot || dragState.value) {
    await setMouseEventsIgnored(false)
    return
  }

  if (contextMenu.value) {
    await setMouseEventsIgnored(false)
    return
  }

  const result = await window.upanDesktop.getPetCursorSnapshot()
  const snapshot = result.snapshot

  if (!snapshot) {
    return
  }

  const point = {
    x: snapshot.cursor.x - snapshot.bounds.x,
    y: snapshot.cursor.y - snapshot.bounds.y,
  }
  const overHitTarget = isPointInElement(hitTargetRef.value, point, 4)
  const overContextMenu = isPointInElement(contextMenuRef.value, point)

  await setMouseEventsIgnored(!(overHitTarget || overContextMenu))
}

function isPointInElement(element: HTMLElement | null, point: { x: number; y: number }, padding = 0) {
  if (!element) {
    return false
  }

  const rect = element.getBoundingClientRect()

  return point.x >= rect.left - padding
    && point.x <= rect.right + padding
    && point.y >= rect.top - padding
    && point.y <= rect.bottom + padding
}

async function setMouseEventsIgnored(ignored: boolean) {
  if (mouseEventsIgnored === ignored) {
    return
  }

  mouseEventsIgnored = ignored
  await window.upanDesktop?.setPetMouseEventsIgnored?.({ ignored })
}
</script>

<style scoped>
.pet-window-shell {
  position: relative;
  overflow: hidden;
  background: transparent;
  pointer-events: none;
  user-select: none;
}

.pet-window-bubble {
  position: absolute;
  left: 50%;
  z-index: 2;
  transform: translateX(-50%);
}

.pet-hit-target {
  position: absolute;
  left: 50%;
  display: block;
  transform: translateX(-50%);
  border: 0;
  background: transparent;
  padding: 0;
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  -webkit-app-region: no-drag;
}

.pet-hit-target:active {
  cursor: grabbing;
}

.pet-context-menu {
  position: absolute;
  z-index: 10;
  display: grid;
  width: 160px;
  gap: 4px;
  border: 1px solid color-mix(in srgb, var(--upan-muted-text) 28%, transparent);
  border-radius: 14px;
  background: color-mix(in srgb, var(--upan-panel-bg) 94%, transparent);
  box-shadow: 0 16px 38px color-mix(in srgb, var(--upan-page-text) 18%, transparent);
  backdrop-filter: blur(16px);
  padding: 6px;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

.pet-context-menu button {
  width: 100%;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--upan-strong-text);
  padding: 8px 10px;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
}

.pet-context-menu button:hover {
  background: color-mix(in srgb, var(--upan-strong-text) 8%, transparent);
}
</style>
