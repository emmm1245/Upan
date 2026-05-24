// 这个文件用于按通用模块知识点逐条流式生成敏感度测试卡片。
import { generateAiText, streamAiText } from '../ai/generate'
import { getGenericPointSensitivityFeatureKey, listGenericPoints } from './repository'

type GenericSensitivityPreset =
  | 'yesterday'
  | 'latest-10'
  | 'random-3'
  | 'recent-3d-random-10'
  | 'recent-7d-random-15'
  | 'today'

type GenericSensitivitySourcePoint = {
  id: string
  contentMd: string
  tagNames: string[]
}

export type GenericPointSensitivityCard = {
  id: string
  pointId: string
  question: string
  answer: string
  pointContentMd: string
  tagNames: string[]
}

export type GenericPointSensitivityStreamEvent =
  | {
    type: 'stage'
    step: 'started'
    totalPlanned: number
  }
  | {
    type: 'card'
    card: GenericPointSensitivityCard
  }
  | {
    type: 'item-error'
    pointId: string
    message: string
  }
  | {
    type: 'done'
    totalPlanned: number
    generatedCount: number
    skippedCount: number
  }

const GENERIC_POINT_SENSITIVITY_SYSTEM_PROMPT = [
  '你是一位严谨的学习知识点敏感度训练助手。',
  '你的任务不是出题计算，而是做条件反射训练。',
  '问题要短，答案要准，优先训练“看到线索立刻想到什么”。',
].join(' ')
const GENERIC_POINT_SENSITIVITY_MAX_OUTPUT_TOKENS = 1000

const CARD_OUTPUT_PATTERN = /问题[:：]\s*([\s\S]*?)\n+答案[:：]\s*([\s\S]*)/i
const ITEM_STREAM_MAX_ATTEMPTS = 2

export async function streamGenericPointSensitivityCards(
  input: {
    moduleId: string
    moduleName: string
    preset: GenericSensitivityPreset
  },
  onEvent: (event: GenericPointSensitivityStreamEvent) => void,
) {
  const points = pickSourcePoints(input.moduleId, input.preset)

  if (points.length === 0) {
    throw new Error(
      input.preset === 'yesterday'
        ? '昨天还没有可用知识点，无法生成敏感度测试。'
        : input.preset === 'today'
          ? '今天还没有可用知识点，无法生成敏感度测试。'
          : '当前还没有可用知识点，无法生成敏感度测试。',
    )
  }

  let generatedCount = 0
  let skippedCount = 0

  onEvent({
    type: 'stage',
    step: 'started',
    totalPlanned: points.length,
  })

  for (const point of points) {
    try {
      const rawText = await generateSingleCardText({
        featureKey: getGenericPointSensitivityFeatureKey(input.moduleId),
        moduleName: input.moduleName,
        point,
      })
      const parsed = parseCardText(rawText)

      onEvent({
        type: 'card',
        card: {
          id: `${point.id}-${generatedCount + 1}`,
          pointId: point.id,
          question: parsed.question,
          answer: parsed.answer,
          pointContentMd: point.contentMd,
          tagNames: point.tagNames,
        },
      })
      generatedCount += 1
    } catch (error) {
      skippedCount += 1
      onEvent({
        type: 'item-error',
        pointId: point.id,
        message: error instanceof Error ? error.message : '该知识点生成失败，已跳过。',
      })
    }
  }

  onEvent({
    type: 'done',
    totalPlanned: points.length,
    generatedCount,
    skippedCount,
  })
}

function pickSourcePoints(moduleId: string, preset: GenericSensitivityPreset) {
  const allPoints = listGenericPoints(moduleId, {
    keyword: '',
    tagIds: [],
    dateRangeStart: '',
    dateRangeEnd: '',
  }).items

  if (preset === 'random-3') {
    return toSourcePoints(pickRandomItems(allPoints, 3))
  }

  if (preset === 'latest-10') {
    return toSourcePoints(allPoints.slice(0, 10))
  }

  if (preset === 'recent-3d-random-10') {
    return toSourcePoints(pickRandomItems(filterByRecordedRange(allPoints, getRecentDaysRange(3)), 10))
  }

  if (preset === 'recent-7d-random-15') {
    return toSourcePoints(pickRandomItems(filterByRecordedRange(allPoints, getRecentDaysRange(7)), 15))
  }

  if (preset === 'today') {
    return toSourcePoints(filterByRecordedRange(allPoints, getTodayRange()))
  }

  return toSourcePoints(filterByRecordedRange(allPoints, getYesterdayRange()))
}

async function generateSingleCardText(input: {
  featureKey: string
  moduleName: string
  point: GenericSensitivitySourcePoint
}) {
  let lastError: unknown = null

  for (let attempt = 1; attempt <= ITEM_STREAM_MAX_ATTEMPTS; attempt += 1) {
    try {
      const result = streamAiText(input.featureKey, {
        system: GENERIC_POINT_SENSITIVITY_SYSTEM_PROMPT,
        prompt: buildPointSensitivityPrompt(input),
        maxOutputTokens: GENERIC_POINT_SENSITIVITY_MAX_OUTPUT_TOKENS,
      })
      let text = ''

      for await (const chunk of result.textStream) {
        text += chunk
      }

      text = text.trim()

      if (!text) {
        throw new Error('AI 没有返回可用卡片内容。')
      }

      return text
    } catch (error) {
      lastError = error
    }
  }

  const fallback = await generateAiText(input.featureKey, {
    system: GENERIC_POINT_SENSITIVITY_SYSTEM_PROMPT,
    prompt: buildPointSensitivityPrompt(input),
    maxOutputTokens: GENERIC_POINT_SENSITIVITY_MAX_OUTPUT_TOKENS,
  }).catch((error) => {
    throw error instanceof Error
      ? error
      : new Error(lastError instanceof Error ? lastError.message : '该知识点生成失败，已跳过。')
  })

  if (!fallback.text.trim()) {
    throw new Error('AI 没有返回可用卡片内容。')
  }

  return fallback.text
}

function buildPointSensitivityPrompt(input: {
  moduleName: string
  point: GenericSensitivitySourcePoint
}) {
  return [
    `请基于下面这条「${input.moduleName}」模块知识点，生成 1 张“知识点敏感度测试”卡片。`,
    '目标是训练用户看到关键词、条件、场景或表述时，立刻想到相关概念、规则、步骤、判断依据、易错点或典型用法。',
    '',
    '输出规则：',
    '- 只允许输出两段。',
    '- 第一段必须以“问题：”开头。',
    '- 第二段必须以“答案：”开头。',
    '- 问题必须简短直接，像老师抽问。',
    '- 答案必须简短、准确，先给关键词，再补一句极简说明。',
    '- 不要出成计算题、证明题、选择题或长篇开放题。',
    '- 不要输出标题、序号、补充说明、markdown 列表或代码块。',
    '- 如果内容包含公式，公式包裹用"$"法则。',
    '- 问题优先使用“看到……应该想到什么？”、“遇到……优先检查什么？”、“出现……通常联想到什么规则？”这类联想式问法。',
    '',
    `标签：${input.point.tagNames.join('、') || '无'}`,
    '知识点内容：',
    input.point.contentMd,
  ].join('\n')
}

function parseCardText(rawText: string) {
  const cleaned = rawText.trim().replace(/^```[\w-]*\s*/i, '').replace(/\s*```$/, '')
  const matched = cleaned.match(CARD_OUTPUT_PATTERN)

  if (!matched) {
    throw new Error('AI 返回格式不符合“问题/答案”要求。')
  }

  const question = matched[1]?.trim() ?? ''
  const answer = matched[2]?.trim() ?? ''

  if (!question || !answer) {
    throw new Error('AI 返回的卡片内容不完整。')
  }

  return {
    question,
    answer,
  }
}

function getYesterdayRange() {
  const now = new Date()
  const start = new Date(now)
  start.setDate(start.getDate() - 1)
  start.setHours(0, 0, 0, 0)

  const end = new Date(start)
  end.setHours(23, 59, 59, 999)

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  }
}

function getTodayRange() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)

  const end = new Date(start)
  end.setHours(23, 59, 59, 999)

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  }
}

function getRecentDaysRange(days: number) {
  const end = new Date()
  end.setHours(23, 59, 59, 999)

  const start = new Date(end)
  start.setDate(start.getDate() - (days - 1))
  start.setHours(0, 0, 0, 0)

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  }
}

function filterByRecordedRange<T extends { recordedAt: string }>(
  items: T[],
  range: { start: string; end: string },
) {
  return items.filter((item) => item.recordedAt >= range.start && item.recordedAt <= range.end)
}

function pickRandomItems<T>(items: T[], count: number) {
  const shuffled = [...items]

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const current = shuffled[index]!
    shuffled[index] = shuffled[swapIndex]!
    shuffled[swapIndex] = current
  }

  return shuffled.slice(0, count)
}

function toSourcePoints(
  items: Array<{
    id: string
    contentMd: string
    tags: Array<{ name: string }>
  }>,
) {
  return items.map((item) => ({
    id: item.id,
    contentMd: item.contentMd,
    tagNames: item.tags.map((tag) => tag.name),
  }))
}
