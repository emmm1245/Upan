// 这个文件用于播放番茄钟提醒音效。
type AudioContextConstructor = typeof AudioContext

let audioContext: AudioContext | null = null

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

export async function playPomodoroSound() {
  const context = getAudioContext()

  if (!context) {
    return false
  }

  if (context.state === 'suspended') {
    await context.resume()
  }

  playTone(context, { frequency: 523, startAt: 0.02, duration: 0.4, wave: 'triangle', volume: 0.5 })
  playTone(context, { frequency: 659, startAt: 0.48, duration: 0.4, wave: 'triangle', volume: 0.48 })
  playTone(context, { frequency: 784, startAt: 0.94, duration: 0.4, wave: 'triangle', volume: 0.48 })
  playTone(context, { frequency: 880, startAt: 1.4, duration: 0.72, wave: 'triangle', volume: 0.45 })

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
