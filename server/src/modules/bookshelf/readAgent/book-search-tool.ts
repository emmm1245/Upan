// 这个文件用于提供当前 PDF 书籍内的关键词搜索工具。
import { tool } from 'ai'
import { z } from 'zod'

import { omitMineruImagePlaceholders } from './image-placeholders'
import { normalizeCoverOffset, toReaderPage, toReaderPageCount } from './page-mapping'
import type { MineruPage, MineruPagesJson } from './types'

const inputSchema = z.object({
  query: z.string().trim().min(2).max(200).describe('ripgrep 风格搜索模式。默认按正则搜索；多个候选词用 |，不要用空格堆关键词。'),
  maxResults: z.number().int().min(1).max(10).optional().describe('本次最多返回几条结果，默认 5，最多 10。'),
  offset: z.number().int().min(0).optional().describe('分页起点；当 hasMore 为 true 时，用 nextOffset 查看更多。'),
  regex: z.boolean().optional().describe('是否按正则搜索，默认 true；设为 false 时等同纯文本搜索。'),
  caseSensitive: z.boolean().optional().describe('是否大小写敏感；不传时使用 smart case。'),
  contextLines: z.number().int().min(0).max(3).optional().describe('命中行前后返回的上下文行数，默认 1。'),
})

type SearchLine = {
  page: number
  lineNumber: number
  text: string
}

type SearchResult = {
  page: number
  lineNumber: number
  matchCount: number
  matchedPatterns: string[]
  matchedPatternCount: number
  matchType: 'literal' | 'regex'
  before: string[]
  line: string
  after: string[]
}

export function createBookSearchTool(input: {
  pagesJson: MineruPagesJson
  currentPage: number
  coverOffset: number
}) {
  return tool({
    description: [
      '像 ripgrep 一样搜索当前阅读书籍的解析全文，返回少量命中行和上下文。',
      'query 默认按正则表达式处理；多个候选词用 | 连接，例如“命令接口|命令行接口|用户接口”。',
      '不要用空格堆关键词；如果要按原文短语搜索，可设置 regex=false。',
      '仅在当前页上下文不足，需要在全书中定位概念、人物、术语、段落或证据位置时使用。',
      '默认只返回第一屏结果；若 hasMore 为 true 且当前结果不足以回答，可用 nextOffset 继续搜索更多。',
      '如需完整上下文，再使用 read_book_pages_tool 读取对应页。',
      '推荐和 read_book_pages_tool 结合使用，以获取更详细的内容。',
    ].join(''),
    inputSchema,
    execute: async ({ query, maxResults, offset, regex, caseSensitive, contextLines }) => searchBookPages({
      pages: input.pagesJson.pages,
      pageCount: input.pagesJson.pageCount,
      currentPage: input.currentPage,
      coverOffset: input.coverOffset,
      query,
      maxResults: maxResults ?? 5,
      offset: offset ?? 0,
      regex: regex ?? true,
      caseSensitive,
      contextLines: contextLines ?? 1,
    }),
  })
}

export const bookSearchToolDefinition = {
  name: 'book_search_tool',
  displayName: '书内搜索',
  description: '搜索当前 PDF 书籍全文，分页返回命中行和上下文片段。',
}

function searchBookPages(input: {
  pages: MineruPage[]
  pageCount: number
  currentPage: number
  coverOffset: number
  query: string
  maxResults: number
  offset: number
  regex: boolean
  caseSensitive: boolean | undefined
  contextLines: number
}) {
  const query = input.query.trim()
  const coverOffset = normalizeCoverOffset(input.coverOffset)
  let matcher: SearchMatcher

  try {
    matcher = createMatcher({
      query,
      regex: input.regex,
      caseSensitive: input.caseSensitive ?? shouldUseCaseSensitiveSearch(query),
    })
  } catch (error) {
    return {
      query,
      pageCount: toReaderPageCount(input.pageCount, coverOffset),
      offset: 0,
      nextOffset: null,
      hasMore: false,
      totalMatches: 0,
      returned: 0,
      searchMode: 'regex',
      caseSensitive: input.caseSensitive ?? shouldUseCaseSensitiveSearch(query),
      error: 'invalid_regex',
      message: error instanceof Error ? error.message : '正则表达式无效。',
      results: [],
    }
  }

  const indexedPages = input.pages
    .filter((page) => page.page > coverOffset)
    .map((page) => ({
      page: page.page,
      lines: splitPageLines(page),
    }))

  const candidates = indexedPages
    .flatMap((page) => buildPageResults({
      page: page.page,
      lines: page.lines,
      matcher,
      matchType: input.regex ? 'regex' : 'literal',
      contextLines: input.contextLines,
    }))
    .sort((left, right) => compareResults(left, right, input.currentPage))

  const start = Math.min(input.offset, candidates.length)
  const end = Math.min(start + input.maxResults, candidates.length)
  const results = candidates.slice(start, end)
  const hasMore = end < candidates.length

  return {
    query,
    pageCount: toReaderPageCount(input.pageCount, coverOffset),
    offset: start,
    nextOffset: hasMore ? end : null,
    hasMore,
    totalMatches: candidates.length,
    returned: results.length,
    searchMode: input.regex ? 'regex' : 'literal',
    caseSensitive: matcher.caseSensitive,
    results: results.map((result) => ({
      ...result,
      page: toReaderPage(result.page, coverOffset),
    })),
  }
}

function splitPageLines(page: MineruPage): SearchLine[] {
  const content = omitMineruImagePlaceholders(page.content).trim()

  if (!content) {
    return []
  }

  const source = content
    .split(/\r?\n/)
    .flatMap((line) => splitLongLine(line.trim(), 220))
    .filter(Boolean)

  return source.map((text, index) => ({
    page: page.page,
    lineNumber: index + 1,
    text,
  }))
}

function splitLongLine(text: string, size: number) {
  if (!text) {
    return []
  }

  if (text.length <= size) {
    return [text]
  }

  const chunks: string[] = []

  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size))
  }

  return chunks
}

function buildPageResults(input: {
  page: number
  lines: SearchLine[]
  matcher: SearchMatcher
  matchType: SearchResult['matchType']
  contextLines: number
}) {
  const results: SearchResult[] = []

  for (const [index, line] of input.lines.entries()) {
    const matchCount = input.matcher.countMatches(line.text)

    if (matchCount === 0) {
      continue
    }

    const matchedPatterns = input.matcher.findMatchedPatterns(line.text)
    const beforeStart = Math.max(0, index - input.contextLines)
    const afterEnd = Math.min(input.lines.length, index + input.contextLines + 1)

    results.push({
      page: input.page,
      lineNumber: line.lineNumber,
      matchCount,
      matchedPatterns,
      matchedPatternCount: matchedPatterns.length,
      matchType: input.matchType,
      before: input.lines.slice(beforeStart, index).map((item) => item.text),
      line: line.text,
      after: input.lines.slice(index + 1, afterEnd).map((item) => item.text),
    })
  }

  return results
}

type SearchMatcher = {
  caseSensitive: boolean
  countMatches: (text: string) => number
  findMatchedPatterns: (text: string) => string[]
}

function createMatcher(input: {
  query: string
  regex: boolean
  caseSensitive: boolean
}): SearchMatcher {
  if (!input.regex) {
    const needle = input.caseSensitive ? input.query : input.query.toLowerCase()

    return {
      caseSensitive: input.caseSensitive,
      countMatches: (text) => countLiteralMatches(
        input.caseSensitive ? text : text.toLowerCase(),
        needle,
      ),
      findMatchedPatterns: (text) => countLiteralMatches(
        input.caseSensitive ? text : text.toLowerCase(),
        needle,
      ) > 0 ? [input.query] : [],
    }
  }

  const flags = input.caseSensitive ? 'g' : 'gi'
  const pattern = new RegExp(input.query, flags)
  const branchPatterns = splitRegexAlternatives(input.query)
    .map((source) => ({
      source,
      pattern: new RegExp(source, flags),
    }))

  return {
    caseSensitive: input.caseSensitive,
    countMatches: (text) => countRegexMatches(text, pattern),
    findMatchedPatterns: (text) => pruneContainedPatternMatches(branchPatterns
      .map((item) => ({
        source: item.source,
        spans: collectRegexMatchSpans(text, item.pattern),
      }))
      .filter((item) => item.spans.length > 0)),
  }
}

function countLiteralMatches(text: string, query: string) {
  if (!query) {
    return 0
  }

  let count = 0
  let index = 0

  while (index < text.length) {
    const found = text.indexOf(query, index)

    if (found === -1) {
      break
    }

    count += 1
    index = found + Math.max(query.length, 1)
  }

  return count
}

function countRegexMatches(text: string, pattern: RegExp) {
  pattern.lastIndex = 0

  const matches = text.match(pattern)

  return matches?.length ?? 0
}

function collectRegexMatchSpans(text: string, pattern: RegExp) {
  const spans: Array<{ start: number, end: number }> = []
  pattern.lastIndex = 0

  for (;;) {
    const match = pattern.exec(text)

    if (!match) {
      break
    }

    const start = match.index
    const end = start + match[0].length
    spans.push({ start, end })

    if (match[0].length === 0) {
      pattern.lastIndex += 1
    }
  }

  return spans
}

function pruneContainedPatternMatches(matches: Array<{
  source: string
  spans: Array<{ start: number, end: number }>
}>) {
  return matches
    .filter((match) => match.spans.some((span) => !matches.some((other) => {
      if (other.source === match.source || other.source.length <= match.source.length) {
        return false
      }

      return other.spans.some((otherSpan) => otherSpan.start <= span.start && otherSpan.end >= span.end)
    })))
    .map((match) => match.source)
}

function shouldUseCaseSensitiveSearch(query: string) {
  return /[A-Z]/.test(query)
}

function compareResults(left: SearchResult, right: SearchResult, currentPage: number) {
  const patternDiff = right.matchedPatternCount - left.matchedPatternCount

  if (patternDiff !== 0) {
    return patternDiff
  }

  const matchDiff = right.matchCount - left.matchCount

  if (matchDiff !== 0) {
    return matchDiff
  }

  const leftDistance = Math.abs(left.page - currentPage)
  const rightDistance = Math.abs(right.page - currentPage)
  const distanceDiff = leftDistance - rightDistance

  if (distanceDiff !== 0) {
    return distanceDiff
  }

  return left.page - right.page || left.lineNumber - right.lineNumber
}

function splitRegexAlternatives(query: string) {
  const alternatives: string[] = []
  let current = ''
  let escaping = false
  let inCharacterClass = false
  let groupDepth = 0

  for (const char of query) {
    if (escaping) {
      current += char
      escaping = false
      continue
    }

    if (char === '\\') {
      current += char
      escaping = true
      continue
    }

    if (char === '[') {
      current += char
      inCharacterClass = true
      continue
    }

    if (char === ']') {
      current += char
      inCharacterClass = false
      continue
    }

    if (char === '(' && !inCharacterClass) {
      current += char
      groupDepth += 1
      continue
    }

    if (char === ')' && !inCharacterClass) {
      current += char
      groupDepth = Math.max(0, groupDepth - 1)
      continue
    }

    if (char === '|' && !inCharacterClass && groupDepth === 0) {
      alternatives.push(current)
      current = ''
      continue
    }

    current += char
  }

  alternatives.push(current)

  const unique = Array.from(new Set(alternatives.map((item) => item.trim()).filter(Boolean)))

  return unique.length > 0 ? unique : [query]
}
