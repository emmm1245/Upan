// 这个文件用于管理番茄钟的本地设置、计时状态和轻量记录。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

type PomodoroPhase = 'focus' | 'rest'
type PomodoroStatus = 'idle' | 'running' | 'paused'

type PomodoroSettings = {
  focusMinutes: number
  restMinutes: number
  cycles: number
  soundEnabled: boolean
  notificationEnabled: boolean
  autoStartNextPhase: boolean
}

type PomodoroRecords = {
  date: string
  completedFocusCount: number
  streakCount: number
  totalFocusMinutes: number
  lastCompletedAt: string
}

type PomodoroSession = {
  status: PomodoroStatus
  phase: PomodoroPhase
  currentCycle: number
  phaseStartedAt: number
  pausedAt: number
  pausedDuration: number
}

export type PomodoroAlert = {
  title: string
  body: string
}

const SETTINGS_STORAGE_KEY = 'upan:pomodoro-settings'
const RECORDS_STORAGE_KEY = 'upan:pomodoro-records'
const SESSION_STORAGE_KEY = 'upan:pomodoro-session'

const defaultSettings: PomodoroSettings = {
  focusMinutes: 25,
  restMinutes: 5,
  cycles: 4,
  soundEnabled: true,
  notificationEnabled: true,
  autoStartNextPhase: true,
}

export const usePomodoroStore = defineStore('pomodoro', () => {
  const savedSession = readSession()
  const settings = ref<PomodoroSettings>(readSettings())
  const records = ref<PomodoroRecords>(normalizeRecords(readRecords()))
  const status = ref<PomodoroStatus>(savedSession.status)
  const phase = ref<PomodoroPhase>(savedSession.phase)
  const currentCycle = ref(savedSession.currentCycle)
  const phaseStartedAt = ref(savedSession.phaseStartedAt)
  const pausedAt = ref(savedSession.pausedAt)
  const pausedDuration = ref(savedSession.pausedDuration)
  const now = ref(Date.now())

  const phaseDurationMs = computed(() => getPhaseDurationMs(phase.value, settings.value))
  const elapsedMs = computed(() => {
    if (status.value === 'idle' || phaseStartedAt.value === 0) {
      return 0
    }

    const currentNow = status.value === 'paused' && pausedAt.value > 0 ? pausedAt.value : now.value
    return Math.max(0, currentNow - phaseStartedAt.value - pausedDuration.value)
  })
  const remainingMs = computed(() => Math.max(0, phaseDurationMs.value - elapsedMs.value))
  const progressPercent = computed(() => {
    if (phaseDurationMs.value <= 0) {
      return 0
    }

    return Math.min(100, Math.round((elapsedMs.value / phaseDurationMs.value) * 100))
  })
  const phaseLabel = computed(() => (phase.value === 'focus' ? '专注' : '休息'))
  const statusLabel = computed(() => {
    if (status.value === 'running') {
      return phase.value === 'focus' ? '专注进行中' : '休息进行中'
    }

    if (status.value === 'paused') {
      return '已暂停'
    }

    return '准备开始'
  })

  function updateSettings(nextSettings: Partial<PomodoroSettings>) {
    settings.value = {
      ...settings.value,
      ...nextSettings,
      focusMinutes: clampMinute(nextSettings.focusMinutes ?? settings.value.focusMinutes),
      restMinutes: clampMinute(nextSettings.restMinutes ?? settings.value.restMinutes),
      cycles: clampCycle(nextSettings.cycles ?? settings.value.cycles),
    }
    writeSettings(settings.value)

    if (status.value === 'idle') {
      resetSessionState()
    }
  }

  function start() {
    enterPhase('focus', 1)
  }

  function pause() {
    if (status.value !== 'running') {
      return
    }

    pausedAt.value = Date.now()
    now.value = pausedAt.value
    status.value = 'paused'
    persistSession()
  }

  function resume() {
    if (status.value !== 'paused') {
      return
    }

    const timestamp = Date.now()
    pausedDuration.value += Math.max(0, timestamp - pausedAt.value)
    pausedAt.value = 0
    now.value = timestamp
    status.value = 'running'
    persistSession()
  }

  function reset() {
    resetSessionState()
  }

  function refresh() {
    const normalizedRecords = normalizeRecords(records.value)

    if (normalizedRecords.date !== records.value.date) {
      writeRecords(normalizedRecords)
    }

    records.value = normalizedRecords
    now.value = Date.now()
  }

  function resetTodayRecords() {
    records.value = createEmptyRecords()
    writeRecords(records.value)
  }

  function completeCurrentPhase(): PomodoroAlert | null {
    if (status.value === 'idle') {
      return null
    }

    if (phase.value === 'focus') {
      return completeFocusPhase()
    }

    enterNextPhase('focus', currentCycle.value + 1)
    return {
      title: '休息结束',
      body: '回到下一轮专注。',
    }
  }

  function skipCurrentPhase() {
    if (status.value === 'idle') {
      return
    }

    if (phase.value === 'focus') {
      if (currentCycle.value >= settings.value.cycles) {
        resetSessionState()
        return
      }

      enterPhase('rest', currentCycle.value)
      return
    }

    enterPhase('focus', currentCycle.value + 1)
  }

  function completeFocusPhase(): PomodoroAlert {
    const timestamp = new Date().toISOString()
    records.value = normalizeRecords({
      ...records.value,
      completedFocusCount: records.value.completedFocusCount + 1,
      streakCount: records.value.streakCount + 1,
      totalFocusMinutes: records.value.totalFocusMinutes + settings.value.focusMinutes,
      lastCompletedAt: timestamp,
    })
    writeRecords(records.value)

    if (currentCycle.value >= settings.value.cycles) {
      const alert = {
        title: '本组专注完成',
        body: `已完成 ${settings.value.cycles} 轮，先停下来整理一下。`,
      }
      resetSessionState()
      return alert
    }

    enterNextPhase('rest', currentCycle.value)
    return {
      title: '专注结束',
      body: '离开屏幕，活动一下眼睛。',
    }
  }

  function enterNextPhase(nextPhase: PomodoroPhase, nextCycle: number) {
    if (settings.value.autoStartNextPhase) {
      enterPhase(nextPhase, nextCycle)
      return
    }

    enterPausedPhase(nextPhase, nextCycle)
  }

  function enterPhase(nextPhase: PomodoroPhase, nextCycle: number) {
    const timestamp = Date.now()
    phaseStartedAt.value = timestamp
    pausedAt.value = 0
    pausedDuration.value = 0
    now.value = timestamp
    phase.value = nextPhase
    currentCycle.value = nextCycle
    status.value = 'running'
    persistSession()
  }

  function enterPausedPhase(nextPhase: PomodoroPhase, nextCycle: number) {
    const timestamp = Date.now()
    phaseStartedAt.value = timestamp
    pausedAt.value = timestamp
    pausedDuration.value = 0
    now.value = timestamp
    phase.value = nextPhase
    currentCycle.value = nextCycle
    status.value = 'paused'
    persistSession()
  }

  function resetSessionState() {
    status.value = 'idle'
    phase.value = 'focus'
    currentCycle.value = 1
    phaseStartedAt.value = 0
    pausedAt.value = 0
    pausedDuration.value = 0
    now.value = Date.now()
    removeStorageValue(SESSION_STORAGE_KEY)
  }

  function persistSession() {
    if (status.value === 'idle') {
      removeStorageValue(SESSION_STORAGE_KEY)
      return
    }

    writeStorageValue(SESSION_STORAGE_KEY, JSON.stringify({
      status: status.value,
      phase: phase.value,
      currentCycle: currentCycle.value,
      phaseStartedAt: phaseStartedAt.value,
      pausedAt: pausedAt.value,
      pausedDuration: pausedDuration.value,
    }))
  }

  return {
    settings,
    records,
    status,
    phase,
    currentCycle,
    remainingMs,
    progressPercent,
    phaseLabel,
    statusLabel,
    updateSettings,
    start,
    pause,
    resume,
    reset,
    completeCurrentPhase,
    skipCurrentPhase,
    refresh,
    resetTodayRecords,
  }
})

function getPhaseDurationMs(phase: PomodoroPhase, settings: PomodoroSettings) {
  const minutes = phase === 'focus' ? settings.focusMinutes : settings.restMinutes
  return minutes * 60 * 1000
}

function clampMinute(value: number) {
  if (!Number.isFinite(value)) {
    return 25
  }

  return Math.min(180, Math.max(1, Math.round(value)))
}

function clampCycle(value: number) {
  if (!Number.isFinite(value)) {
    return 4
  }

  return Math.min(12, Math.max(1, Math.round(value)))
}

function readSettings(): PomodoroSettings {
  try {
    const rawValue = readStorageValue(SETTINGS_STORAGE_KEY)
    const parsed = rawValue ? JSON.parse(rawValue) as Partial<PomodoroSettings> : {}

    return {
      focusMinutes: clampMinute(parsed.focusMinutes ?? defaultSettings.focusMinutes),
      restMinutes: clampMinute(parsed.restMinutes ?? defaultSettings.restMinutes),
      cycles: clampCycle(parsed.cycles ?? defaultSettings.cycles),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : defaultSettings.soundEnabled,
      notificationEnabled: typeof parsed.notificationEnabled === 'boolean'
        ? parsed.notificationEnabled
        : defaultSettings.notificationEnabled,
      autoStartNextPhase: typeof parsed.autoStartNextPhase === 'boolean'
        ? parsed.autoStartNextPhase
        : defaultSettings.autoStartNextPhase,
    }
  } catch {
    return { ...defaultSettings }
  }
}

function writeSettings(settings: PomodoroSettings) {
  writeStorageValue(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}

function readRecords(): PomodoroRecords {
  try {
    const rawValue = readStorageValue(RECORDS_STORAGE_KEY)
    const parsed = rawValue ? JSON.parse(rawValue) as Partial<PomodoroRecords> : {}

    return {
      date: typeof parsed.date === 'string' ? parsed.date : getTodayKey(),
      completedFocusCount: typeof parsed.completedFocusCount === 'number' ? parsed.completedFocusCount : 0,
      streakCount: typeof parsed.streakCount === 'number' ? parsed.streakCount : 0,
      totalFocusMinutes: typeof parsed.totalFocusMinutes === 'number' ? parsed.totalFocusMinutes : 0,
      lastCompletedAt: typeof parsed.lastCompletedAt === 'string' ? parsed.lastCompletedAt : '',
    }
  } catch {
    return createEmptyRecords()
  }
}

function writeRecords(records: PomodoroRecords) {
  writeStorageValue(RECORDS_STORAGE_KEY, JSON.stringify(records))
}

function normalizeRecords(records: PomodoroRecords) {
  if (records.date === getTodayKey()) {
    return records
  }

  return {
    date: getTodayKey(),
    completedFocusCount: 0,
    streakCount: 0,
    totalFocusMinutes: 0,
    lastCompletedAt: records.lastCompletedAt,
  }
}

function createEmptyRecords(): PomodoroRecords {
  return {
    date: getTodayKey(),
    completedFocusCount: 0,
    streakCount: 0,
    totalFocusMinutes: 0,
    lastCompletedAt: '',
  }
}

function readSession(): PomodoroSession {
  try {
    const rawValue = readStorageValue(SESSION_STORAGE_KEY)
    const parsed = rawValue ? JSON.parse(rawValue) as Partial<PomodoroSession> : {}
    const status = parsed.status === 'running' || parsed.status === 'paused' ? parsed.status : 'idle'
    const phase = parsed.phase === 'rest' ? 'rest' : 'focus'

    if (status === 'idle' || typeof parsed.phaseStartedAt !== 'number' || parsed.phaseStartedAt <= 0) {
      return createIdleSession()
    }

    if (status === 'paused' && (typeof parsed.pausedAt !== 'number' || parsed.pausedAt <= 0)) {
      return createIdleSession()
    }

    return {
      status,
      phase,
      currentCycle: clampCycle(parsed.currentCycle ?? 1),
      phaseStartedAt: typeof parsed.phaseStartedAt === 'number' ? parsed.phaseStartedAt : 0,
      pausedAt: typeof parsed.pausedAt === 'number' ? parsed.pausedAt : 0,
      pausedDuration: typeof parsed.pausedDuration === 'number' ? parsed.pausedDuration : 0,
    }
  } catch {
    return createIdleSession()
  }
}

function createIdleSession(): PomodoroSession {
  return {
    status: 'idle',
    phase: 'focus',
    currentCycle: 1,
    phaseStartedAt: 0,
    pausedAt: 0,
    pausedDuration: 0,
  }
}

function getTodayKey() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const date = String(now.getDate()).padStart(2, '0')

  return `${year}-${month}-${date}`
}
