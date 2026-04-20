// 这个文件用于封装英语模块的 AI 文章生成与流式编排逻辑。
import { generateAiObjectWithFallback, generateAiText, streamAiText } from '../ai/generate'
import { englishArticleOutputSchema } from '../ai/schemas'

const ENGLISH_ARTICLE_SYSTEM_PROMPT = [
  '你是一位擅长生成考研英语风格阅读文章的英文写作助手。',
  '你的任务不是写学生作文，而是写出接近英美主流评论或分析类文章改写风格的英文短文。',
].join(' ')
const ARTICLE_STREAM_MAX_ATTEMPTS = 3

type EnglishArticleAiInput = {
  topic: string
  selectedWords: string[]
  length: 'short' | 'medium' | 'long'
  preferShiftedMeaning: boolean
  preferPolysemy: boolean
}

type EnglishArticleStage = 'english' | 'chinese'

export type EnglishArticleStreamEvent =
  | {
    type: 'stage'
    step: EnglishArticleStage
    status: 'started' | 'retrying' | 'fallback'
    attempt?: number
  }
  | {
    type: 'delta'
    step: EnglishArticleStage
    text: string
  }
  | {
    type: 'done'
    step: EnglishArticleStage
    text: string
    mode: 'stream' | 'non-stream-fallback' | 'non-stream-final-fallback'
    attempt: number
  }
  | {
    type: 'final'
    englishContent: string
    chineseContent: string
    wordCount: number
  }

export async function generateEnglishArticleByAi(input: EnglishArticleAiInput) {
  const prompt = buildEnglishArticlePrompt(input)
  const fallbackPrompt = buildEnglishArticleFallbackPrompt(input)

  logEnglishArticlePrompt('structured', prompt)
  logEnglishArticlePrompt('structured-fallback', fallbackPrompt)

  const { object: article } = await generateAiObjectWithFallback('english.article-generate', {
    system: ENGLISH_ARTICLE_SYSTEM_PROMPT,
    prompt,
    fallbackPrompt,
    schema: englishArticleOutputSchema,
    schemaName: 'english_article',
    schemaDescription: '考研风格英语文章及整篇中文翻译。',
  })

  return {
    englishContent: article.englishContent,
    chineseContent: article.chineseContent,
    wordCount: countWords(article.englishContent),
  }
}

export async function streamEnglishArticleByAi(
  input: EnglishArticleAiInput,
  onEvent: (event: EnglishArticleStreamEvent) => void,
) {
  const englishPrompt = buildEnglishOnlyPrompt(input)

  logEnglishArticlePrompt('stream-english', englishPrompt)

  onEvent({
    type: 'stage',
    step: 'english',
    status: 'started',
  })

  const englishResult = await generateArticleStageWithRetry({
    step: 'english',
    emptyMessage: 'AI 没有返回可用英文内容。',
    prompt: englishPrompt,
    onEvent,
  })

  onEvent({
    type: 'stage',
    step: 'chinese',
    status: 'started',
  })

  const chineseResult = await generateArticleStageWithRetry({
    step: 'chinese',
    emptyMessage: 'AI 没有返回可用中文内容。',
    prompt: buildChineseTranslationPrompt(englishResult.text),
    onEvent,
  })

  const finalResult = {
    englishContent: englishResult.text,
    chineseContent: chineseResult.text,
    wordCount: countWords(englishResult.text),
  }

  onEvent({
    type: 'final',
    ...finalResult,
  })

  return finalResult
}

function buildEnglishArticlePrompt(input: EnglishArticleAiInput) {
  const topicInstruction = buildTopicInstruction(input.topic)
  const styleInstruction = buildArticleStyleInstruction()
  const wordCoverageInstruction = buildWordCoverageInstruction()
  const wordUsageInstruction = buildWordUsageInstruction(input)

  return [
    '请写一篇高质量的英文文章，并提供完整的中文翻译。',
    '要求：',
    `- ${buildLengthInstruction(input.length)}`,
    ...styleInstruction,
    ...wordCoverageInstruction,
    '- 文章正文中不要加标题。',
    '用词偏好：',
    ...wordUsageInstruction,
    '- 只返回有效的JSON。',
    '- JSON必须恰好包含两个字符串字段：englishContent 和 chineseContent。',
    '- 不要用markdown代码块包裹JSON。不要md语法。',
    topicInstruction,
    `必须使用的生词：${input.selectedWords.join('、')}`,
  ].join('\n')
}

function buildEnglishArticleFallbackPrompt(input: EnglishArticleAiInput) {
  const topicInstruction = buildTopicInstruction(input.topic)
  const styleInstruction = buildArticleStyleInstruction()
  const wordCoverageInstruction = buildWordCoverageInstruction()
  const wordUsageInstruction = buildWordUsageInstruction(input)

  return [
    '请写一篇高质量的英文文章，并提供完整的中文翻译。',
    '只返回有效的JSON。',
    'JSON必须恰好包含两个字符串字段：englishContent 和 chineseContent。',
    '不要返回markdown、代码块、解释或任何额外文本。',
    '要求：',
    `- ${buildLengthInstruction(input.length)}`,
    ...styleInstruction,
    ...wordCoverageInstruction,
    '- 文章正文中不要加标题。',
    '用词偏好：',
    ...wordUsageInstruction,
    topicInstruction,
    `必须使用的生词：${input.selectedWords.join('、')}`,
    'JSON格式示例：',
    '{"englishContent":"...","chineseContent":"..."}',
  ].join('\n')
}

function buildEnglishOnlyPrompt(input: EnglishArticleAiInput) {
  const topicInstruction = buildTopicInstruction(input.topic)
  const styleInstruction = buildArticleStyleInstruction()
  const wordCoverageInstruction = buildWordCoverageInstruction()
  const wordUsageInstruction = buildWordUsageInstruction(input)

  return [
    '请写一篇高质量的英文文章，只需要英文部分。',
    '要求：',
    `- ${buildLengthInstruction(input.length)}`,
    ...styleInstruction,
    ...wordCoverageInstruction,
    '- 不要添加标题、列表、markdown、解释或任何额外说明。',
    '用词偏好：',
    ...wordUsageInstruction,
    topicInstruction,
    `必须尽量使用的生词：${input.selectedWords.join('、')}`,
  ].join('\n')
}

function buildChineseTranslationPrompt(englishContent: string) {
  return [
    '请将以下英文文章翻译成流畅、完整的中文。',
    '要求：',
    '- 只返回中文翻译。',
    '- 保持意思完整准确。',
    '- 尽量保持与原文段落对应，段落数尽量一致。',
    '- 不要添加标题、注释、markdown或解释。',
    '英文文章：',
    englishContent,
  ].join('\n')
}

function countWords(content: string) {
  return content.trim().split(/\s+/).filter(Boolean).length
}

function buildLengthInstruction(length: EnglishArticleAiInput['length']) {
  if (length === 'short') {
    return '文章长度控制在约 250 词。'
  }

  if (length === 'long') {
    return '文章长度控制在约 450 词。'
  }

  return '文章长度控制在约 350 词。'
}

function buildTopicInstruction(topic: string) {
  return topic.trim()
    ? `主题方向：${topic}`
    : '主题方向：请自行选择一个适合考研阅读的常见主题，如教育、科技、文化、社会发展、环境、公共责任或个人成长。不要讨论"默认"、"随机"或指令本身的含义。'
}

function buildArticleStyleInstruction() {
  return [
    '- 整体文风应接近考研英语阅读中常见的外刊改写文：自然、克制、成熟、紧凑。',
    '- 文章应更像英美评论类或分析类短文，而不是学生议论文、演讲稿或励志短文。',
    '- 语气保持冷静、客观、适度克制，可以表达判断，但不要喊口号，不要空泛升华，不要直接说教。',
    '- 开头尽量从一个现实议题、社会现象、研究发现、行为变化或公共讨论切入，不要一上来直接空泛表态。',
    '- 中间围绕现象背后的原因、影响、张力、限制或变化展开分析，不要写成简单并列分点。',
    '- 结尾用自然、克制的方式收束全文，不要生硬总结，不要套用模板化结论。',
    '- 句子以自然的中长句为主，可适度穿插短句收束节奏；允许使用从句、插入语、非谓语等结构，但整体必须流畅、清晰、可读。',
    '- 用词应准确、成熟，优先选择常见但表达力强的词和搭配，不要为了显得高级而刻意堆砌生僻词。',
    '- 避免中文议论文翻译腔、模板作文腔、鸡汤腔、口号腔和过度工整的排比表达。',
  ]
}

function buildWordCoverageInstruction() {
  return [
    '- 默认应覆盖全部或绝大多数提供的生词，并让这些词真正融入上下文，不要单独标记。',
    '- 生词应尽量分散融入全文，避免集中堆砌或生硬拼接。',
    '- 只有当个别生词会明显破坏语义、搭配或文章自然度时，才允许极少量放弃，但整体上仍应尽最大可能覆盖。',
  ]
}

function buildWordUsageInstruction(input: Pick<EnglishArticleAiInput, 'preferShiftedMeaning' | 'preferPolysemy'>) {
  if (!input.preferShiftedMeaning && !input.preferPolysemy) {
    return [
      '- 以自然、准确、常见的方式使用这些单词。',
    ]
  }

  if (input.preferShiftedMeaning && input.preferPolysemy) {
    return [
      '- 在不破坏自然表达的前提下，尽量在提供的生词中体现“熟词生义”现象。若某些常见词适合使用较非常见但仍准确的义项，可优先采用该义项。',
      '- 在不破坏自然表达的前提下，尽量在提供的生词中体现“一词多义”现象。若合适，可让部分词在不同语境中自然展现不同义项或语义层次。',
      '- 若上下文合适，可优先选择既能体现熟词生义、又能自然展示多义变化的词，但不能为了展示词义变化而牺牲整篇文章质量。',
    ]
  }

  if (input.preferShiftedMeaning) {
    return [
      '- 在不破坏自然表达的前提下，优先在提供的生词中体现“熟词生义”现象。若某些常见词适合使用较非常见但仍准确的义项，可优先采用该义项。',
    ]
  }

  return [
    '- 在不破坏自然表达的前提下，优先在提供的生词中体现“一词多义”现象。若合适，可让部分词在不同语境中自然展现不同义项或语义层次，避免机械重复。',
  ]
}

function logEnglishArticlePrompt(stage: 'structured' | 'structured-fallback' | 'stream-english', prompt: string) {
  console.info(`[AI][english.article-generate][prompt:${stage}]`)
  console.info(prompt)
}

async function generateArticleStageWithRetry(options: {
  step: EnglishArticleStage
  emptyMessage: string
  prompt: string
  onEvent: (event: EnglishArticleStreamEvent) => void
}) {
  let lastError: unknown = null

  for (let attempt = 1; attempt <= ARTICLE_STREAM_MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      options.onEvent({
        type: 'stage',
        step: options.step,
        status: 'retrying',
        attempt,
      })
    }

    try {
      const result = streamAiText('english.article-generate', {
        system: ENGLISH_ARTICLE_SYSTEM_PROMPT,
        prompt: options.prompt,
      })
      let text = ''

      for await (const chunk of result.textStream) {
        text += chunk
        options.onEvent({
          type: 'delta',
          step: options.step,
          text: chunk,
        })
      }

      text = text.trim()

      if (!text) {
        throw new Error(options.emptyMessage)
      }

      const stageResult = {
        text,
        mode: result.mode,
        attempt,
      } as const

      options.onEvent({
        type: 'done',
        step: options.step,
        ...stageResult,
      })

      return stageResult
    } catch (error) {
      lastError = error
      console.warn('[AI][english.article-generate] stream attempt failed', {
        step: options.step,
        attempt,
        error: error instanceof Error ? error.message : error,
      })
    }
  }

  options.onEvent({
    type: 'stage',
    step: options.step,
    status: 'fallback',
  })

  try {
    const fallbackResult = await generateAiText('english.article-generate', {
      system: ENGLISH_ARTICLE_SYSTEM_PROMPT,
      prompt: options.prompt,
    })
    const text = fallbackResult.text.trim()

    if (!text) {
      throw new Error(options.emptyMessage)
    }

    const stageResult = {
      text,
      mode: 'non-stream-final-fallback' as const,
      attempt: ARTICLE_STREAM_MAX_ATTEMPTS + 1,
    }

    options.onEvent({
      type: 'delta',
      step: options.step,
      text,
    })
    options.onEvent({
      type: 'done',
      step: options.step,
      ...stageResult,
    })

    return stageResult
  } catch (error) {
    console.warn('[AI][english.article-generate] fallback failed', {
      step: options.step,
      error: error instanceof Error ? error.message : error,
      lastError: lastError instanceof Error ? lastError.message : lastError,
    })

    throw error
  }
}
