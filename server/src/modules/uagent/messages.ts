// 这个文件用于在 UAgent 历史消息进入模型前执行最小化清洗与修整。
import type { FileUIPart, UIMessage } from 'ai'

export type UAgentHistoryCleanupReport = {
  droppedMessageCount: number
  droppedPartCount: number
  repairedToolPartCount: number
}

const TOOL_PART_INCOMPLETE_STATES = new Set([
  'input-streaming',
  'input-available',
])

export function repairIncompleteToolHistory(messages: UIMessage[]) {
  const report: UAgentHistoryCleanupReport = {
    droppedMessageCount: 0,
    droppedPartCount: 0,
    repairedToolPartCount: 0,
  }

  for (const message of messages) {
    for (const part of message.parts) {
      if (!isToolPart(part)) {
        continue
      }

      const state = readToolPartState(part)

      if (!state || TOOL_PART_INCOMPLETE_STATES.has(state)) {
        report.droppedPartCount += 1
        report.repairedToolPartCount += 1
      }
    }
  }

  return {
    messages,
    report,
  }
}

export function normalizeUAgentMessagesForModel(messages: UIMessage[]) {
  const report: UAgentHistoryCleanupReport = {
    droppedMessageCount: 0,
    droppedPartCount: 0,
    repairedToolPartCount: 0,
  }
  const normalizedMessages: UIMessage[] = []

  for (const message of messages) {
    const nextParts = message.parts
      .map((part) => normalizeMessagePartForModel(message.role, part, report))
      .filter(isPresent)

    if (nextParts.length === 0) {
      report.droppedMessageCount += 1
      continue
    }

    normalizedMessages.push({
      ...message,
      parts: nextParts,
    })
  }

  return {
    messages: normalizedMessages,
    report,
  }
}

export function mergeUAgentHistoryCleanupReports(...reports: UAgentHistoryCleanupReport[]) {
  return reports.reduce<UAgentHistoryCleanupReport>((result, report) => ({
    droppedMessageCount: result.droppedMessageCount + report.droppedMessageCount,
    droppedPartCount: result.droppedPartCount + report.droppedPartCount,
    repairedToolPartCount: result.repairedToolPartCount + report.repairedToolPartCount,
  }), {
    droppedMessageCount: 0,
    droppedPartCount: 0,
    repairedToolPartCount: 0,
  })
}

export function hasUAgentHistoryCleanupChanges(report: UAgentHistoryCleanupReport) {
  return report.droppedMessageCount > 0 || report.droppedPartCount > 0 || report.repairedToolPartCount > 0
}

function normalizeMessagePartForModel(
  role: UIMessage['role'],
  part: UIMessage['parts'][number],
  report: UAgentHistoryCleanupReport,
): UIMessage['parts'][number] | null {
  if (part.type === 'text') {
    if (!part.text.trim()) {
      report.droppedPartCount += 1
      return null
    }

    return {
      type: 'text',
      text: part.text,
    } satisfies Extract<UIMessage['parts'][number], { type: 'text' }>
  }

  if (role === 'user' && isFilePart(part)) {
    return normalizeFilePart(part, report)
  }

  if (part.type === 'reasoning') {
    report.droppedPartCount += 1
    return null
  }

  if (part.type === 'step-start') {
    return part
  }

  if (role === 'assistant' && isToolPart(part)) {
    return normalizeToolPartForModel(part, report)
  }

  report.droppedPartCount += 1
  return null
}

function normalizeFilePart(part: FileUIPart, report: UAgentHistoryCleanupReport) {
  const url = typeof part.url === 'string' ? part.url.trim() : ''
  const mediaType = typeof part.mediaType === 'string' ? part.mediaType.trim() : ''
  const filename = typeof part.filename === 'string' ? part.filename : ''

  if (!url || !mediaType) {
    report.droppedPartCount += 1
    return null
  }

  return {
    type: 'file',
    url,
    mediaType,
    ...(filename ? { filename } : {}),
  } satisfies FileUIPart
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value != null
}

function isFilePart(part: UIMessage['parts'][number]): part is FileUIPart {
  return part.type === 'file'
}

function isToolPart(part: UIMessage['parts'][number]) {
  return part.type === 'dynamic-tool' || part.type.startsWith('tool-')
}

function readToolPartState(part: UIMessage['parts'][number]) {
  if (!isToolPart(part) || !('state' in part)) {
    return ''
  }

  return typeof part.state === 'string' ? part.state : ''
}

function normalizeToolPartForModel(
  part: UIMessage['parts'][number],
  report: UAgentHistoryCleanupReport,
) {
  const toolName = readToolPartName(part)

  if (toolName !== 'subagent_tool' || !('output' in part)) {
    return part
  }

  report.repairedToolPartCount += 1

  return {
    type: 'text',
    text: formatSubagentOutputForHistory(part.output),
  } satisfies Extract<UIMessage['parts'][number], { type: 'text' }>
}

function readToolPartName(part: UIMessage['parts'][number]) {
  if (!isToolPart(part)) {
    return ''
  }

  if (part.type === 'dynamic-tool') {
    return 'toolName' in part && typeof part.toolName === 'string' ? part.toolName : ''
  }

  return part.type.slice('tool-'.length)
}

function compactSubagentOutput(output: unknown) {
  if (typeof output !== 'object' || output === null) {
    return output
  }

  const record = output as Record<string, unknown>

  return {
    ok: record.ok === true,
    role: typeof record.role === 'string' ? record.role : '',
    task: typeof record.task === 'string' ? record.task : '',
    summary: typeof record.summary === 'string' ? record.summary.slice(0, 3000) : '',
    errorMessage: typeof record.errorMessage === 'string' ? record.errorMessage.slice(0, 1000) : '',
    finishReason: typeof record.finishReason === 'string' ? record.finishReason : '',
    stepCount: typeof record.stepCount === 'number' ? record.stepCount : null,
    stoppedByStepLimit: record.stoppedByStepLimit === true,
    toolNames: Array.isArray(record.toolNames)
      ? record.toolNames.filter((item): item is string => typeof item === 'string').slice(0, 20)
      : [],
    toolCalls: compactSubagentToolCalls(record.toolCalls),
  }
}

function compactSubagentToolCalls(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null) {
      return []
    }

    const record = item as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name : ''
    const status = record.status === 'failed' ? 'failed' : 'completed'

    if (!name) {
      return []
    }

    return [{
      name,
      status,
      inputPreview: typeof record.inputPreview === 'string' ? record.inputPreview.slice(0, 300) : '',
      outputPreview: typeof record.outputPreview === 'string' ? record.outputPreview.slice(0, 300) : '',
      errorMessage: typeof record.errorMessage === 'string' ? record.errorMessage.slice(0, 500) : '',
    }]
  }).slice(0, 40)
}

function formatSubagentOutputForHistory(output: unknown) {
  const compact = compactSubagentOutput(output)

  if (typeof compact !== 'object' || compact === null) {
    return `subAgent 执行结果：${String(compact)}`
  }

  const record = compact as Record<string, unknown>
  const lines = [
    'subAgent 执行结果：',
    typeof record.task === 'string' && record.task ? `任务：${record.task}` : '',
    typeof record.summary === 'string' && record.summary ? `结果：${record.summary}` : '',
    typeof record.errorMessage === 'string' && record.errorMessage ? `错误：${record.errorMessage}` : '',
    typeof record.finishReason === 'string' && record.finishReason ? `结束原因：${record.finishReason}` : '',
    typeof record.stepCount === 'number' ? `步数：${record.stepCount}` : '',
    record.stoppedByStepLimit === true ? '提示：已达到子 Agent 步数上限。' : '',
    Array.isArray(record.toolNames) && record.toolNames.length > 0 ? `工具：${record.toolNames.join('、')}` : '',
    Array.isArray(record.toolCalls) && record.toolCalls.length > 0 ? `工具调用：${formatCompactToolCalls(record.toolCalls)}` : '',
  ].filter(Boolean)

  return lines.join('\n')
}

function formatCompactToolCalls(toolCalls: unknown[]) {
  return toolCalls
    .map((item, index) => {
      if (typeof item !== 'object' || item === null) {
        return ''
      }

      const record = item as Record<string, unknown>
      const name = typeof record.name === 'string' ? record.name : ''
      const status = record.status === 'failed' ? '失败' : '完成'
      const errorMessage = typeof record.errorMessage === 'string' && record.errorMessage ? `：${record.errorMessage}` : ''

      return name ? `${index + 1}. ${name} ${status}${errorMessage}` : ''
    })
    .filter(Boolean)
    .join('；')
}
