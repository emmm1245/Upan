// 这个文件用于统一读写英语模块的高频生词边栏展示开关。
import { readStorageValue, writeStorageValue } from './storage'

const HIGH_FREQUENCY_WORD_SIDER_STORAGE_KEY = 'upan.english.high-frequency-word-sider'

export function readEnglishHighFrequencyWordSiderEnabled() {
  return readStorageValue(HIGH_FREQUENCY_WORD_SIDER_STORAGE_KEY) === 'true'
}

export function writeEnglishHighFrequencyWordSiderEnabled(value: boolean) {
  writeStorageValue(HIGH_FREQUENCY_WORD_SIDER_STORAGE_KEY, value ? 'true' : 'false')
}
