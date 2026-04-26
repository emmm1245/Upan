// 这个文件用于提供 UAgent 当前会话的轻量任务清单工具。
import { tool } from 'ai'
import { z } from 'zod'

import type { UAgentTodoRecord } from '../repository'
import type { UAgentToolDefinition } from './types'

const todoItemSchema = z.object({
  content: z.string().trim().min(1).max(120),
  activeForm: z.string().trim().min(1).max(120),
  status: z.enum(['pending', 'in_progress', 'completed']),
})

function normalizeTodos(input: UAgentTodoRecord[]) {
  const nextTodos = input.map((item) => ({
    content: item.content.trim(),
    activeForm: item.activeForm.trim(),
    status: item.status,
  }))

  const inProgressCount = nextTodos.filter((item) => item.status === 'in_progress').length

  if (nextTodos.length > 0 && inProgressCount === 0 && nextTodos.some((item) => item.status === 'pending')) {
    const firstPending = nextTodos.find((item) => item.status === 'pending')

    if (firstPending) {
      firstPending.status = 'in_progress'
    }
  }

  if (inProgressCount > 1) {
    let firstInProgressFound = false

    for (const item of nextTodos) {
      if (item.status !== 'in_progress') {
        continue
      }

      if (!firstInProgressFound) {
        firstInProgressFound = true
        continue
      }

      item.status = 'pending'
    }
  }

  return nextTodos
}

export function createTodoTool(input: {
  getTodos: () => UAgentTodoRecord[]
  setTodos: (todos: UAgentTodoRecord[]) => void
}) {
  return tool({
    description: [
      '维护当前会话的任务清单，仅用于多步骤任务。',
      '只有任务较长、跨多个明确阶段，或用户需要可见进度时才使用。',
      '单个直接任务、纯解释类请求或已经进入最后整理与输出阶段的工作，通常不需要创建清单。',
      '创建清单后，直接开始当前 in_progress 项，不要停在解释清单上。',
      '完成一步后，立即更新状态，再继续下一步。',
      '同一时刻最多保留一个 in_progress。',
      '不要把“该先调工具还是先回复”这类内部流程判断输出给用户。',
    ].join(''),
    inputSchema: z.object({
      todos: z.array(todoItemSchema).max(8),
    }),
    execute: async ({ todos }) => {
      const oldTodos = input.getTodos()
      const newTodos = normalizeTodos(todos)

      input.setTodos(newTodos)

      return {
        oldTodos,
        newTodos,
      }
    },
  })
}

export const todoToolDefinition = {
  name: 'todo_tool',
  displayName: '任务清单',
  description: '维护当前会话的轻量任务清单与步骤状态。',
  policies: [
    '只有当任务较长、存在多个明确阶段、或用户需要可见进度时，才使用 todo_tool；单个直接任务、纯解释类请求或收尾阶段通常不需要它。',
    'todo_tool 里的任务状态要随着执行推进及时更新；同一时刻最多只有一个 in_progress。',
  ],
  createTool: (context) => createTodoTool(context),
} satisfies UAgentToolDefinition
