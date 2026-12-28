<!-- 这个文件是 Electron 独立智能伙伴窗口的透明渲染入口。 -->
<template>
  <main class="pet-window-shell" :style="surfaceStyle">
    <div
      v-if="visibleBubbles.length > 0"
      ref="bubbleStackRef"
      class="pet-window-bubbles"
      :class="`is-${bubblePlacement}`"
      :style="bubbleStyle"
    >
      <PetBubble
        v-for="item in visibleBubbles"
        :key="item.id"
        class="pet-window-bubble"
        :text="item.text"
        :placement="bubblePlacement"
        :expanded="item.kind === 'uagent' && bubbleExpanded"
        :expandable="item.kind === 'uagent' && uagentBubbleExpandable"
        :status="item.status"
        @toggle="bubbleExpanded = !bubbleExpanded"
      />
    </div>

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

    <form
      v-if="uagentDialogVisible"
      ref="uagentDialogRef"
      class="pet-uagent-dialog"
      :style="uagentDialogStyle"
      @submit.prevent="submitUAgentPrompt"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <textarea
        id="pet-uagent-input"
        ref="uagentInputRef"
        v-model="uagentPrompt"
        rows="1"
        aria-label="直连UAgent"
        placeholder="Ctrl+Enter发送"
        @input="syncUAgentInputHeight"
        @keydown.ctrl.enter.prevent="submitUAgentPrompt"
        @keydown.esc.prevent="closeUAgentDialog"
      ></textarea>
      <button type="submit" aria-label="发送给 UAgent" :disabled="!uagentPrompt.trim() || uagentRunStatus === 'running'">
        <span class="pet-uagent-send-icon" aria-hidden="true" v-html="sendIcon"></span>
      </button>
    </form>
  </main>
</template>

<script setup lang="ts">
import { DefaultChatTransport, type UIMessage } from 'ai'
import { Chat } from '@ai-sdk/vue'
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

import { fetchPetAssets, type PetAssetRecord } from '../../../app/api/pet'
import { createUAgentSession, fetchUAgentRuntime, fetchUAgentSession, fetchUAgentSessions } from '../../../app/api/uagent'
import { apiClient } from '../../../app/api/client'
import { getApiBaseUrl } from '../../../app/config/runtime'
import sendIcon from '../../../assets/Send.svg?raw'
import { readToolStatusSummary } from '../../../components/ai/tool-display'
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
type PetInteractiveRegion = {
  x: number
  y: number
  width: number
  height: number
  padding?: number
  role?: 'pet' | 'bubble' | 'dialog'
}
type PetHitPointerEvent = {
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'contextmenu'
  button: number
  pointerId: number
  clientX: number
  clientY: number
  screenX: number
  screenY: number
}
type UAgentLaunchMode = 'latest' | 'new'
type BubbleStatus = 'idle' | 'running' | 'completed' | 'failed'
type BubbleMessage = {
  id: number
  text: string
  ttlMs: number
}
type VisibleBubble = {
  id: string
  kind: 'uagent' | 'ordinary'
  text: string
  status: BubbleStatus
}
type UAgentBubbleUpdate =
  | { kind: 'answer'; text: string }
  | { kind: 'progress'; text: string }

const petScale = 0.6
const bubbleReserveHeight = 112
const bubbleAboveTop = 52
const shellPaddingX = 28
const petGroundOffset = 24
const dragStartDistancePx = 4
const dragDirectionDistancePx = 3
const petUAgentSessionStorageKey = 'upan.pet.uagent.last-session-id'
const petSettingsStorageKey = 'upan:pet-settings'
const legacyPetSettingsStorageKey = 'upan.pet.settings'
const ordinaryBubbleTtlMs = 4200
const maxVisibleBubbleCount = 3

const pets = ref<PetAssetRecord[]>([])
const activePetId = ref('')
const animation = ref<PetAnimationId>('idle')
const ordinaryBubbles = ref<BubbleMessage[]>([])
const bubbleQueue = ref<BubbleMessage[]>([])
const uagentProgressLines = ref<string[]>([])
const uagentAnswerText = ref('')
const bubbleExpanded = ref(false)
const uagentRunStatus = ref<BubbleStatus>('idle')
const uagentToolDisplayNames = ref<Record<string, string>>({})
const bubblePlacement = ref<'above' | 'below'>('above')
const uagentDialogVisible = ref(false)
const uagentDialogMode = ref<UAgentLaunchMode>('new')
const uagentPrompt = ref('')
const hitTargetRef = ref<HTMLElement | null>(null)
const bubbleStackRef = ref<HTMLElement | null>(null)
const uagentDialogRef = ref<HTMLElement | null>(null)
const uagentInputRef = ref<HTMLTextAreaElement | null>(null)
const dragState = ref<DragState | null>(null)
const suppressNextClick = ref(false)
const uagentChat = shallowRef<Chat<UIMessage> | null>(null)
let removeSnapshotListener: (() => void) | undefined
let removeUAgentCommandListener: (() => void) | undefined
let removeHitPointerEventListener: (() => void) | undefined
let localActionTimer = 0
let bubbleSequence = 0
let interactiveRegionSyncFrame = 0
let interactiveRegionObserver: ResizeObserver | null = null
let hitPointerDownTarget: 'pet' | 'bubble' | null = null
const observedInteractiveRegionElements = new Set<HTMLElement>()
const ordinaryBubbleTimers = new Map<number, number>()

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
const hasVisibleUAgentBubble = computed(() => uagentRunStatus.value !== 'idle' && Boolean(uagentBubbleText.value))
const uagentBubbleText = computed(() => {
  const answer = uagentAnswerText.value.trim()

  if (answer) {
    return answer
  }

  const lines = bubbleExpanded.value ? uagentProgressLines.value : uagentProgressLines.value.slice(-1)

  return lines.join('\n')
})
const uagentBubbleExpandable = computed(() =>
  Boolean(uagentAnswerText.value.trim())
  || uagentProgressLines.value.length > 1
  || (uagentProgressLines.value[uagentProgressLines.value.length - 1]?.length ?? 0) > 28,
)
const visibleBubbles = computed<VisibleBubble[]>(() => {
  const items: VisibleBubble[] = []
  const ordinaryItems = ordinaryBubbles.value
    .slice(0, maxVisibleBubbleCount - (hasVisibleUAgentBubble.value ? 1 : 0))
    .reverse()
    .map((bubble) => ({
      id: `ordinary-${bubble.id}`,
      kind: 'ordinary' as const,
      text: bubble.text,
      status: 'idle' as const,
    }))

  items.push(...ordinaryItems)

  if (hasVisibleUAgentBubble.value) {
    items.push({
      id: 'uagent',
      kind: 'uagent',
      text: uagentBubbleText.value,
      status: uagentRunStatus.value,
    })
  }

  return items
})
const uagentDialogStyle = computed(() => ({
  top: bubblePlacement.value === 'above'
    ? `${bubbleReserveHeight - 48}px`
    : `${bubbleReserveHeight + spriteSize.value.height + 10}px`,
}))
const uagentTransport = markRaw(new DefaultChatTransport({
  api: `${String(apiClient.defaults.baseURL ?? getApiBaseUrl())}/uagent/chat`,
  prepareSendMessagesRequest: ({ id, messages }: { id: string; messages: UIMessage[] }) => ({
    body: {
      id,
      message: messages[messages.length - 1],
      reasoning: {},
    },
  }),
}))

onMounted(() => {
  void loadPets()
  void loadUAgentRuntime()
  removeSnapshotListener = window.upanDesktop?.onPetSnapshot?.((snapshot) => {
    const bubbleTtlMs = typeof snapshot.bubbleTtlMs === 'number'
      ? snapshot.bubbleTtlMs
      : ordinaryBubbleTtlMs

    if (uagentRunStatus.value !== 'idle') {
      if (snapshot.bubbleText) {
        enqueueBubble(snapshot.bubbleText, bubbleTtlMs)
      }
      return
    }

    animation.value = snapshot.animation
    if (snapshot.bubbleText) {
      showBubble(snapshot.bubbleText, bubbleTtlMs)
    }
    void updateBubblePlacement()
  })
  removeUAgentCommandListener = window.upanDesktop?.onPetUAgentCommand?.((payload) => {
    if (!isPetUAgentEnabled()) {
      return
    }

    void openUAgentDialog(payload.mode)
  })
  removeHitPointerEventListener = window.upanDesktop?.onPetHitPointerEvent?.(handlePetHitPointerEvent)
  window.addEventListener('pointerdown', handleWindowPointerDown, true)
  window.addEventListener('resize', scheduleInteractiveRegionSync)
  interactiveRegionObserver = new ResizeObserver(() => {
    scheduleInteractiveRegionSync()
  })
  void requestWindowSize()
  scheduleInteractiveRegionSync()
})

onBeforeUnmount(() => {
  removeSnapshotListener?.()
  removeUAgentCommandListener?.()
  removeHitPointerEventListener?.()
  window.clearTimeout(localActionTimer)
  if (interactiveRegionSyncFrame) {
    window.cancelAnimationFrame(interactiveRegionSyncFrame)
    interactiveRegionSyncFrame = 0
  }
  interactiveRegionObserver?.disconnect()
  observedInteractiveRegionElements.clear()
  clearOrdinaryBubbleTimers()
  window.removeEventListener('pointerdown', handleWindowPointerDown, true)
  window.removeEventListener('resize', scheduleInteractiveRegionSync)
  removeDragListeners()
  void uagentChat.value?.stop()
  void window.upanDesktop?.setPetInputMode?.({ enabled: false })
  void window.upanDesktop?.setPetInteractiveRegions?.({ regions: [] })
})

watch(surfaceSize, () => {
  void requestWindowSize()
})

watch(
  () => [
    activePet.value?.id,
    bubbleExpanded.value,
    bubblePlacement.value,
    uagentDialogVisible.value,
    uagentRunStatus.value,
    visibleBubbles.value.map((item) => `${item.id}:${item.text}:${item.status}`).join('|'),
  ],
  () => {
    scheduleInteractiveRegionSync()
  },
  { flush: 'post' },
)

async function loadPets() {
  const result = await fetchPetAssets()
  pets.value = result.items
  activePetId.value = result.activePetId
  await nextTick()
  await requestWindowSize()
  await updateBubblePlacement()
}

async function loadUAgentRuntime() {
  try {
    const runtime = await fetchUAgentRuntime()
    uagentToolDisplayNames.value = Object.fromEntries(
      runtime.tools.map((tool) => [tool.name, tool.displayName]),
    ) as Record<string, string>
  } catch {
    uagentToolDisplayNames.value = {}
  }
}

async function requestWindowSize() {
  await window.upanDesktop?.resizePetWindow?.(surfaceSize.value)
  await updateBubblePlacement()
  scheduleInteractiveRegionSync()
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
  clearCurrentBubble()
}

function playLocalAction(action: PetAnimationId) {
  uagentDialogVisible.value = false
  if (uagentRunStatus.value === 'running') {
    return
  }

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

  await beginPetDrag({
    pointerId: event.pointerId,
    screenX: event.screenX,
    screenY: event.screenY,
  })
  try {
    event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture(event.pointerId)
  } catch {
    // Synthetic input from the transparent hit window has no active pointer in this renderer.
  }
}

async function beginPetDrag(input: { pointerId: number; screenX: number; screenY: number }) {
  const result = await window.upanDesktop?.getPetWindowBounds?.()
  const bounds = result?.bounds

  if (!bounds) {
    return
  }

  window.clearTimeout(localActionTimer)
  dragState.value = {
    pointerId: input.pointerId,
    startScreenX: input.screenX,
    startScreenY: input.screenY,
    latestScreenX: input.screenX,
    latestScreenY: input.screenY,
    startWindowX: bounds.x,
    startWindowY: bounds.y,
    moved: false,
    animation: animation.value,
  }
  if (uagentRunStatus.value !== 'running') {
    animation.value = 'jumping'
  }
  addDragListeners()
}

function handleGlobalPointerMove(event: PointerEvent) {
  updatePetDrag({
    pointerId: event.pointerId,
    screenX: event.screenX,
    screenY: event.screenY,
  })
}

function updatePetDrag(input: { pointerId: number; screenX: number; screenY: number }) {
  const state = dragState.value

  if (!state || state.pointerId !== input.pointerId) {
    return
  }

  state.latestScreenX = input.screenX
  state.latestScreenY = input.screenY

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
    animation.value = uagentRunStatus.value === 'running'
      ? 'running'
      : state?.moved ? 'idle' : state?.animation ?? animation.value
    window.upanDesktop?.finishPetWindowDrag?.()
    void updateBubblePlacement()
  }
  scheduleInteractiveRegionSync()
}

function updateDragAnimation(deltaX: number) {
  if (uagentRunStatus.value === 'running') {
    animation.value = 'running'
    return
  }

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

function openContextMenu() {
  uagentDialogVisible.value = false
  void window.upanDesktop?.showPetContextMenu?.({ uagentEnabled: isPetUAgentEnabled() })
}

function handlePetHitPointerEvent(event: PetHitPointerEvent) {
  if (uagentDialogVisible.value) {
    return
  }

  if (event.type === 'contextmenu') {
    openContextMenu()
    return
  }

  if (event.type === 'pointerdown') {
    hitPointerDownTarget = resolveHitTarget(event.clientX, event.clientY)
    if (hitPointerDownTarget === 'pet' && event.button === 0) {
      void beginPetDrag(event)
    }
    return
  }

  if (event.type === 'pointermove') {
    updatePetDrag(event)
    return
  }

  if (event.type === 'pointercancel') {
    finishDrag()
    hitPointerDownTarget = null
    return
  }

  if (event.type === 'pointerup') {
    const wasDragging = Boolean(dragState.value?.moved)
    finishDrag()
    if (!wasDragging && event.button === 0) {
      handlePetHitClick(event)
    }
    hitPointerDownTarget = null
  }
}

function resolveHitTarget(clientX: number, clientY: number) {
  const target = document.elementFromPoint(clientX, clientY)

  if (target instanceof Element && hitTargetRef.value?.contains(target)) {
    return 'pet'
  }

  if (target instanceof Element && target.closest('.pet-bubble.is-clickable')) {
    return 'bubble'
  }

  return null
}

function handlePetHitClick(event: PetHitPointerEvent) {
  if (hitPointerDownTarget === 'pet') {
    handlePetClick()
    return
  }

  if (hitPointerDownTarget !== 'bubble') {
    return
  }

  const target = document.elementFromPoint(event.clientX, event.clientY)
  const bubble = target instanceof Element ? target.closest('.pet-bubble.is-clickable') : null

  if (bubble) {
    bubbleExpanded.value = !bubbleExpanded.value
  }
}

function handleWindowPointerDown(event: PointerEvent) {
  if (!uagentDialogVisible.value) {
    return
  }

  if (uagentDialogRef.value?.contains(event.target as Node)) {
    return
  }

  closeUAgentDialog()
}

async function openUAgentDialog(mode: UAgentLaunchMode) {
  uagentDialogMode.value = mode
  uagentPrompt.value = ''
  uagentDialogVisible.value = true
  await window.upanDesktop?.setPetInputMode?.({ enabled: true })
  await nextTick()
  uagentInputRef.value?.focus()
  syncUAgentInputHeight()
  scheduleInteractiveRegionSync()
}

function closeUAgentDialog() {
  uagentDialogVisible.value = false
  uagentPrompt.value = ''
  void window.upanDesktop?.setPetInputMode?.({ enabled: false })
  scheduleInteractiveRegionSync()
}

async function submitUAgentPrompt() {
  const prompt = uagentPrompt.value.trim()

  if (!prompt || uagentRunStatus.value === 'running') {
    return
  }

  closeUAgentDialog()
  uagentProgressLines.value = []
  uagentAnswerText.value = ''
  bubbleExpanded.value = false
  setUAgentStatus('running')
  appendUAgentProgressLine('正在思考')

  try {
    const sessionId = await resolveUAgentSessionId(uagentDialogMode.value)
    const detail = await fetchUAgentSession(sessionId)
    const chat = markRaw(new Chat<UIMessage>({
      id: sessionId,
      messages: detail.messages,
      transport: uagentTransport,
      onFinish: () => {
        setUAgentStatus('completed')
      },
      onError: (error) => {
        setUAgentProgressBubble(error instanceof Error ? error.message : 'UAgent 运行失败。', 'failed')
      },
    }))

    uagentChat.value = chat
    window.upanDesktop?.storageSet?.(petUAgentSessionStorageKey, sessionId)
    await chat.sendMessage({ text: prompt })
  } catch (error) {
    setUAgentProgressBubble(error instanceof Error ? error.message : 'UAgent 启动失败。', 'failed')
  }
}

async function resolveUAgentSessionId(mode: UAgentLaunchMode) {
  if (mode === 'new') {
    const created = await createUAgentSession()

    return created.id
  }

  const cachedSessionId = window.upanDesktop?.storageGet?.(petUAgentSessionStorageKey) ?? ''
  const sessions = await fetchUAgentSessions()
  const matchedCached = cachedSessionId
    ? sessions.find((session) => session.id === cachedSessionId)
    : null
  const target = matchedCached ?? sessions[0] ?? await createUAgentSession()

  return target.id
}

function setUAgentProgressBubble(text: string, status: BubbleStatus) {
  setUAgentStatus(status)
  appendUAgentProgressLine(text)
}

function setUAgentAnswerBubble(text: string, status: BubbleStatus) {
  const normalized = text.trim()

  if (!normalized) {
    return
  }

  setUAgentStatus(status)
  uagentAnswerText.value = normalized
}

function setUAgentStatus(status: BubbleStatus) {
  uagentRunStatus.value = status
  animation.value = status === 'running' ? 'running' : status === 'failed' ? 'failed' : 'waving'
  fillVisibleOrdinaryBubbles()

  void updateBubblePlacement()
}

function clearCurrentBubble() {
  bubbleExpanded.value = false

  if (uagentRunStatus.value === 'running') {
    clearOldestOrdinaryBubble()
    return
  }

  if (clearOldestOrdinaryBubble()) {
    return
  }

  if (uagentRunStatus.value !== 'idle') {
    uagentProgressLines.value = []
    uagentAnswerText.value = ''
    uagentRunStatus.value = 'idle'
    fillVisibleOrdinaryBubbles()
  }
}

function appendUAgentProgressLine(text: string) {
  const normalized = text.trim()
  const latestLine = uagentProgressLines.value[uagentProgressLines.value.length - 1]

  if (!normalized || normalized === latestLine) {
    return
  }

  if (latestLine && (normalized.startsWith(latestLine) || latestLine.startsWith(normalized))) {
    uagentProgressLines.value = [
      ...uagentProgressLines.value.slice(0, -1),
      normalized.length >= latestLine.length ? normalized : latestLine,
    ]
    fillVisibleOrdinaryBubbles()
    return
  }

  uagentProgressLines.value = [...uagentProgressLines.value, normalized].slice(-12)
  fillVisibleOrdinaryBubbles()
}

function showBubble(text: string, ttlMs = ordinaryBubbleTtlMs) {
  const normalized = text.trim()

  if (!normalized) {
    return
  }

  const bubble = {
    id: bubbleSequence += 1,
    text: normalized,
    ttlMs,
  }
  if (ordinaryBubbles.value.length < availableOrdinaryBubbleSlots()) {
    ordinaryBubbles.value = [...ordinaryBubbles.value, bubble]
    scheduleOrdinaryBubbleRemoval(bubble)
  } else {
    bubbleQueue.value = [...bubbleQueue.value, bubble].slice(-8)
  }
  bubbleExpanded.value = false
  void updateBubblePlacement()
}

function enqueueBubble(text: string, ttlMs = ordinaryBubbleTtlMs) {
  const normalized = text.trim()

  if (!normalized) {
    return
  }

  const latestQueued = bubbleQueue.value[bubbleQueue.value.length - 1]
  if (latestQueued?.text === normalized || ordinaryBubbles.value.some((bubble) => bubble.text === normalized)) {
    return
  }

  const bubble = {
    id: bubbleSequence += 1,
    text: normalized,
    ttlMs,
  }
  bubbleQueue.value = [...bubbleQueue.value, bubble].slice(-8)
  fillVisibleOrdinaryBubbles()
}

function availableOrdinaryBubbleSlots() {
  return Math.max(0, maxVisibleBubbleCount - (hasVisibleUAgentBubble.value ? 1 : 0))
}

function fillVisibleOrdinaryBubbles() {
  const slots = availableOrdinaryBubbleSlots()

  while (ordinaryBubbles.value.length > slots) {
    const overflow = ordinaryBubbles.value[ordinaryBubbles.value.length - 1]
    if (!overflow) {
      break
    }

    ordinaryBubbles.value = ordinaryBubbles.value.slice(0, -1)
    clearOrdinaryBubbleTimer(overflow.id)
    bubbleQueue.value = [overflow, ...bubbleQueue.value].slice(0, 8)
  }

  while (ordinaryBubbles.value.length < slots && bubbleQueue.value.length > 0) {
    const [nextBubble, ...restBubbles] = bubbleQueue.value
    bubbleQueue.value = restBubbles

    if (nextBubble) {
      ordinaryBubbles.value = [...ordinaryBubbles.value, nextBubble]
      scheduleOrdinaryBubbleRemoval(nextBubble)
    }
  }
}

function clearOldestOrdinaryBubble() {
  const [oldestBubble, ...restBubbles] = ordinaryBubbles.value

  if (!oldestBubble) {
    return false
  }

  clearOrdinaryBubbleTimer(oldestBubble.id)
  ordinaryBubbles.value = restBubbles
  fillVisibleOrdinaryBubbles()
  return true
}

function scheduleOrdinaryBubbleRemoval(bubble: BubbleMessage) {
  clearOrdinaryBubbleTimer(bubble.id)
  ordinaryBubbleTimers.set(bubble.id, window.setTimeout(() => {
    ordinaryBubbleTimers.delete(bubble.id)
    ordinaryBubbles.value = ordinaryBubbles.value.filter((item) => item.id !== bubble.id)
    fillVisibleOrdinaryBubbles()
  }, bubble.ttlMs))
}

function clearOrdinaryBubbleTimer(id: number) {
  const timer = ordinaryBubbleTimers.get(id)

  if (timer) {
    window.clearTimeout(timer)
    ordinaryBubbleTimers.delete(id)
  }
}

function clearOrdinaryBubbleTimers() {
  for (const timer of ordinaryBubbleTimers.values()) {
    window.clearTimeout(timer)
  }

  ordinaryBubbleTimers.clear()
}

function isPetUAgentEnabled() {
  const raw = window.upanDesktop?.storageGet?.(petSettingsStorageKey)
    ?? window.upanDesktop?.storageGet?.(legacyPetSettingsStorageKey)

  if (!raw) {
    return true
  }

  try {
    const stored = JSON.parse(raw) as { uagentEnabled?: unknown }

    return stored.uagentEnabled !== false
  } catch {
    return true
  }
}

function syncUAgentInputHeight() {
  const input = uagentInputRef.value

  if (!input) {
    return
  }

  input.style.height = '30px'
  input.style.height = `${Math.min(input.scrollHeight, 72)}px`
  scheduleInteractiveRegionSync()
}

function scheduleInteractiveRegionSync() {
  if (interactiveRegionSyncFrame) {
    return
  }

  interactiveRegionSyncFrame = window.requestAnimationFrame(() => {
    interactiveRegionSyncFrame = 0
    syncInteractiveRegions()
  })
}

function syncInteractiveRegions() {
  observeInteractiveRegionElements()
  void window.upanDesktop?.setPetInteractiveRegions?.({
    regions: collectInteractiveRegions(),
  })
}

function collectInteractiveRegions() {
  const regions: PetInteractiveRegion[] = []
  const hitTargetRegion = getElementRegion(hitTargetRef.value, 6)

  if (hitTargetRegion) {
    regions.push({ ...hitTargetRegion, role: 'pet' })
  }

  const bubbleRegion = getElementRegion(bubbleStackRef.value, 24)

  if (bubbleRegion) {
    regions.push({ ...bubbleRegion, role: 'bubble' })
  }

  const dialogRegion = getElementRegion(uagentDialogRef.value, 24)

  if (dialogRegion) {
    regions.push({ ...dialogRegion, role: 'dialog' })
  }

  return regions
}

function getElementRegion(element: HTMLElement | null, padding = 0): PetInteractiveRegion | null {
  if (!element) {
    return null
  }

  const rect = element.getBoundingClientRect()

  if (rect.width <= 0 || rect.height <= 0) {
    return null
  }

  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    padding,
  }
}

function observeInteractiveRegionElements() {
  if (!interactiveRegionObserver) {
    return
  }

  const nextElements = new Set(
    [hitTargetRef.value, bubbleStackRef.value, uagentDialogRef.value]
      .filter((element): element is HTMLElement => Boolean(element)),
  )

  for (const element of observedInteractiveRegionElements) {
    if (!nextElements.has(element)) {
      interactiveRegionObserver.unobserve(element)
      observedInteractiveRegionElements.delete(element)
    }
  }

  for (const element of nextElements) {
    if (!observedInteractiveRegionElements.has(element)) {
      interactiveRegionObserver.observe(element)
      observedInteractiveRegionElements.add(element)
    }
  }
}

function readLatestAssistantStatus(chat: Chat<UIMessage> | null): UAgentBubbleUpdate | null {
  const lastMessage = chat?.messages[chat.messages.length - 1]

  if (!lastMessage || lastMessage.role !== 'assistant') {
    return null
  }

  for (let index = lastMessage.parts.length - 1; index >= 0; index -= 1) {
    const part = lastMessage.parts[index]

    if (!part) {
      continue
    }

    if (part.type === 'text' && part.text.trim()) {
      return {
        kind: 'answer',
        text: part.text.trim(),
      }
    }

    if (part.type === 'reasoning') {
      const state = typeof part.state === 'string' ? part.state : ''

      if (state === 'streaming' || (chat?.status === 'streaming' && state !== 'done')) {
        return {
          kind: 'progress',
          text: '正在思考',
        }
      }

      if (part.text.trim()) {
        return {
          kind: 'progress',
          text: '已思考',
        }
      }
    }

    if (isRenderableToolPart(part)) {
      const record = part as Record<string, unknown>
      const toolName = readToolPartName(part)
      const state = typeof record.state === 'string' ? record.state : ''

      if (state) {
        return {
          kind: 'progress',
          text: readToolStatusSummary({
            toolName,
            state,
            displayNames: uagentToolDisplayNames.value,
          }),
        }
      }
    }
  }

  return chat?.status === 'streaming' || chat?.status === 'submitted'
    ? { kind: 'progress', text: '正在思考' }
    : null
}

function isRenderableToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
}

function readToolPartName(part: UIMessage['parts'][number]) {
  if (!isRenderableToolPart(part)) {
    return ''
  }

  return part.type === 'dynamic-tool'
    ? ('toolName' in part && typeof part.toolName === 'string' ? part.toolName : '')
    : part.type.slice('tool-'.length)
}

watch(
  () => ({
    status: uagentChat.value?.status,
    messages: uagentChat.value?.messages,
  }),
  () => {
    if (uagentChat.value?.status === 'ready' && uagentRunStatus.value !== 'running') {
      return
    }

    const latest = readLatestAssistantStatus(uagentChat.value)

    if (latest) {
      if (latest.kind === 'answer') {
        setUAgentAnswerBubble(latest.text, 'running')
      } else {
        setUAgentProgressBubble(latest.text, 'running')
      }
    }
  },
  { deep: true },
)
</script>

<style scoped>
.pet-window-shell {
  position: relative;
  overflow: hidden;
  background: transparent;
  pointer-events: none;
  user-select: none;
}

.pet-window-bubbles {
  position: absolute;
  left: 50%;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  transform: translateX(-50%);
  pointer-events: auto;
}

.pet-window-bubble {
  width: max-content;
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

.pet-uagent-dialog {
  position: absolute;
  left: 50%;
  z-index: 12;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  width: min(300px, calc(100% - 32px));
  gap: 6px;
  transform: translateX(-50%);
  border: 1px solid color-mix(in srgb, var(--upan-muted-text) 28%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--upan-panel-bg) 96%, transparent);
  box-shadow: 0 14px 32px color-mix(in srgb, var(--upan-page-text) 18%, transparent);
  backdrop-filter: blur(16px);
  padding: 6px 6px 6px 12px;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

.pet-uagent-dialog textarea {
  min-width: 0;
  height: 30px;
  max-height: 72px;
  border: 0;
  background: transparent;
  color: var(--upan-strong-text);
  padding: 0;
  font: inherit;
  font-size: 13px;
  line-height: 30px;
  outline: none;
  resize: none;
  overflow-y: auto;
}

.pet-uagent-dialog textarea::placeholder {
  color: var(--upan-muted-text);
}

.pet-uagent-dialog button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 999px;
  background: var(--upan-ai-send-bg);
  color: var(--upan-ai-send-color);
  padding: 0;
  cursor: pointer;
}

.pet-uagent-dialog button:hover:not(:disabled) {
  background: var(--upan-ai-send-bg-hover);
  color: var(--upan-ai-send-color-hover);
}

.pet-uagent-dialog button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pet-uagent-send-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
}

.pet-uagent-send-icon :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
