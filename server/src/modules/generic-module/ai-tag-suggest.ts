// 这个文件用于封装通用模块的 AI 标签推荐与标签决策逻辑。
import { z } from 'zod'

import { generateAiText } from '../ai/generate'
import {
  getGenericTagSuggestFeatureKey,
  listGenericTags,
  listGenericTagsByNames,
} from './repository'

const GENERIC_TAG_SUGGEST_SYSTEM_PROMPT = [
  '你是一位严谨的学习资料整理助手。',
  '你的任务是根据输入内容推荐标签。',
  '你只能从提供的候选标签列表中选择标签。',
  '返回1到3个标签。',
  '只有当内容与标签明确匹配时才选择该标签。',
  '不要为了凑满数量而添加标签。',
  '不要编造新标签。',
].join(' ')
const GENERIC_TAG_SUGGEST_MAX_OUTPUT_TOKENS = 50

export async function resolveGenericTagSuggestionByAi(input: {
  moduleId: string
  contentMd: string
  answerMd: string
}) {
  const candidateTags = listGenericTags(input.moduleId)

  if (candidateTags.length === 0) {
    return {
      tagIds: [],
      tagNames: [],
      usedFallback: false,
    }
  }

  try {
    const result = await generateAiText(getGenericTagSuggestFeatureKey(input.moduleId), {
      system: GENERIC_TAG_SUGGEST_SYSTEM_PROMPT,
      prompt: buildGenericTagSuggestPrompt({
        contentMd: input.contentMd,
        answerMd: input.answerMd,
        candidateTagNames: candidateTags.map((tag) => tag.name),
      }),
      maxOutputTokens: GENERIC_TAG_SUGGEST_MAX_OUTPUT_TOKENS,
    })
    const rawTags = parseGenericTagSuggestText(result.text)
    const candidateSet = new Set(candidateTags.map((tag) => tag.name))
    const tagNames = Array.from(new Set(rawTags.filter((tag) => candidateSet.has(tag)))).slice(0, 3)
    const tags = listGenericTagsByNames(input.moduleId, tagNames)

    console.info('[AI][generic.tag-suggest] success:', true, 'module:', input.moduleId, 'tags:', tagNames, 'raw:', rawTags)

    return {
      tagIds: tags.map((tag) => tag.id),
      tagNames: tags.map((tag) => tag.name),
      usedFallback: false,
    }
  } catch (error) {
    const raw = readAiRawOutput(error)

    console.info('[AI][generic.tag-suggest] success:', false, 'module:', input.moduleId, 'tags:', [], 'raw:', raw)

    return {
      tagIds: [],
      tagNames: [],
      usedFallback: true,
    }
  }
}

export async function resolveGenericTagIdsForCreateByAi(input: {
  moduleId: string
  contentMd: string
  answerMd: string
  tagIds: string[]
  useAiTags: boolean
}) {
  if (!input.useAiTags) {
    return input.tagIds
  }

  const resolved = await resolveGenericTagSuggestionByAi(input)

  if (resolved.usedFallback) {
    return input.tagIds
  }

  return resolved.tagIds
}

function buildGenericTagSuggestPrompt(input: {
  contentMd: string
  answerMd?: string
  candidateTagNames: string[]
}) {
  return [
    '你的任务是从候选tag中挑选0到3个最匹配的tag。',
    '只返回JSON数组，例如 ["算法","数据结构","网络协议"]。',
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

function parseGenericTagSuggestText(rawText: string) {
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
