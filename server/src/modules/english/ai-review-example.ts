// 这个文件用于封装英语模块的 AI 背诵例句流式生成逻辑。
import { streamAiText } from '../ai/generate'

const ENGLISH_REVIEW_EXAMPLE_SYSTEM_PROMPT = '你是一位简洁的中英双语英语单词教练。'
const ENGLISH_REVIEW_EXAMPLE_MAX_OUTPUT_TOKENS = 50

export type EnglishReviewExampleStreamEvent =
  | {
    type: 'delta'
    text: string
  }
  | {
    type: 'done'
    text: string
    mode: 'stream' | 'non-stream-fallback'
  }

export async function streamEnglishReviewExampleByAi(
  word: string,
  onEvent: (event: EnglishReviewExampleStreamEvent) => void,
) {
  const result = streamAiText('english.review-example', {
    system: ENGLISH_REVIEW_EXAMPLE_SYSTEM_PROMPT,
    prompt: buildEnglishReviewExamplePrompt(word),
    maxOutputTokens: ENGLISH_REVIEW_EXAMPLE_MAX_OUTPUT_TOKENS,
  })
  let content = ''

  for await (const chunk of result.textStream) {
    content += chunk
    onEvent({
      type: 'delta',
      text: chunk,
    })
  }

  content = content.trim()

  if (!content) {
    throw new Error('AI 没有返回可用例句。')
  }

  onEvent({
    type: 'done',
    text: content,
    mode: result.mode,
  })

  return {
    text: content,
    mode: result.mode,
  }
}

function buildEnglishReviewExamplePrompt(word: string) {
  return [
    '请为记忆一个英文单词生成一条极简的双语例句。',
    '要求：',
    '- 只返回恰好2行。',
    '- 第1行：自然简短的中文句子。',
    '- 第2行：对应的自然简短英文句子。',
    '- 英文句子必须恰好包含目标单词一次。',
    '- 两行都要容易记忆。',
    '- 不要添加编号、标签、markdown、解释或额外空行。',
    `目标单词：${word}`,
  ].join('\n')
}
