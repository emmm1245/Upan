// 定义 UAgent 展示工具的参数与前端使用的卡片类型。
import { z } from 'zod'

const text = (max: number) => z.string().min(1).max(max).regex(/\S/)
const title = text(80)
const options = z.array(text(240)).min(2).max(8)
  .refine((items) => new Set(items).size === items.length, '选项不能重复')

export const uiSchemas = {
  show_explanation: z.object({
    headline: text(160).optional().describe('独立交付完整回答时填写一句核心结论，提交后结束本轮。若还需执行任务则省略'),
    title: title.describe('简短区块名，不重复结论'),
    kind: z.enum(['points', 'steps', 'details']).describe('知识要点、分步讲解、可展开的深入阅读'),
    items: z.array(z.object({
      heading: text(60),
      detail: text(800).describe('直接可见的核心信息，建议一句话，保留关键条件'),
      more: text(1200).optional().describe('仅填写有增量的背景、例子或论据，折叠显示'),
      source: z.string().url().regex(/^https?:\/\//i).optional().describe('对应真实检索结果的原文网址，不得编造'),
    })).min(1).max(12),
  }),
  show_diagram: z.object({
    title,
    kind: z.enum(['flow', 'relations']).describe('按顺序连接各阶段，或从中心概念连接相关概念'),
    origin: text(60).describe('起点或中心概念'),
    links: z.array(z.object({
      relation: text(32).describe('箭头上的关系或动作，例如“蒸发为”或“包含”'),
      target: text(80).describe('下一阶段或相关概念'),
    })).min(1).max(12),
  }),
  show_chart: z.object({
    title,
    kind: z.enum(['bar', 'line', 'pie']),
    unit: text(16).optional(),
    points: z.array(z.object({ label: text(48), value: z.number().min(-1e15).max(1e15) })).min(1).max(30),
  }).refine(({ kind, points }) => kind !== 'pie' ||
    (points.every((p) => p.value >= 0) && points.some((p) => p.value > 0)), '饼图需要非负值且总和大于零'),
  show_metrics: z.object({
    title,
    items: z.array(z.object({ label: text(48), value: text(64) })).min(1).max(8),
  }),
  show_timeline: z.object({
    title,
    events: z.array(z.object({ when: text(48), detail: text(400) })).min(1).max(30),
  }),
  show_comparison: z.object({
    title,
    columns: z.array(text(48)).min(2).max(6).describe('方案名称，不含对比维度列'),
    rows: z.array(z.object({ label: text(48), values: z.array(text(240)).min(2).max(6) })).min(1).max(15),
  }).refine(({ columns, rows }) => rows.every((row) => row.values.length === columns.length), '各行须与方案数量一致'),
  show_flashcards: z.object({
    title,
    cards: z.array(z.object({ front: text(300), back: text(800) })).min(1).max(30),
  }),
  show_quiz: z.object({
    title,
    questions: z.array(z.object({
      question: text(600),
      options,
      answer: z.number().int().min(1).max(8).describe('正确选项序号，从 1 开始'),
      explanation: text(600),
    }).refine((q) => q.answer <= q.options.length, '答案超出选项范围')).min(1).max(10),
  }),
  show_options: z.object({ title, options }),
  show_form: z.object({
    title,
    fields: z.array(z.object({
      label: text(48),
      type: z.enum(['text', 'number', 'date', 'select']),
      options: options.optional().describe('仅下拉选择时必填'),
    }).refine((field) => field.type !== 'select' || field.options, '下拉字段缺少选项')).min(1).max(8),
  }),
}

export type Presentation = {
  [K in keyof typeof uiSchemas]: { name: K; data: z.infer<typeof uiSchemas[K]> }
}[keyof typeof uiSchemas]
