// 管理沙箱探测、限时运行、后台输出与任务取消。
import { fork } from 'node:child_process'
import path from 'node:path'
import { getRuntimePaths } from '../../config/paths'

type Input = { code: string; python: boolean; files: { path: string; data: string }[] }
type Status = { supported: boolean; python: boolean }
type Result = { output: string; exitCode: number; timedOut: boolean; truncated: boolean; cancelled: boolean }

function invoke<T>(input: Input | 'probe', signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    const base = getRuntimePaths().resourceDir
    const packaged = base.includes('app.asar') ? base.replace('app.asar', 'app.asar.unpacked') : base
    const worker = path.join(packaged, 'sandbox.cjs')
    const node = require.resolve('node-win-x64/bin/node.exe', { paths: [packaged] }).replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)
    const child = fork(worker, [], {
      execPath: node, execArgv: [], silent: true,
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP, LOCALAPPDATA: process.env.LOCALAPPDATA },
    })
    const stop = () => { if (child.connected) child.send('stop') }
    signal?.addEventListener('abort', stop, { once: true })
    const timeout = setTimeout(() => child.kill(), 40000)
    child.on('error', reject)
    child.once('message', (result: T & { error?: string }) => {
      if (result.error) reject(new Error(result.error))
      else resolve(result)
    })
    child.once('close', () => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', stop)
      reject(new Error('沙箱服务不可用，任务未完成。'))
    })
    child.send(input)
  })
}

let status: Promise<Status> | undefined
export function sandboxStatus() {
  status ??= invoke<Status>('probe').catch(() => ({ supported: false, python: false }))
  return status
}

type Job = { session: string; controller: AbortController; done: Promise<Result>; result?: Result | { error: string } }
const jobs = new Map<string, Job>()

export function runJob(session: string, id: string, input: Input, signal: AbortSignal, background: boolean) {
  if (Array.from(jobs.values()).filter(job => !job.result).length >= 2) throw new Error('最多并行执行两个任务。')
  const controller = new AbortController()
  const done = invoke<Result>(input, AbortSignal.any([signal, controller.signal]))
  const job: Job = { session, controller, done }
  jobs.set(id, job)
  done.then(result => { job.result = result }, (error: Error) => { job.result = { error: error.message } })
    .finally(() => setTimeout(() => jobs.delete(id), 300000).unref())
  return background ? { taskId: id, running: true } : done
}

export function listJobs() {
  return Array.from(jobs, ([id, job]) => ({ id, sessionId: job.session, running: !job.result, result: job.result }))
}

export function jobAction(session: string, id: string, stop: boolean) {
  const job = jobs.get(id)
  if (!job || job.session !== session) throw new Error('任务不存在或已过期。')
  if (stop) job.controller.abort()
  return job.result ?? job.done
}

export function stopJobs(session?: string) {
  for (const [id, job] of jobs) {
    if (!session || job.session === session) {
      job.controller.abort()
      jobs.delete(id)
    }
  }
}
