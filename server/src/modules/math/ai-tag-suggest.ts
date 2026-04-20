// 这个文件用于封装数学模块的 AI 标签推荐与标签决策逻辑。
import { z } from 'zod'

import { generateAiText } from '../ai/generate'
import { listMathTags, listMathTagsByNames } from './repository'

const MATH_TAG_SUGGEST_SYSTEM_PROMPT = [
  '你是一位严谨的数学学习助手。',
  '你的任务是根据输入内容推荐标签。',
  '你只能从提供的候选标签列表中选择标签。',
  '返回1到3个标签。',
  '只有当内容与标签明确匹配时才选择该标签。',
  '不要为了凑满数量而添加标签。',
  '不要编造新标签。',
].join(' ')
const MATH_TAG_SUGGEST_MAX_OUTPUT_TOKENS = 50

export async function suggestMathTagsByAi(input: {
  contentMd: string
  answerMd?: string
  candidateTagNames: string[]
}) {
  if (input.candidateTagNames.length === 0) {
    return {
      tagNames: [],
      rawTags: [],
    }
  }

  const result = await generateAiText('math.tag-suggest', {
    system: MATH_TAG_SUGGEST_SYSTEM_PROMPT,
    prompt: buildMathTagSuggestPrompt(input),
    maxOutputTokens: MATH_TAG_SUGGEST_MAX_OUTPUT_TOKENS,
  })

  console.info('[AI][math.tag-suggest] 输出模式: 文本 JSON')

  const rawTags = parseMathTagSuggestText(result.text)
  const candidateSet = new Set(input.candidateTagNames)
  const filteredTags = Array.from(
    new Set(rawTags.filter((tag) => candidateSet.has(tag))),
  ).slice(0, 3)

  return {
    tagNames: filteredTags,
    rawTags,
  }
}

export async function resolveMathTagSuggestionByAi(input: {
  contentMd: string
  answerMd: string
}) {
  const candidateTags = listMathTags()

  try {
    const suggestion = await suggestMathTagsByAi({
      contentMd: input.contentMd,
      answerMd: input.answerMd,
      candidateTagNames: candidateTags.map((tag) => tag.name),
    })
    const tagNames = suggestion.tagNames

    const tags = listMathTagsByNames(tagNames)

    console.info('[AI][math.tag-suggest] success:', true, 'tags:', tagNames, 'raw:', suggestion.rawTags)

    return {
      tagIds: tags.map((tag) => tag.id),
      tagNames: tags.map((tag) => tag.name),
      usedFallback: false,
    }
  } catch (error) {
    const raw = readAiRawOutput(error)

    console.info('[AI][math.tag-suggest] success:', false, 'tags:', [], 'raw:', raw)

    return {
      tagIds: [],
      tagNames: [],
      usedFallback: true,
    }
  }
}

function readAiRawOutput(error: unknown) {
  if (!(error instanceof Error)) {
    return String(error)
  }

  const aiError = error as Error & {
    text?: unknown
    cause?: unknown
  }

  if (typeof aiError.text === 'string' && aiError.text.trim()) {
    return aiError.text
  }

  if (aiError.cause instanceof Error && aiError.cause.message) {
    return aiError.cause.message
  }

  if (typeof aiError.cause === 'string' && aiError.cause.trim()) {
    return aiError.cause
  }

  return aiError.message
}

export async function resolveMathTagIdsForCreateByAi(input: {
  contentMd: string
  answerMd: string
  tagIds: string[]
  useAiTags: boolean
}) {
  if (!input.useAiTags) {
    return input.tagIds
  }

  const resolved = await resolveMathTagSuggestionByAi(input)

  if (resolved.usedFallback) {
    return input.tagIds
  }

  return resolved.tagIds
}

function buildMathTagSuggestPrompt(input: {
  contentMd: string
  answerMd?: string
  candidateTagNames: string[]
}) {
  return [
    '你的任务是从候选tag中挑选0到3个最匹配的tag。',
    '只返回JSON数组，例如 ["极限","导数与微分","定积分"]。',
    '如果没有明确匹配，返回[]。',
    '禁止返回解释、标题、代码块或额外文字。',
    '禁止编造标签。',
    '候选标签:',
    input.candidateTagNames.join('、'),
    '内容:',
    input.contentMd,
    input.answerMd ? `答案 / 解析:\n${input.answerMd}` : '',
  ].filter(Boolean).join('\n')
}

function parseMathTagSuggestText(rawText: string) {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
  const jsonText = extractJsonArray(cleaned)
  const parsed = JSON.parse(jsonText) as unknown
  const result = z.array(z.string()).max(3).safeParse(parsed)

  if (!result.success) {
    throw new Error('AI 标签推荐返回的 JSON 数组格式不正确。')
  }

  return result.data
}

function extractJsonArray(value: string) {
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
  }

  const arrayStart = value.indexOf('[')
  const arrayEnd = value.lastIndexOf(']')

  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    return value.slice(arrayStart, arrayEnd + 1)
  }

  throw new Error('AI 标签推荐返回内容里没有找到 JSON 数组。')
}
