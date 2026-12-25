// 将还在生成的工具参数投影为只读预览，链接、答案和真实业务数据等待最终结果。
import type { Presentation } from '../../../../../server/src/modules/uagent/tools/ui-schemas'

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function rows(value: unknown) {
  return Array.isArray(value) ? value.filter(record) : []
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : []
}

export function previewCard(name: string, input: unknown): Presentation | undefined {
  if (!record(input) || !Object.keys(input).length) return
  const title = text(input.title)
  const headline = text(input.headline)

  switch (name) {
    case 'show_explanation': {
      const kind = input.kind === 'steps' || input.kind === 'details' ? input.kind : 'points'
      const items = rows(input.items).map((item) => ({
        heading: text(item.heading), detail: text(item.detail), more: text(item.more),
      })).filter((item) => item.heading || item.detail)
      return { name, data: { title, headline, kind, items } }
    }
    case 'show_diagram': {
      const kind = input.kind === 'relations' ? 'relations' : 'flow'
      const origin = text(input.origin)
      if (!origin) return
      const links = rows(input.links).map((link) => ({
        relation: text(link.relation), target: text(link.target),
      })).filter((link) => link.target)
      return { name, data: { title, kind, origin, links } }
    }
    case 'show_metrics': {
      const items = rows(input.items).map((item) => ({ label: text(item.label), value: text(item.value) }))
      return { name, data: { title, items } }
    }
    case 'show_timeline': {
      const events = rows(input.events).map((event) => ({
        when: text(event.when), detail: text(event.detail),
      })).filter((event) => event.when)
      return { name, data: { title, events } }
    }
    case 'show_comparison': {
      const columns = strings(input.columns)
      if (columns.length < 2) return
      const entries = rows(input.rows).map((row) => ({
        label: text(row.label), values: strings(row.values),
      })).filter((row) => row.label && row.values.length === columns.length)
      return { name, data: { title, columns, rows: entries } }
    }
    case 'show_quiz': {
      const questions = rows(input.questions).map((q) => ({
        question: text(q.question), options: strings(q.options), answer: 0, explanation: '',
      })).filter((q) => q.question)
      return { name, data: { title, questions } }
    }
    case 'show_options':
      return { name, data: { title, options: strings(input.options) } }
    case 'show_form': {
      type Field = Extract<Presentation, { name: 'show_form' }>['data']['fields'][number]
      const fields = rows(input.fields).map<Field>((field) => ({
        label: text(field.label),
        type: field.type === 'select' || field.type === 'date' || field.type === 'number'
          ? field.type : 'text',
        options: strings(field.options),
      })).filter((field) => field.label)
      return { name, data: { title, fields } }
    }
    case 'show_flashcards': {
      const cards = rows(input.cards).map((card) => ({ front: text(card.front), back: '' })).filter((card) => card.front)
      if (cards.length) return { name, data: { title, cards } }
    }
  }
}
