// 这个文件用于驱动 UAgent 定时任务检查、补跑与实际执行。
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { type UIMessage } from 'ai'

import {
  cancelAllActiveUAgentRuns,
  createUAgentSessionRecord,
  formatUAgentTaskSessionTitle,
  prepareUAgentChat,
} from './runtime'
import {
  appendUAgentTaskStreamChunk,
  beginUAgentTaskStream,
  closeUAgentTaskStream,
  emitUAgentTaskEvent,
} from './task-events'
import { getUAgentRunById } from './repository'
import {
  getUAgentScheduleTaskById,
  listUAgentScheduleTasks,
  updateUAgentScheduleTask,
  type UAgentScheduleTaskRecord,
} from './task-repository'

let schedulerTimer: NodeJS.Timeout | null = null
let checkingPromise: Promise<void> | null = null
const execFileAsync = promisify(execFile)
const UAGENT_NETWORK_CHECK_HOST = 'www.baidu.com'
const activeTaskRuns = new Set<Promise<void>>()

export function startUAgentTaskScheduler() {
  if (schedulerTimer) {
    return
  }

  void checkAndRunDueUAgentTasks()

  schedulerTimer = setInterval(() => {
    void checkAndRunDueUAgentTasks()
  }, 60_000)
}

export async function stopUAgentTaskScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer)
    schedulerTimer = null
  }

  await checkingPromise
  cancelAllActiveUAgentRuns()
  await Promise.allSettled([...activeTaskRuns])
}

export async function runUAgentScheduleTaskNow(taskId: string) {
  const task = getUAgentScheduleTaskById(taskId)

  if (!task) {
    throw new Error('定时任务不存在。')
  }

  return startUAgentScheduleTask(task)
}

async function checkAndRunDueUAgentTasks() {
  if (checkingPromise) {
    return checkingPromise
  }

  checkingPromise = (async () => {
    const now = new Date()
    const tasks = listUAgentScheduleTasks()

    for (const task of tasks) {
      if (!shouldRunUAgentTask(task, now)) {
        continue
      }

      try {
        await startUAgentScheduleTask(task)
      } catch {
        // 保持最小实现，失败状态由会话和运行记录承载。
      }
    }
  })()

  try {
    await checkingPromise
  } finally {
    checkingPromise = null
  }
}

async function startUAgentScheduleTask(task: UAgentScheduleTaskRecord) {
  await assertSystemNetworkAvailable()

  const now = new Date()
  const session = createUAgentSessionRecord({
    title: formatUAgentTaskSessionTitle(task.name, now),
  })

  if (!session) {
    throw new Error('创建 UAgent 定时任务会话失败。')
  }

  const prepared = await prepareUAgentChat({
    id: session.id,
    scheduled: true,
    message: buildScheduledTaskMessage(task.prompt),
    reasoning: {
      enabled: null,
      effort: null,
    },
  })
  const runDay = getLocalDayKey(now)

  updateUAgentScheduleTask(task.id, {
    lastRunDay: runDay,
    lastSessionId: session.id,
    updatedAt: new Date().toISOString(),
  })

  beginUAgentTaskStream(session.id, prepared.runId)
  emitUAgentTaskEvent({
    type: 'task-run-started',
    taskId: task.id,
    sessionId: session.id,
    runId: prepared.runId,
    runStatus: 'running',
  })

  const taskRun = consumeScheduledTaskStream(task.id, session.id, prepared)
  activeTaskRuns.add(taskRun)
  void taskRun.finally(() => {
    activeTaskRuns.delete(taskRun)
  })

  return {
    taskId: task.id,
    sessionId: session.id,
    runId: prepared.runId,
  }
}

async function consumeScheduledTaskStream(
  taskId: string,
  sessionId: string,
  prepared: Awaited<ReturnType<typeof prepareUAgentChat>>,
) {
  try {
    const stream = prepared.result.toUIMessageStream({
      originalMessages: prepared.originalMessages,
      generateMessageId: () => randomUUID(),
      sendReasoning: true,
      redactToolErrors: false,
      onFinish: prepared.onFinish,
      onError: prepared.onError,
    })

    for await (const chunk of stream) {
      appendUAgentTaskStreamChunk(prepared.runId, chunk)
    }
    const run = getUAgentRunById(prepared.runId)
    const runStatus = run?.status === 'failed' ? 'failed' : 'completed'

    closeUAgentTaskStream(prepared.runId)
    emitUAgentTaskEvent({
      type: 'task-run-finished',
      taskId,
      sessionId,
      runId: prepared.runId,
      runStatus,
    })
  } catch (error) {
    prepared.onError(error)
    closeUAgentTaskStream(prepared.runId)

    emitUAgentTaskEvent({
      type: 'task-run-finished',
      taskId,
      sessionId,
      runId: prepared.runId,
      runStatus: 'failed',
    })
  }
}

function shouldRunUAgentTask(task: UAgentScheduleTaskRecord, now: Date) {
  if (!task.enabled) {
    return false
  }

  const today = getLocalDayKey(now)

  if (task.lastRunDay === today) {
    return false
  }

  if (task.scheduleType === 'weekly') {
    return task.weekday === now.getDay()
  }

  const scheduledMinutes = readTimeHmMinutes(task.timeHm)

  if (scheduledMinutes === null) {
    return false
  }

  return now.getHours() * 60 + now.getMinutes() >= scheduledMinutes
}

async function assertSystemNetworkAvailable() {
  const args = process.platform === 'win32'
    ? ['-n', '1', '-w', '3000', UAGENT_NETWORK_CHECK_HOST]
    : ['-c', '1', '-W', '3', UAGENT_NETWORK_CHECK_HOST]

  try {
    await execFileAsync('ping', args)
  } catch {
    throw new Error('系统网络预检失败，已跳过本次 UAgent 定时任务，将在下次轮询重试。')
  }
}

function buildScheduledTaskMessage(prompt: string): UIMessage {
  return {
    id: randomUUID(),
    role: 'user',
    parts: [{
      type: 'text',
      text: prompt,
    }],
  }
}

function getLocalDayKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function readTimeHmMinutes(input: string) {
  const matched = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.trim())

  if (!matched) {
    return null
  }

  return Number(matched[1]) * 60 + Number(matched[2])
}
