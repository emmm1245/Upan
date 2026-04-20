// 这个文件用于统一读写英语模块的 AI 词典自动核查开关。
import { readStorageValue, writeStorageValue } from './storage'

const AUTO_CHECK_AI_DICTIONARY_STORAGE_KEY = 'upan.english.auto-check-ai-dictionary'

export function readEnglishAutoCheckAiDictionaryEnabled() {
  return readStorageValue(AUTO_CHECK_AI_DICTIONARY_STORAGE_KEY) === 'true'
}

export function writeEnglishAutoCheckAiDictionaryEnabled(value: boolean) {
  writeStorageValue(AUTO_CHECK_AI_DICTIONARY_STORAGE_KEY, value ? 'true' : 'false')
}
