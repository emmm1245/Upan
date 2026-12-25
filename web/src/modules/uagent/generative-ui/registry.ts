// 提取当前回复的流式预览和已完成的卡片，历史消息只读取最终结果。
import { getToolName, isToolUIPart, type UIMessage } from 'ai'
import type { Presentation } from '../../../../../server/src/modules/uagent/tools/ui-schemas'
import { previewCard } from './preview'

type BusinessData = {
  get_english_words: {
    summary: { totalWords: number; totalDates: number }
    groups?: { date: string; count: number; words: string[] }[]
  }
  search_calendar_events: {
    from: string
    to: string
    keyword: string
    total: number
    items: {
      occurrenceDate: string
      title: string
      isAllDay: boolean
      startTime: string | null
      endTime: string | null
      completed: boolean
      note: string
    }[]
  }
  read_bookshelf_note_lines: {
    notebookId: string
    noteId: string
    notebookName: string
    relativePath: string
    startLine: number
    returnedLineCount: number
    content: string
  }
}

export type BusinessCard = {
  [K in keyof BusinessData]: { name: K; data: BusinessData[K] }
}[keyof BusinessData]

export type Card = BusinessCard | Presentation
export type Payload<K extends Card['name']> = Extract<Card, { name: K }>['data']

const titles: Record<Card['name'], string> = {
  get_english_words: '生词统计',
  search_calendar_events: '日程',
  read_bookshelf_note_lines: '笔记引用',
  show_explanation: '讲解',
  show_diagram: '图解',
  show_chart: '图表',
  show_metrics: '指标',
  show_timeline: '时间轴',
  show_comparison: '对比',
  show_flashcards: '记忆卡',
  show_quiz: '测验',
  show_options: '选择',
  show_form: '表单',
}

export function isPresentationPart(part: UIMessage['parts'][number]) {
  if (!isToolUIPart(part)) return false
  const name = getToolName(part)
  if (!Object.hasOwn(titles, name)) return false
  if (name.startsWith('show_')) return true
  if (part.state !== 'output-available') return false
  const output = part.output
  return !!output && typeof output === 'object' && 'display' in output && output.display === true
}

export function readCards(message: UIMessage, streaming: boolean) {
  const cards = []
  for (const part of message.parts) {
    if (!isToolUIPart(part)) continue
    const name = getToolName(part)
    if (!Object.hasOwn(titles, name)) continue
    if (streaming && (part.state === 'input-streaming' || part.state === 'input-available')) {
      const card = previewCard(name, part.input)
      if (card) cards.push({ id: part.toolCallId, label: titles[card.name], card, pending: true })
      continue
    }
    if (part.state !== 'output-available' || part.preliminary) continue
    const output = part.output
    if (!output || typeof output !== 'object' || !('display' in output) || output.display !== true) continue
    // 通用工具只返回展示确认，业务工具使用查询快照。
    const data = name.startsWith('show_') ? part.input : output
    const card = { name, data } as Card
    cards.push({ id: part.toolCallId, label: titles[card.name], card, pending: false })
  }
  return cards
}
