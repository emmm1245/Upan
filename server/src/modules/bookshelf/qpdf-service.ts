// 这个文件用于调用内置 qpdf 将 PDF 按页码范围无损拆分为临时切片。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'

export type QpdfPageRange = {
  pageStart: number
  pageEnd: number
}

export async function splitPdfByPageRanges(inputPath: string, outputDir: string, ranges: QpdfPageRange[]) {
  fs.rmSync(outputDir, { recursive: true, force: true })
  fs.mkdirSync(outputDir, { recursive: true })

  const outputPaths: string[] = []

  for (const [index, range] of ranges.entries()) {
    const outputPath = path.join(outputDir, `chunk-${String(index + 1).padStart(3, '0')}.pdf`)

    await runQpdf([
      '--empty',
      '--pages',
      inputPath,
      `${range.pageStart}-${range.pageEnd}`,
      '--',
      outputPath,
    ])
    outputPaths.push(outputPath)
  }

  return outputPaths
}

function runQpdf(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const qpdfPath = resolveQpdfPath()
    const child = spawn(qpdfPath, args, {
      windowsHide: true,
    })
    let stderr = ''

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })

    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) {
        resolve()
        return
      }

      reject(new Error(stderr.trim() || `qpdf exited with code ${code}`))
    })
  })
}

function resolveQpdfPath() {
  const candidates = buildQpdfPathCandidates()
  const matched = candidates.find((candidate) => fs.existsSync(candidate))

  if (matched) {
    return matched
  }

  throw new Error(`未找到内置 qpdf，请将 qpdf 可执行文件放到：${candidates[0]}`)
}

function buildQpdfPathCandidates() {
  const platformDir = getQpdfPlatformDir()
  const executableName = process.platform === 'win32' ? 'qpdf.exe' : 'qpdf'
  const runtimePaths = getRuntimePaths()
  const processWithResources = process as NodeJS.Process & { resourcesPath?: string }
  const paths: string[] = []

  if (processWithResources.resourcesPath) {
    paths.push(path.join(processWithResources.resourcesPath, 'bin', 'qpdf', platformDir, executableName))
  }

  paths.push(
    path.join(runtimePaths.cwd, 'vendor', 'qpdf', platformDir, executableName),
    path.join(runtimePaths.resourceDir, '..', '..', '..', 'vendor', 'qpdf', platformDir, executableName),
    path.join(process.cwd(), 'vendor', 'qpdf', platformDir, executableName),
    path.join(process.cwd(), '..', 'vendor', 'qpdf', platformDir, executableName),
  )

  return Array.from(new Set(paths.map((candidate) => path.resolve(candidate))))
}

function getQpdfPlatformDir() {
  if (process.platform === 'win32') {
    return 'win32'
  }

  if (process.platform === 'darwin') {
    return `darwin-${process.arch}`
  }

  if (process.platform === 'linux') {
    return `linux-${process.arch}`
  }

  throw new Error(`当前平台不支持 qpdf：${process.platform}-${process.arch}`)
}
