// 分页遍历工作文件，按版本复用本轮的文本索引，不把外部内容持久化。
import { join, matchesGlob } from 'node:path'
import { setImmediate as yieldToLoop } from 'node:timers/promises'
import { filePath, listFiles, localRoot, mediaFor, readFile } from './workspace'
import { folderIdentity, readLocalFile, walkLocalFiles } from './project-folder'

export function fileSearch(scope: string, signal: AbortSignal) {
  const index = new Map<string, { revision: string; content: string; lower: string }>()
  let characters = 0
  return async (input: { query?: string; pattern?: string; offset?: number }, external = '') => {
    const root = external || localRoot(scope)
    const identity = root && folderIdentity(root)
    const source = root ? walkLocalFiles(root, filePath, mediaFor) : listFiles(scope)
    const query = input.query?.toLowerCase()
    const matches: Array<{ path: string; line: number; text: string }> = []
    const paths: string[] = []
    let skip = input.offset ?? 0
    let skipped = 0
    let scanned = 0
    let truncated = false
    for (const file of source) {
      if (++scanned % 32 === 0) {
        await yieldToLoop()
        if (root && folderIdentity(root) !== identity) throw new Error('目录发生变化，请重新搜索。')
      }
      signal.throwIfAborted()
      if (input.pattern && !matchesGlob(file.path, input.pattern)) continue
      const name = external ? join(root, file.path) : file.path
      if (!query) {
        if (skip-- > 0) continue
        if (paths.length >= 100) { truncated = true; break }
        paths.push(name)
        continue
      }
      if (file.media !== 'text/plain') continue
      let record = index.get(name)
      if (record?.revision !== file.revision) {
        try {
          const item = root ? readLocalFile(root, file.path, file.media) : readFile(scope, name)
          if (!item) { skipped++; continue }
          const content = item.content.toString()
          record = { revision: item.revision, content, lower: content.toLowerCase() }
          characters += content.length
          if (characters > 8_000_000) { index.clear(); characters = content.length }
          index.set(name, record)
        } catch { skipped++; continue }
      }
      if (!record.lower.includes(query)) continue
      let line = 0
      for (const text of record.content.split('\n')) {
        line++
        const hit = text.toLowerCase().indexOf(query)
        if (hit < 0 || skip-- > 0) continue
        if (matches.length === 50) { truncated = true; break }
        matches.push({ path: name, line, text: text.slice(Math.max(0, hit - 60), hit + 180) })
      }
      if (truncated) break
    }
    return { paths, matches, truncated, scanned, skipped,
      ...(truncated ? { nextOffset: (input.offset ?? 0) + paths.length + matches.length } : {}) }
  }
}
