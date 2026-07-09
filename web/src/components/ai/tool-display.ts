// 这个文件用于集中维护前端工具展示名与通用状态文案。
export const TOOL_DISPLAY_NAME_MAP: Record<string, string> = {
  get_english_words: '生词查询',
  get_current_time: '当前时间',
  get_today_words: '今日单词',
  todo_tool: '任务清单',
  subagent_batch_tool: '批量 subAgent',
  subagent_tool: 'subAgent',
  list_readable_bookshelf_notes: '可读笔记列表',
  read_bookshelf_note_lines: '读取笔记行',
  quick_add_calendar_event: '快速新增日程',
  advanced_add_calendar_event: '增强新增日程',
  search_calendar_events: '查询日程',
  delete_calendar_event: '删除日程',
  memory_read: '读取记忆',
  memory_patch: '更新记忆',
  web_search_tool: '联网搜索',
  web_fetch_tool: '网页正文',
  book_search_tool: '书内搜索',
  read_book_pages_tool: '读取页码',
  read_book_outline_tool: '查看目录',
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
