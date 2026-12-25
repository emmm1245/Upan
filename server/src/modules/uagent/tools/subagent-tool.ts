// 这个文件用于提供 UAgent 主 Agent 委派独立子任务的 subAgent 工具。
import { randomUUID } from 'node:crypto'

import { readUIMessageStream, ToolLoopAgent, isStepCount, tool, type ToolSet, type UIMessage } from 'ai'
import { z } from 'zod'

import { createAiChatModel } from '../../ai/provider'
import { resolveAiFeatureConfig } from '../../ai/provider'
import type { AiTemplateRecord } from '../../ai/repository'
import {
  UAGENT_MAX_STEPS,
  UAGENT_MAX_SUBAGENTS_PER_RUN,
  UAGENT_SUBAGENT_SUMMARY_TIMEOUT_MS,
  UAGENT_SUBAGENT_TOTAL_TIMEOUT_MS,
} from '../constants'
import {
  createListReadableBookshelfNotesTool,
  createReadBookshelfNoteLinesTool,
} from './bookshelf-notes-tool'
import { createGetCurrentTimeTool } from './get-current-time'
import { createGetEnglishWordsTool } from './get-english-words'
import type { UAgentToolDefinition } from './types'
import { createWebFetchTool } from './web-fetch-tool'
import { createWebSearchTool } from './web-search-tool'

const UAGENT_FEATURE_KEY = 'uagent.main'
const SUBAGENT_TOOL_PREVIEW_MAX_CHARS = 600
const SUBAGENT_REPEATED_FAILURE_LIMIT = 3

type SubagentToolCallRecord = {
  name: string
  status: 'completed' | 'failed'
  inputPreview: string
  outputPreview: string
  errorMessage: string
  startedAt: string
  finishedAt: string
}

type SubagentToolOutput = {
  ok: boolean
  subagentId?: string
  role: z.infer<typeof subagentInputSchema>['role']
  task: string
  summary: string
  errorMessage: string
  finishReason: string
  stoppedByStepLimit: boolean
  stepCount: number
  toolNames: string[]
  toolCalls: SubagentToolCallRecord[]
  message: UIMessage | null
  usage?: unknown
  startedAt: string
  finishedAt: string
  limitExceeded?: boolean
}

type SubagentBatchToolOutput = {
  ok: boolean
  summary: string
  results: SubagentToolOutput[]
  startedCount: number
  completedCount: number
  failedCount: number
  runningCount: number
  limitExceededCount: number
  startedAt: string
  finishedAt: string
}

const subagentInputSchema = z.object({
  role: z.enum(['research', 'verify', 'summarize', 'worker']).default('research'),
  task: z.string().trim().min(8).max(2000),
  context: z.string().trim().max(6000).default(''),
  expectedOutput: z.string().trim().max(1200).default(''),
})

const subagentBatchInputSchema = z.object({
  tasks: z.array(subagentInputSchema).min(1).max(UAGENT_MAX_SUBAGENTS_PER_RUN),
})

export function createSubagentTool(input: {
  tavilyApiKey: string
  appendRunEvent?: (type: 'subagent-started' | 'subagent-finished' | 'subagent-failed', payload: Record<string, unknown>) => void
  tryStartSubagent?: () => boolean
}) {
  return tool({
    description: [
      '把一个清晰、独立、会污染主上下文的子任务交给 subAgent 执行。',
      '适合资料检索、笔记阅读、独立核查、归纳整理；不适合简单问题或需要立刻和用户交互的任务。',
      'subAgent 使用独立上下文，完成后只返回结构化摘要。',
    ].join(''),
    inputSchema: subagentInputSchema,
    execute: async function* ({ role, task, context, expectedOutput }, { abortSignal }) {
      if (input.tryStartSubagent && !input.tryStartSubagent()) {
        yield {
          ok: false,
          role,
          task,
          summary: '',
          errorMessage: `本轮最多只能启动 ${UAGENT_MAX_SUBAGENTS_PER_RUN} 个 subAgent。`,
          finishReason: 'limit-exceeded',
          stoppedByStepLimit: false,
          stepCount: 0,
          toolNames: [],
          toolCalls: [],
          message: null,
          limitExceeded: true,
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        } satisfies SubagentToolOutput
        return
      }

      yield* runSubagentInvocation({
        tavilyApiKey: input.tavilyApiKey,
        ...(input.appendRunEvent === undefined ? {} : { appendRunEvent: input.appendRunEvent }),
        role,
        task,
        context,
        expectedOutput,
        ...(abortSignal === undefined ? {} : { abortSignal }),
      })
    },
    toModelOutput: ({ output }) => ({
      type: output.ok ? 'text' : 'error-text',
      value: formatSubagentOutputForModel(output),
    }),
  })
}

export function createSubagentBatchTool(input: {
  tavilyApiKey: string
  appendRunEvent?: (type: 'subagent-started' | 'subagent-finished' | 'subagent-failed', payload: Record<string, unknown>) => void
  tryStartSubagent?: () => boolean
}) {
  return tool({
    description: [
      `一次并发启动 1-${UAGENT_MAX_SUBAGENTS_PER_RUN} 个 subAgent。`,
      '适合多个互相独立的检索、核查或整理子任务；后端会同时执行，避免第一个子任务阻塞后面的子任务启动。',
      '如果只需要一个子任务，使用 subagent_tool。',
    ].join(''),
    inputSchema: subagentBatchInputSchema,
    execute: async function* ({ tasks }, { abortSignal }) {
      const outputs = tasks.map((item) => buildSubagentToolOutput({
        ok: false,
        role: item.role,
        task: item.task,
        summary: '',
        errorMessage: '',
        finishReason: 'queued',
        stoppedByStepLimit: false,
        stepCount: 0,
        toolNames: [],
        toolCalls: [],
        message: null,
        startedAt: new Date().toISOString(),
        finishedAt: '',
      }))
      const allowedIndexes = new Set<number>()

      for (let index = 0; index < tasks.length; index += 1) {
        if (input.tryStartSubagent && !input.tryStartSubagent()) {
          outputs[index] = buildSubagentToolOutput({
            ...outputs[index]!,
            errorMessage: `本轮最多只能启动 ${UAGENT_MAX_SUBAGENTS_PER_RUN} 个 subAgent。`,
            finishReason: 'limit-exceeded',
            limitExceeded: true,
            finishedAt: new Date().toISOString(),
          })
          continue
        }

        allowedIndexes.add(index)
        outputs[index] = buildSubagentToolOutput({
          ...outputs[index]!,
          finishReason: 'streaming',
        })
      }

      yield buildSubagentBatchOutput(outputs)

      const updates: Array<{ index: number, output: SubagentToolOutput }> = []
      let notifyUpdate: (() => void) | null = null
      let runningCount = allowedIndexes.size
      const notify = () => {
        notifyUpdate?.()
        notifyUpdate = null
      }

      for (const index of allowedIndexes) {
        const item = tasks[index]!

        void (async () => {
          try {
            for await (const output of runSubagentInvocation({
              tavilyApiKey: input.tavilyApiKey,
              ...(input.appendRunEvent === undefined ? {} : { appendRunEvent: input.appendRunEvent }),
              role: item.role,
              task: item.task,
              context: item.context,
              expectedOutput: item.expectedOutput,
              ...(abortSignal === undefined ? {} : { abortSignal }),
            })) {
              updates.push({ index, output })
              notify()
            }
          } finally {
            runningCount -= 1
            notify()
          }
        })()
      }

      while (runningCount > 0 || updates.length > 0) {
        if (updates.length === 0) {
          await new Promise<void>((resolve) => {
            notifyUpdate = resolve
          })
          continue
        }

        const update = updates.shift()!
        outputs[update.index] = update.output
        yield buildSubagentBatchOutput(outputs)
      }

      yield buildSubagentBatchOutput(outputs)
    },
    toModelOutput: ({ output }) => ({
      type: output.ok ? 'text' : 'error-text',
      value: formatSubagentBatchOutputForModel(output),
    }),
  })
}

async function* runSubagentInvocation(input: {
  tavilyApiKey: string
  appendRunEvent?: (type: 'subagent-started' | 'subagent-finished' | 'subagent-failed', payload: Record<string, unknown>) => void
  role: z.infer<typeof subagentInputSchema>['role']
  task: string
  context: string
  expectedOutput: string
  abortSignal?: AbortSignal
}) {
  const subagentId = randomUUID()
  const startedAt = new Date().toISOString()
  const { binding, template } = resolveAiFeatureConfig(UAGENT_FEATURE_KEY)
  const toolNames: string[] = []
  const toolCalls: SubagentToolCallRecord[] = []
  let latestMessage: UIMessage | null = null
  let latestStepCount = 0
  let latestUsage: unknown

  input.appendRunEvent?.('subagent-started', {
    subagentId,
    role: input.role,
    task: input.task,
    startedAt,
  })

  try {
    const agent = new ToolLoopAgent({
      model: createAiChatModel(template, binding.model),
      instructions: buildSubagentSystemPrompt(input.role),
      tools: buildSubagentTools({
        tavilyApiKey: input.tavilyApiKey,
        toolNames,
        toolCalls,
      }),
      stopWhen: isStepCount(UAGENT_MAX_STEPS),
    })
    const result = await agent.stream({
      prompt: buildSubagentPrompt(input),
      ...(input.abortSignal === undefined ? {} : { abortSignal: input.abortSignal }),
      timeout: {
        totalMs: UAGENT_SUBAGENT_TOTAL_TIMEOUT_MS,
      },
      onStepEnd: ({ stepNumber, usage }) => {
        latestStepCount = stepNumber + 1
        latestUsage = usage
      },
    })

    for await (const message of readUIMessageStream({
      stream: result.toUIMessageStream({
        sendReasoning: true,
      }),
    })) {
      latestMessage = message
      yield buildSubagentToolOutput({
        ok: true,
        subagentId,
        role: input.role,
        task: input.task,
        summary: readLastTextFromMessage(message),
        errorMessage: '',
        finishReason: 'streaming',
        stoppedByStepLimit: false,
        stepCount: latestStepCount,
        toolNames,
        toolCalls,
        message,
        usage: latestUsage,
        startedAt,
        finishedAt: '',
      })
    }

    const responseMessages = await result.responseMessages
    const steps = await result.steps
    const finishReason = await result.finishReason
    const totalUsage = await result.usage
    const finishedAt = new Date().toISOString()
    const stoppedByStepLimit = steps.length >= UAGENT_MAX_STEPS && finishReason === 'tool-calls'
    const summary = stoppedByStepLimit
      ? await summarizeSubagentAtStepLimit({
        template,
        model: binding.model,
        role: input.role,
        task: input.task,
        context: input.context,
        expectedOutput: input.expectedOutput,
        toolNames,
        toolCalls,
        rawText: readLastTextFromMessage(latestMessage),
        transcript: responseMessages,
      })
      : readLastTextFromMessage(latestMessage)
    const output = buildSubagentToolOutput({
      ok: true,
      subagentId,
      role: input.role,
      task: input.task,
      summary,
      errorMessage: '',
      finishReason,
      stoppedByStepLimit,
      stepCount: steps.length,
      toolNames,
      toolCalls,
      message: latestMessage,
      usage: totalUsage,
      startedAt,
      finishedAt,
    })

    input.appendRunEvent?.('subagent-finished', output)

    yield output
  } catch (error) {
    const finishedAt = new Date().toISOString()
    const errorMessage = error instanceof Error ? error.message : 'subAgent 执行失败。'
    const summary = await summarizeSubagentFailure({
      template,
      model: binding.model,
      role: input.role,
      task: input.task,
      context: input.context,
      expectedOutput: input.expectedOutput,
      toolNames,
      toolCalls,
      errorMessage,
      latestText: readLastTextFromMessage(latestMessage),
    })
    const output = buildSubagentToolOutput({
      ok: false,
      subagentId,
      role: input.role,
      task: input.task,
      summary,
      errorMessage,
      finishReason: 'error',
      stoppedByStepLimit: false,
      stepCount: latestStepCount,
      toolNames,
      toolCalls,
      message: latestMessage,
      usage: latestUsage,
      startedAt,
      finishedAt,
    })

    input.appendRunEvent?.('subagent-failed', output)

    yield output
  }
}

function buildSubagentTools(input: {
  tavilyApiKey: string
  toolNames: string[]
  toolCalls: SubagentToolCallRecord[]
}) {
  const tools: ToolSet = {
    list_readable_bookshelf_notes: wrapToolUse('list_readable_bookshelf_notes', createListReadableBookshelfNotesTool(), input.toolNames, input.toolCalls),
    read_bookshelf_note_lines: wrapToolUse('read_bookshelf_note_lines', createReadBookshelfNoteLinesTool(), input.toolNames, input.toolCalls),
    get_current_time: wrapToolUse('get_current_time', createGetCurrentTimeTool(), input.toolNames, input.toolCalls),
    get_english_words: wrapToolUse('get_english_words', createGetEnglishWordsTool(), input.toolNames, input.toolCalls),
  }

  if (input.tavilyApiKey) {
    tools.web_search_tool = wrapToolUse('web_search_tool', createWebSearchTool({ tavilyApiKey: input.tavilyApiKey }), input.toolNames, input.toolCalls)
    tools.web_fetch_tool = wrapToolUse('web_fetch_tool', createWebFetchTool({ tavilyApiKey: input.tavilyApiKey }), input.toolNames, input.toolCalls)
  }

  return tools
}

function wrapToolUse(
  name: string,
  currentTool: ToolSet[string],
  toolNames: string[],
  toolCalls: SubagentToolCallRecord[],
) {
  if (!currentTool || typeof currentTool.execute !== 'function') {
    return currentTool
  }

  return {
    ...currentTool,
    execute: async (input: unknown, options: unknown) => {
      toolNames.push(name)
      const startedAt = new Date().toISOString()
      const repeatedFailureCount = countRepeatedToolFailures(toolCalls, name, input)

      try {
        if (repeatedFailureCount >= SUBAGENT_REPEATED_FAILURE_LIMIT) {
          throw new Error(`同一工具调用已连续失败 ${SUBAGENT_REPEATED_FAILURE_LIMIT} 次，停止重复尝试。`)
        }

        const output = await currentTool.execute!(input as never, options as never)
        toolCalls.push({
          name,
          status: 'completed',
          inputPreview: previewJson(input),
          outputPreview: previewJson(output),
          errorMessage: '',
          startedAt,
          finishedAt: new Date().toISOString(),
        })

        return output
      } catch (error) {
        toolCalls.push({
          name,
          status: 'failed',
          inputPreview: previewJson(input),
          outputPreview: '',
          errorMessage: error instanceof Error ? error.message : '工具调用失败。',
          startedAt,
          finishedAt: new Date().toISOString(),
        })

        return {
          ok: false,
          errorMessage: error instanceof Error ? error.message : '工具调用失败。',
          recoverable: true,
          shouldStopRepeating: repeatedFailureCount + 1 >= SUBAGENT_REPEATED_FAILURE_LIMIT,
          instruction: '这次工具调用失败。请基于已有信息判断是否重试、改用其他工具、缩小范围，或停止并总结不确定性。',
        }
      }
    },
  } satisfies ToolSet[string]
}

function buildSubagentToolOutput(input: SubagentToolOutput): SubagentToolOutput {
  return {
    ...input,
    summary: input.summary.trim(),
    errorMessage: input.errorMessage.trim(),
    finishReason: input.finishReason,
    toolNames: Array.from(new Set(input.toolNames)),
    toolCalls: input.toolCalls.slice(),
    finishedAt: input.finishedAt,
  }
}

function buildSubagentBatchOutput(results: SubagentToolOutput[]): SubagentBatchToolOutput {
  const completedCount = results.filter((item) => item.finishReason !== 'queued' && item.finishedAt && item.ok).length
  const failedCount = results.filter((item) => item.finishReason !== 'queued' && item.finishedAt && !item.ok && !item.limitExceeded).length
  const limitExceededCount = results.filter((item) => item.limitExceeded).length
  const runningCount = results.filter((item) => item.finishReason !== 'queued' && !item.finishedAt).length
  const startedCount = results.filter((item) => item.finishReason !== 'queued' && !item.limitExceeded).length
  const allDone = results.every((item) => item.finishedAt)
  const summary = results
    .filter((item) => item.summary || item.errorMessage)
    .map((item, index) => `${index + 1}. ${item.ok ? '完成' : '失败'}：${item.summary || item.errorMessage}`)
    .join('\n')

  return {
    ok: failedCount === 0 && limitExceededCount === 0 && allDone,
    summary,
    results: results.map((item) => buildSubagentToolOutput(item)),
    startedCount,
    completedCount,
    failedCount,
    runningCount,
    limitExceededCount,
    startedAt: results[0]?.startedAt ?? new Date().toISOString(),
    finishedAt: allDone ? new Date().toISOString() : '',
  }
}

function buildSubagentSystemPrompt(role: z.infer<typeof subagentInputSchema>['role']) {
  return [
    `你是 UAgent 的 ${role} subAgent。`,
    '你只处理主 Agent 交给你的独立子任务，不能向用户提问，不能创建新的 subAgent。',
    '你拥有独立上下文；不要假设自己能看到主会话完整历史。',
    '优先使用可用工具核实信息；没有依据时明确说不确定。',
    `你最多有 ${UAGENT_MAX_STEPS} 轮模型-工具循环；如果接近上限，停止继续探索并基于已有证据总结。`,
    '工具使用要克制：先判断已有信息是否足够；不要重复查询同一事实；不要为了追求完整而连续读取低价值内容。',
    '检索类任务通常先搜索再选择少量高价值来源读取；除非任务确实需要，不要读取大量相似页面或笔记片段。',
    '如果某个工具返回失败结果，不要直接结束；先判断能否换关键词、缩小范围、改用其他工具或基于已有信息总结。只有整体超时或完全没有可用信息时才报告失败。',
    '输出必须简洁，聚焦可被主 Agent 直接使用的结论、证据和限制。',
  ].join('\n')
}

function buildSubagentPrompt(input: {
  task: string
  context: string
  expectedOutput: string
}) {
  return [
    `任务：${input.task}`,
    input.context ? `必要上下文：\n${input.context}` : '',
    input.expectedOutput ? `期望输出：${input.expectedOutput}` : '期望输出：给出结论、关键依据、必要限制。',
    `工具调用轮数上限：${UAGENT_MAX_STEPS} 轮。`,
    '请直接完成任务，不要解释你的内部流程。',
  ].filter(Boolean).join('\n\n')
}

async function summarizeSubagentAtStepLimit(input: {
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>
  model: string
  role: z.infer<typeof subagentInputSchema>['role']
  task: string
  context: string
  expectedOutput: string
  toolNames: string[]
  toolCalls: SubagentToolCallRecord[]
  rawText: string
  transcript: unknown
}) {
  try {
    const summarizer = new ToolLoopAgent({
      model: createAiChatModel(input.template, input.model),
      instructions: [
        `你是 UAgent 的 ${input.role} subAgent，刚刚达到了工具调用轮数上限。`,
        '不要再调用工具。只基于已经获得的信息，整理一个可交给主 Agent 使用的简洁结果。',
        '必须说明哪些结论有依据，哪些仍不确定。',
      ].join('\n'),
      tools: {},
      stopWhen: isStepCount(1),
    })
    const result = await summarizer.generate({
      prompt: [
        `原任务：${input.task}`,
        input.context ? `必要上下文：\n${input.context}` : '',
        input.expectedOutput ? `期望输出：${input.expectedOutput}` : '',
        input.rawText.trim() ? `已生成文本：\n${input.rawText.trim()}` : '',
        input.toolNames.length > 0 ? `已调用工具：${Array.from(new Set(input.toolNames)).join('、')}` : '',
        input.toolCalls.length > 0 ? `工具调用记录：\n${formatToolCallsForPrompt(input.toolCalls)}` : '',
        `执行记录摘要：\n${truncateText(JSON.stringify(input.transcript), 6000)}`,
        '请输出最终总结，不要提议继续调用工具。',
      ].filter(Boolean).join('\n\n'),
      timeout: {
        totalMs: UAGENT_SUBAGENT_SUMMARY_TIMEOUT_MS,
      },
    })

    return result.text.trim() || input.rawText.trim() || 'subAgent 已达到工具调用轮数上限，但没有生成可用总结。'
  } catch {
    return input.rawText.trim() || 'subAgent 已达到工具调用轮数上限，且自动总结失败。'
  }
}

async function summarizeSubagentFailure(input: {
  template: Pick<AiTemplateRecord, 'providerType' | 'name' | 'baseUrl' | 'apiKey'>
  model: string
  role: z.infer<typeof subagentInputSchema>['role']
  task: string
  context: string
  expectedOutput: string
  toolNames: string[]
  toolCalls: SubagentToolCallRecord[]
  errorMessage: string
  latestText: string
}) {
  if (!input.latestText && input.toolCalls.length === 0) {
    return `subAgent 执行失败：${input.errorMessage}`
  }

  try {
    const summarizer = new ToolLoopAgent({
      model: createAiChatModel(input.template, input.model),
      instructions: [
        `你是 UAgent 的 ${input.role} subAgent，刚刚遇到执行错误。`,
        '不要再调用工具。只基于已经获得的信息，整理一个可交给主 Agent 使用的失败总结。',
        '必须说明已完成的信息、失败位置、错误原因、哪些结论仍不确定。',
      ].join('\n'),
      tools: {},
      stopWhen: isStepCount(1),
    })
    const result = await summarizer.generate({
      prompt: [
        `原任务：${input.task}`,
        input.context ? `必要上下文：\n${input.context}` : '',
        input.expectedOutput ? `期望输出：${input.expectedOutput}` : '',
        input.latestText ? `错误前已生成文本：\n${input.latestText}` : '',
        `最终错误：${input.errorMessage}`,
        input.toolNames.length > 0 ? `已调用工具：${Array.from(new Set(input.toolNames)).join('、')}` : '',
        input.toolCalls.length > 0 ? `工具调用记录：\n${formatToolCallsForPrompt(input.toolCalls)}` : '',
        '请输出最终失败总结，不要提议继续调用工具。',
      ].filter(Boolean).join('\n\n'),
      timeout: {
        totalMs: UAGENT_SUBAGENT_SUMMARY_TIMEOUT_MS,
      },
    })

    return result.text.trim() || input.latestText || `subAgent 执行失败：${input.errorMessage}`
  } catch {
    return input.latestText || `subAgent 执行失败：${input.errorMessage}`
  }
}

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value
}

function previewJson(value: unknown) {
  try {
    return truncateText(JSON.stringify(value), SUBAGENT_TOOL_PREVIEW_MAX_CHARS)
  } catch {
    return truncateText(String(value), SUBAGENT_TOOL_PREVIEW_MAX_CHARS)
  }
}

function formatToolCallsForPrompt(toolCalls: SubagentToolCallRecord[]) {
  return toolCalls
    .map((item, index) => `${index + 1}. ${item.name} ${item.status}${item.errorMessage ? `：${item.errorMessage}` : ''}`)
    .join('\n')
}

function countRepeatedToolFailures(toolCalls: SubagentToolCallRecord[], name: string, input: unknown) {
  const inputPreview = previewJson(input)
  let count = 0

  for (let index = toolCalls.length - 1; index >= 0; index -= 1) {
    const item = toolCalls[index]

    if (!item || item.name !== name || item.inputPreview !== inputPreview || item.status !== 'failed') {
      break
    }

    count += 1
  }

  return count
}

function readLastTextFromMessage(message: UIMessage | null) {
  if (!message) {
    return ''
  }

  for (let index = message.parts.length - 1; index >= 0; index -= 1) {
    const part = message.parts[index]

    if (part?.type === 'text' && part.text.trim()) {
      return part.text.trim()
    }
  }

  return ''
}

function formatSubagentOutputForModel(output: SubagentToolOutput) {
  const lines = [
    'subAgent 执行结果：',
    `任务：${output.task}`,
    output.summary ? `总结：${output.summary}` : '',
    output.errorMessage ? `错误：${output.errorMessage}` : '',
    output.finishReason ? `结束原因：${output.finishReason}` : '',
    output.stepCount > 0 ? `步数：${output.stepCount}` : '',
    output.stoppedByStepLimit ? '提示：已达到子 Agent 步数上限。' : '',
    output.toolCalls.length > 0 ? `工具调用：${formatToolCallsForPrompt(output.toolCalls)}` : '',
  ].filter(Boolean)

  return lines.join('\n')
}

function formatSubagentBatchOutputForModel(output: SubagentBatchToolOutput) {
  const lines = [
    '批量 subAgent 执行结果：',
    `启动：${output.startedCount}，完成：${output.completedCount}，失败：${output.failedCount}，运行中：${output.runningCount}，超限：${output.limitExceededCount}`,
    output.summary ? `总结：\n${output.summary}` : '',
    ...output.results.map((item, index) => [
      `${index + 1}. 任务：${item.task}`,
      item.summary ? `   总结：${item.summary}` : '',
      item.errorMessage ? `   错误：${item.errorMessage}` : '',
      item.stepCount > 0 ? `   步数：${item.stepCount}` : '',
    ].filter(Boolean).join('\n')),
  ].filter(Boolean)

  return lines.join('\n')
}

export const subagentToolDefinition = {
  name: 'subagent_tool',
  displayName: 'subAgent',
  description: '把独立的检索、核查或整理子任务交给独立上下文的 subAgent。',
  policies: [
    '只有当子任务相对独立、需要较多检索/阅读/核查，或会把主上下文塞满时，才使用 subagent_tool。',
    '调用 subagent_tool 前，必须把任务、必要上下文、期望输出写清楚；subAgent 看不到主会话完整历史。',
    '不要把简单问答、只需一个本地工具就能完成的任务、或需要用户即时确认的问题交给 subAgent。',
    'subAgent 的结果只是依据来源之一；最终面向用户的结论仍由你整合与负责。',
  ],
  createTool: (context) => createSubagentTool({
    tavilyApiKey: context.tavilyApiKey,
    ...(context.appendRunEvent ? { appendRunEvent: context.appendRunEvent } : {}),
    ...(context.tryStartSubagent ? { tryStartSubagent: context.tryStartSubagent } : {}),
  }),
} satisfies UAgentToolDefinition

export const subagentBatchToolDefinition = {
  name: 'subagent_batch_tool',
  displayName: '批量 subAgent',
  description: `一次并发启动最多 ${UAGENT_MAX_SUBAGENTS_PER_RUN} 个独立 subAgent。`,
  policies: [
    `当存在 2-${UAGENT_MAX_SUBAGENTS_PER_RUN} 个互相独立、可以并行完成的子任务时，优先使用 subagent_batch_tool，而不是连续调用 subagent_tool。`,
    'subagent_batch_tool 会同时启动子任务，避免第一个 subAgent 阻塞后续 subAgent 的启动。',
    '不要把彼此强依赖、必须等待前一个结果才能定义后一个任务的工作放进同一个批量调用。',
  ],
  createTool: (context) => createSubagentBatchTool({
    tavilyApiKey: context.tavilyApiKey,
    ...(context.appendRunEvent ? { appendRunEvent: context.appendRunEvent } : {}),
    ...(context.tryStartSubagent ? { tryStartSubagent: context.tryStartSubagent } : {}),
  }),
} satisfies UAgentToolDefinition
