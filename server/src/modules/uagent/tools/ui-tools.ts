// 将预定义卡片注册为展示工具，只回传确认信息，避免重复传输卡片内容。
import { tool } from 'ai'
import type { UAgentToolDefinition } from './types'
import { uiSchemas, type Presentation } from './ui-schemas'

const labels: Record<keyof typeof uiSchemas, string> = {
  show_explanation: '资讯总结、知识要点或分步讲解，填写 headline 即为完整回答',
  show_diagram: '流程图或概念关系图',
  show_chart: '图表（柱状、折线或饼图）',
  show_metrics: '关键指标',
  show_timeline: '时间轴',
  show_comparison: '方案对比表',
  show_flashcards: '翻转记忆卡',
  show_quiz: '互动单选测验与解析',
  show_options: '供用户选择后回复的选项',
  show_form: '供用户填写后回复的简短表单',
}

export const uiToolDefinitions: UAgentToolDefinition[] = (Object.keys(labels) as Array<keyof typeof labels>).map((name) => {
  const description = '在回复中展示' + labels[name]
  return {
    name,
    displayName: labels[name],
    description,
    createTool: () => tool<Presentation['data'], { display: boolean }, Record<string, unknown>>({
      description,
      inputSchema: uiSchemas[name],
      execute: async () => ({ display: true }),
    }),
  }
})
