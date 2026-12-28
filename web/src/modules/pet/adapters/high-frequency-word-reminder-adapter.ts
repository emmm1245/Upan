// 这个文件把英语高频生词转换为智能伙伴不定时气泡事件。
import { onBeforeUnmount, watch } from 'vue'

import type { EnglishHighFrequencyWord } from '../../../app/api/english'
import { useEnglishHighFrequencyWordStore } from '../../../app/store/english-high-frequency-word'
import { emitPetEvent } from '../runtime/pet-event-bus'
import {
  usePetSettingsStore,
  type PetHighFrequencyWordReminderFrequency,
} from '../settings/pet-settings-store'

const REMINDER_INTERVAL_MS: Record<PetHighFrequencyWordReminderFrequency, number> = {
  low: 30 * 60 * 1000,
  medium: 15 * 60 * 1000,
  high: 5 * 60 * 1000,
  extreme: 1 * 60 * 1000,
}
const BUBBLE_TTL_MS = 7_000

export function useHighFrequencyWordReminderAdapter() {
  const settingsStore = usePetSettingsStore()
  const wordStore = useEnglishHighFrequencyWordStore()
  let timer: number | undefined

  function clearReminderTimer() {
    window.clearTimeout(timer)
    timer = undefined
  }

  function scheduleNextReminder() {
    clearReminderTimer()

    if (!settingsStore.highFrequencyWordReminderEnabled) {
      return
    }

    const delayMs = REMINDER_INTERVAL_MS[settingsStore.highFrequencyWordReminderFrequency]

    timer = window.setTimeout(() => {
      void emitWordReminder('next')
    }, delayMs)
  }

  async function emitWordReminder(mode: 'current' | 'next') {
    if (!settingsStore.highFrequencyWordReminderEnabled) {
      return
    }

    let word = mode === 'current'
      ? wordStore.getCurrentOrNextWord()
      : wordStore.pickNextWord()

    if (!word) {
      await wordStore.refreshHighFrequencyWords()

      if (!settingsStore.highFrequencyWordReminderEnabled) {
        return
      }

      word = wordStore.getCurrentOrNextWord()
    }

    if (word) {
      emitPetEvent({
        source: 'english-word',
        kind: 'review',
        bubbleText: formatWordBubbleText(word),
        ttlMs: BUBBLE_TTL_MS,
      })
    }

    scheduleNextReminder()
  }

  const stopWatch = watch(
    () => settingsStore.highFrequencyWordReminderEnabled,
    (enabled, previousEnabled) => {
      if (!enabled) {
        clearReminderTimer()
        return
      }

      if (previousEnabled === false) {
        void emitWordReminder('current')
        return
      }

      scheduleNextReminder()
    },
    { immediate: true },
  )
  const stopFrequencyWatch = watch(
    () => settingsStore.highFrequencyWordReminderFrequency,
    () => {
      if (settingsStore.highFrequencyWordReminderEnabled) {
        scheduleNextReminder()
      }
    },
  )

  onBeforeUnmount(() => {
    clearReminderTimer()
    stopWatch()
    stopFrequencyWatch()
  })
}

function formatWordBubbleText(word: EnglishHighFrequencyWord) {
  return `${word.word} · ${word.translate}`
}
