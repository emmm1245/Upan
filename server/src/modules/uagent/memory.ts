// 这个文件用于管理 UAgent 长期记忆 Markdown 文件的读取、保存与局部更新。
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'

export const UAGENT_MEMORY_MAX_CHARS = 10_000
export const UAGENT_MEMORY_SECTIONS = [
  'User Preferences',
  'Stable Facts',
  'Reusable Lessons',
  'Tool / Project Constraints',
] as const

const DEFAULT_MEMORY_TEXT = [
  '# UAgent Memory',
  '',
  ...UAGENT_MEMORY_SECTIONS.flatMap((section) => [`## ${section}`, '']),
  '',
].join('\n')

export type UAgentMemoryPatchInput =
  | {
    operation: 'appendToSection'
    section: string
    content: string
  }
  | {
    operation: 'replaceExact'
    oldContent: string
    newContent: string
  }

export function readUAgentMemory() {
  ensureUAgentMemoryFile()

  return fs.readFileSync(getUAgentMemoryPath(), 'utf-8')
}

export function writeUAgentMemory(memoryText: string) {
  validateUAgentMemoryText(memoryText)
  ensureUAgentRoot()
  fs.writeFileSync(getUAgentMemoryPath(), memoryText, 'utf-8')

  return memoryText
}

export function patchUAgentMemory(input: UAgentMemoryPatchInput) {
  const current = readUAgentMemory()
  const next = input.operation === 'appendToSection'
    ? appendToSection(current, input.section, input.content)
    : replaceExact(current, input.oldContent, input.newContent)

  validateUAgentMemoryText(next)
  fs.writeFileSync(getUAgentMemoryPath(), next, 'utf-8')

  return next
}

export function resetUAgentMemory() {
  return writeUAgentMemory(DEFAULT_MEMORY_TEXT)
}

export function validateUAgentMemoryText(memoryText: string) {
  if (memoryText.length > UAGENT_MEMORY_MAX_CHARS) {
    throw new Error(`长期记忆最多 ${UAGENT_MEMORY_MAX_CHARS} 字符。`)
  }
}

function appendToSection(current: string, section: string, content: string) {
  const normalizedSection = section.trim()
  const normalizedContent = content.trim()

  if (!normalizedSection) {
    throw new Error('记忆分区不能为空。')
  }

  if (!normalizedContent) {
    throw new Error('追加内容不能为空。')
  }

  const heading = `## ${normalizedSection}`
  const headingIndex = findSectionHeadingIndex(current, normalizedSection)
  const lineToAppend = normalizedContent.startsWith('- ') ? normalizedContent : `- ${normalizedContent}`

  if (headingIndex < 0) {
    return `${current.trimEnd()}\n\n${heading}\n${lineToAppend}\n`
  }

  const afterHeadingIndex = headingIndex + heading.length
  const nextHeadingMatch = current.slice(afterHeadingIndex).match(/\n##\s+/)
  const insertIndex = nextHeadingMatch
    ? afterHeadingIndex + (nextHeadingMatch.index ?? 0)
    : current.length
  const before = current.slice(0, insertIndex).trimEnd()
  const after = current.slice(insertIndex)

  return `${before}\n${lineToAppend}${after.startsWith('\n') ? after : `\n${after}`}`
}

function findSectionHeadingIndex(memoryText: string, section: string) {
  const escapedSection = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(^|\\n)##\\s+${escapedSection}\\s*(?=\\n|$)`).exec(memoryText)

  if (!match) {
    return -1
  }

  return match.index + (match[1] ? 1 : 0)
}

function replaceExact(current: string, oldContent: string, newContent: string) {
  if (!oldContent) {
    throw new Error('oldContent 不能为空。')
  }

  const count = current.split(oldContent).length - 1

  if (count === 0) {
    throw new Error('未找到要替换的记忆内容。')
  }

  if (count > 1) {
    throw new Error('要替换的记忆内容不唯一，请提供更精确的 oldContent。')
  }

  return current.replace(oldContent, newContent)
}

function ensureUAgentMemoryFile() {
  ensureUAgentRoot()

  if (!fs.existsSync(getUAgentMemoryPath())) {
    writeUAgentMemory(DEFAULT_MEMORY_TEXT)
  }
}

function ensureUAgentRoot() {
  fs.mkdirSync(getRuntimePaths().uagentRootDir, { recursive: true })
}

function getUAgentMemoryPath() {
  return path.join(getRuntimePaths().uagentRootDir, 'memory.md')
}
