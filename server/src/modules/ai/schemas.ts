// 这个文件用于集中维护 AI 结构化输出需要的 schema。
import { z } from 'zod'

export const englishArticleOutputSchema = z.object({
  englishContent: z.string().min(1, 'englishContent 不能为空。'),
  chineseContent: z.string().min(1, 'chineseContent 不能为空。'),
})

export type EnglishArticleOutput = z.infer<typeof englishArticleOutputSchema>

export const englishWordLookupSchema = z.object({
  isValidWord: z.boolean(),
  word: z.string().min(1, 'word 不能为空。'),
  translate: z.string().min(1, 'translate 不能为空。'),
})

export type EnglishWordLookupOutput = z.infer<typeof englishWordLookupSchema>

export const mathPracticeProblemContentSchema = z.object({
  questionMd: z.string().min(1, 'questionMd 不能为空。'),
  answerMd: z.string().min(1, 'answerMd 不能为空。'),
})

export type MathPracticeProblemContentOutput = z.infer<typeof mathPracticeProblemContentSchema>

export const mathPracticeProblemSchema = z.object({
  questionMd: z.string().min(1, 'questionMd 不能为空。'),
  answerMd: z.string().min(1, 'answerMd 不能为空。'),
  usedTagNames: z.array(z.string().min(1)).max(3),
  sourceType: z.enum(['point', 'mistake']),
  sourceIds: z.array(z.string().min(1)),
})

export type MathPracticeProblemOutput = z.infer<typeof mathPracticeProblemSchema>
