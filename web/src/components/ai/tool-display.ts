// 这个文件用于集中维护前端工具展示名与通用状态文案。
export const TOOL_DISPLAY_NAME_MAP: Record<string, string> = {
  get_today_words: '今日单词',
  todo_tool: '任务清单',
  subagent_batch_tool: 'subAgent',
  subagent_tool: 'subAgent',
}

export function readToolDisplayName(toolName: string) {
  return TOOL_DISPLAY_NAME_MAP[toolName] || toolName || '未知工具'
}

export function readToolStatusSummary(input: {
  toolName: string
  state: string
  displayNames?: Record<string, string>
}) {
  const displayName = input.displayNames?.[input.toolName] || readToolDisplayName(input.toolName)

  if (input.state === 'input-streaming' || input.state === 'input-available') {
    return `调用了「${displayName}」`
  }

  if (input.state === 'output-available') {
    return `「${displayName}」完成`
  }

  if (input.state === 'output-error') {
    return `「${displayName}」失败`
  }

  if (input.state === 'approval-requested') {
    return `「${displayName}」等待确认`
  }

  return `正在处理「${displayName}」`
}
