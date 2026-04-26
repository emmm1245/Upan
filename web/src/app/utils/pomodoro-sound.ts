// 这个文件用于播放番茄钟提醒音效。
type AudioContextConstructor = typeof AudioContext

let audioContext: AudioContext | null = null

export type PomodoroSoundType = 'soft' | 'clear' | 'gentle'

export async function unlockPomodoroSound() {
  const context = getAudioContext()

  if (!context) {
    return false
  }

  if (context.state === 'suspended') {
    await context.resume()
  }

  return context.state === 'running'
}

export async function playPomodoroSound(type: PomodoroSoundType = 'clear') {
  const context = getAudioContext()

  if (!context) {
    return false
  }

  if (context.state === 'suspended') {
    await context.resume()
  }

  if (type === 'soft') {
    playTone(context, { frequency: 587, startAt: 0.02, duration: 0.85, wave: 'sine', volume: 0.09 })
  } else if (type === 'gentle') {
    playTone(context, { frequency: 523, startAt: 0.02, duration: 0.55, wave: 'triangle', volume: 0.08 })
    playTone(context, { frequency: 659, startAt: 0.68, duration: 0.7, wave: 'triangle', volume: 0.08 })
  } else {
    playTone(context, { frequency: 523, startAt: 0.02, duration: 0.42, wave: 'triangle', volume: 0.1 })
    playTone(context, { frequency: 659, startAt: 0.5, duration: 0.42, wave: 'triangle', volume: 0.09 })
    playTone(context, { frequency: 784, startAt: 0.98, duration: 0.78, wave: 'triangle', volume: 0.08 })
  }

  return true
}

function getAudioContext() {
  if (audioContext) {
    return audioContext
  }

  const AudioContextClass: AudioContextConstructor | undefined =
    window.AudioContext || (window as Window & {
      webkitAudioContext?: AudioContextConstructor
    }).webkitAudioContext

  if (!AudioContextClass) {
    return null
  }

  audioContext = new AudioContextClass()
  return audioContext
}

function playTone(
  context: AudioContext,
  options: {
    frequency: number
    startAt: number
    duration: number
    wave: OscillatorType
    volume: number
  },
) {
  const startTime = context.currentTime + options.startAt
  const stopTime = startTime + options.duration
  const oscillator = context.createOscillator()
  const gain = context.createGain()

  oscillator.type = options.wave
  oscillator.frequency.setValueAtTime(options.frequency, startTime)
  gain.gain.setValueAtTime(0.0001, startTime)
  gain.gain.exponentialRampToValueAtTime(options.volume, startTime + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(startTime)
  oscillator.stop(stopTime + 0.02)
}
