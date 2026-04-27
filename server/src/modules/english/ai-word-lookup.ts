// 这个文件用于封装英语模块的 AI 查词兜底逻辑。
import type { EnglishWordLookupOutput } from '../ai/schemas'
import { generateAiText, streamAiText } from '../ai/generate'

const ENGLISH_WORD_LOOKUP_SYSTEM_PROMPT = [
  '你是智能英语词典。',
  '判断输入内容是否为有效单词或短语。',
  '若有效：第1行只能是1；第2行返回词性缩写(例如n.)+中文释义。多个词性和释义无需换行；若输入是短语则无需词性。',
  '若无效：只返回第1行0。',
  '严格按固定协议返回，不要解释，禁用md语法。',
].join(' ')
const ENGLISH_WORD_LOOKUP_MAX_OUTPUT_TOKENS = 100
const ENGLISH_WORD_LOOKUP_REASONING_PREFERENCE = {
  enabled: false,
  effort: 'minimal',
} as const

export const INVALID_WORD_MESSAGE = '不是有效英文单词或常见固定短语。'

export type EnglishWordLookupStreamEvent =
  | {
    type: 'status'
    isValidWord: boolean
  }
  | {
    type: 'word'
    text: string
  }
  | {
    type: 'translate'
    text: string
  }
  | {
    type: 'done'
    result: EnglishWordLookupOutput
  }

export async function lookupEnglishWordByAi(word: string): Promise<EnglishWordLookupOutput> {
  const result = await generateAiText('english.word-lookup', {
    system: ENGLISH_WORD_LOOKUP_SYSTEM_PROMPT,
    prompt: buildEnglishWordLookupPrompt(word),
    maxOutputTokens: ENGLISH_WORD_LOOKUP_MAX_OUTPUT_TOKENS,
    reasoningPreference: ENGLISH_WORD_LOOKUP_REASONING_PREFERENCE,
  })

  return parseEnglishWordLookupText(word, result.text)
}

function buildEnglishWordLookupPrompt(word: string) {
  return `${word}`
}

function parseEnglishWordLookupText(word: string, text: string): EnglishWordLookupOutput {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const [statusLine, translateLine] = lines
  const normalizedWord = normalizeLookupWord(word)

  if (!statusLine) {
    throw new Error('AI 查词返回格式不完整。')
  }

  const status = statusLine

  if (status !== '1' && status !== '0') {
    throw new Error('AI 查词返回格式不正确。')
  }

  if (status === '1' && !translateLine) {
    throw new Error('AI 查词返回格式不完整。')
  }

  return {
    isValidWord: status === '1',
    word: normalizedWord,
    translate: status === '1' ? translateLine! : INVALID_WORD_MESSAGE,
  }
}

export async function streamEnglishWordLookupByAi(
  word: string,
  onEvent: (event: EnglishWordLookupStreamEvent) => void,
) {
  const result = streamAiText('english.word-lookup', {
    system: ENGLISH_WORD_LOOKUP_SYSTEM_PROMPT,
    prompt: buildEnglishWordLookupPrompt(word),
    maxOutputTokens: ENGLISH_WORD_LOOKUP_MAX_OUTPUT_TOKENS,
    reasoningPreference: ENGLISH_WORD_LOOKUP_REASONING_PREFERENCE,
  })

  let buffer = ''
  const normalizedWord = normalizeLookupWord(word)
  let translate = ''
  let status: '1' | '0' | null = null

  for await (const chunk of result.textStream) {
    buffer += chunk

    while (true) {
      if (!status) {
        const newlineIndex = buffer.indexOf('\n')

        if (newlineIndex === -1) {
          break
        }

        const firstLine = buffer.slice(0, newlineIndex).replace(/\r/g, '').trim()
        buffer = buffer.slice(newlineIndex + 1)

        if (firstLine !== '1' && firstLine !== '0') {
          throw new Error('AI 查词返回格式不正确。')
        }

        status = firstLine
        onEvent({
          type: 'status',
          isValidWord: status === '1',
        })

        if (status === '0') {
          onEvent({
            type: 'word',
            text: normalizedWord,
          })

          const invalidResult = {
            isValidWord: false,
            word: normalizedWord,
            translate: INVALID_WORD_MESSAGE,
          } satisfies EnglishWordLookupOutput

          onEvent({
            type: 'done',
            result: invalidResult,
          })

          return invalidResult
        }

        onEvent({
          type: 'word',
          text: normalizedWord,
        })
      }

      const nextChunk = buffer
      buffer = ''

      if (!nextChunk) {
        break
      }

      translate += nextChunk
      onEvent({
        type: 'translate',
        text: nextChunk,
      })
    }
  }

  if (!status) {
    const finalStatus = buffer.replace(/\r/g, '').trim()

    if (finalStatus === '0') {
      onEvent({
        type: 'status',
        isValidWord: false,
      })

      onEvent({
        type: 'word',
        text: normalizedWord,
      })

      const invalidResult = {
        isValidWord: false,
        word: normalizedWord,
        translate: INVALID_WORD_MESSAGE,
      } satisfies EnglishWordLookupOutput

      onEvent({
        type: 'done',
        result: invalidResult,
      })

      return invalidResult
    }
  }

  if (status !== '1') {
    throw new Error('AI 查词返回格式不完整。')
  }

  const finalTranslate = `${translate}${buffer}`.replace(/\r/g, '').trim()

  if (!finalTranslate) {
    throw new Error('AI 查词返回格式不完整。')
  }

  const finalResult = {
    isValidWord: true,
    word: normalizedWord,
    translate: finalTranslate,
  } satisfies EnglishWordLookupOutput

  onEvent({
    type: 'done',
    result: finalResult,
  })

  return finalResult
}

function normalizeLookupWord(word: string) {
  return word.trim().toLowerCase()
}
