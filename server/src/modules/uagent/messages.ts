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
    return part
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
