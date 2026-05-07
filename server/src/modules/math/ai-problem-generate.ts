// 这个文件用于封装数学模块的 AI 出题素材整理与流式生成逻辑。
import { streamAiText } from '../ai/generate'
import { listMathMistakes, listMathPoints, listMathTagsByIds } from './repository'

type MathSourceMaterial = {
  id: string
  contentMd: string
  answerMd: string
  pitfallMd?: string
  tagNames: string[]
}

type MathProblemGenerateInput = {
  mode: 'point' | 'mistake'
  tagIds: string[]
  dateRangeStart: string
  dateRangeEnd: string
}

const MATH_PROBLEM_GENERATE_SYSTEM_PROMPT = [
  '你是一位严谨的考研数学练习助手。',
  '题目必须可解。',
  '答案与解析必须正确，且前后一致。',
].join(' ')

export type MathProblemGenerateStreamEvent =
  | {
    type: 'stage'
    step: 'question' | 'answer'
    status: 'started'
  }
  | {
    type: 'question-delta'
    text: string
  }
  | {
    type: 'answer-delta'
    text: string
  }
  | {
    type: 'final'
    item: {
      questionMd: string
      answerMd: string
      usedTagNames: string[]
      sourceType: 'point' | 'mistake'
      sourceIds: string[]
      references: Array<{
        id: string
        type: 'point' | 'mistake'
        contentMd: string
        answerMd: string
        pitfallMd: string
        tagNames: string[]
      }>
    }
  }

export async function streamMathProblemByAi(
  input: MathProblemGenerateInput,
  onEvent: (event: MathProblemGenerateStreamEvent) => void,
) {
  const materials = buildAiSourceMaterials(input.mode, input.tagIds, input.dateRangeStart, input.dateRangeEnd)
  const tagNames = listMathTagsByIds(input.tagIds).map((tag) => tag.name)
  const references = materials.map((material) => ({
    id: material.id,
    type: input.mode,
    contentMd: material.contentMd,
    answerMd: material.answerMd,
    pitfallMd: material.pitfallMd ?? '',
    tagNames: material.tagNames,
  }))

  onEvent({
    type: 'stage',
    step: 'question',
    status: 'started',
  })

  const streamed = generateMathProblemByAi({
    mode: input.mode,
    tagNames,
    materials,
  })

  let questionMd = ''

  for await (const chunk of streamed.question.textStream) {
    questionMd += chunk
    onEvent({
      type: 'question-delta',
      text: chunk,
    })
  }

  questionMd = questionMd.trim()

  if (!questionMd) {
    throw new Error('AI 没有返回可用题目。')
  }

  onEvent({
    type: 'stage',
    step: 'answer',
    status: 'started',
  })

  let answerMd = ''

  for await (const chunk of streamed.answer(questionMd).textStream) {
    answerMd += chunk
    onEvent({
      type: 'answer-delta',
      text: chunk,
    })
  }

  answerMd = answerMd.trim()

  if (!answerMd) {
    throw new Error('AI 没有返回可用答案解析。')
  }

  const finalItem = {
    questionMd,
    answerMd,
    usedTagNames: tagNames.slice(0, 3),
    sourceType: input.mode,
    sourceIds: [],
    references,
  }

  onEvent({
    type: 'final',
    item: finalItem,
  })

  return finalItem
}

function generateMathProblemByAi(input: {
  mode: 'point' | 'mistake'
  tagNames: string[]
  materials: MathSourceMaterial[]
}) {
  if (input.materials.length === 0) {
    throw new Error('当前条件下没有可用素材，无法生成 AI 题目。')
  }

  return {
    question: streamAiText('math.problem-generate', {
      system: MATH_PROBLEM_GENERATE_SYSTEM_PROMPT,
      prompt: buildMathQuestionPrompt(input),
    }),
    answer: (questionMd: string) => streamAiText('math.problem-generate', {
      system: MATH_PROBLEM_GENERATE_SYSTEM_PROMPT,
      prompt: buildMathAnswerPrompt(input, questionMd),
    }),
  }
}

function buildAiSourceMaterials(
  mode: 'point' | 'mistake',
  tagIds: string[],
  dateRangeStart: string,
  dateRangeEnd: string,
) {
  const items = mode === 'point'
    ? listMathPoints({ keyword: '', tagIds, dateRangeStart, dateRangeEnd }).items
    : listMathMistakes({ keyword: '', tagIds, dateRangeStart, dateRangeEnd }).items

  const selected = pickRandomItems(items, 5)

  return selected.map((item) => ({
    id: item.id,
    contentMd: item.contentMd,
    answerMd: item.answerMd,
    pitfallMd: item.pitfallMd,
    tagNames: item.tags.map((tag) => tag.name),
  }))
}

function pickRandomItems<T>(items: T[], count: number) {
  const shuffled = [...items]

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const current = shuffled[index]

    shuffled[index] = shuffled[swapIndex] as T
    shuffled[swapIndex] = current as T
  }

  return shuffled.slice(0, count)
}

function buildMathQuestionPrompt(input: {
  mode: 'point' | 'mistake'
  tagNames: string[]
  materials: MathSourceMaterial[]
}) {
  return [
    '请基于下面素材生成 1 道考研风格数学练习题。',
    '只返回题目正文，可使用 Markdown。',
    '不要返回答案、解析、标题、前言、后记或额外说明。',
    '',
    buildMathPromptCommonRules(),
    '',
    buildMathPromptMaterialSection(input),
  ].join('\n')
}

function buildMathAnswerPrompt(input: {
  mode: 'point' | 'mistake'
  tagNames: string[]
  materials: MathSourceMaterial[]
}, questionMd: string) {
  return [
    '请基于下面已经确定的题目，输出对应的答案与解析。',
    '只返回答案与解析正文，可使用 Markdown。',
    '不要重复题目，不要输出标题、前言或额外说明。',
    '',
    buildMathPromptCommonRules(),
    '',
    '题目：',
    questionMd,
    '',
    buildMathPromptMaterialSection(input),
  ].join('\n')
}

function buildMathPromptCommonRules() {
  return [
    '公式格式要求：',
    '- 行内公式一律使用 $...$。',
    '- 独立成行的公式一律使用 $$...$$。',
    '- 不要输出裸 TeX 命令；凡是公式都必须放进 $...$ 或 $$...$$。',
    '- 不要使用 \\(...\\) 和 \\[...\\]。',
    '',
    '内容要求：',
    '- 题目必须可解。',
    '- 答案与解析必须正确，且前后一致。',
    '你可以参考素材内容，但不必参考所有素材内容，挑选合适的部分参考即可;不需要提及素材内容索引，因为用户看不到素材。',
  ].join('\n')
}

function buildMathPromptMaterialSection(input: {
  mode: 'point' | 'mistake'
  tagNames: string[]
  materials: MathSourceMaterial[]
}) {
  return [
    `本次来源模式：${input.mode === 'point' ? '知识点' : '错题'}`,
    `优先标签：${input.tagNames.join('、') || '不限'}`,
    '可用素材：',
    input.materials.map((item, index) => [
      `### 素材 ${index + 1}`,
      `标签：${item.tagNames.join('、') || '无'}`,
      '内容：',
      item.contentMd,
      item.answerMd ? `答案 / 解析：\n${item.answerMd}` : '',
      item.pitfallMd ? `易错点：\n${item.pitfallMd}` : '',
    ].filter(Boolean).join('\n')).join('\n\n'),
  ].join('\n')
}
