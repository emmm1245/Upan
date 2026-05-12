// 这个文件用于提供当前 PDF 书籍内的关键词搜索工具。
import { tool } from 'ai'
import { z } from 'zod'

import { omitMineruImagePlaceholders } from './image-placeholders'
import { normalizeCoverOffset, toReaderPage, toReaderPageCount } from './page-mapping'
import type { MineruPage, MineruPagesJson } from './types'

const inputSchema = z.object({
  query: z.string().trim().min(2).max(200),
  maxResults: z.number().int().min(1).max(12).optional(),
})

type SearchBlock = {
  page: number
  text: string
}

type SearchCandidate = {
  page: number
  score: number
  matchType: 'exact' | 'keywords' | 'similarity'
  snippet: string
  matchedTerms: string[]
}

export function createBookSearchTool(input: {
  pagesJson: MineruPagesJson
  currentPage: number
  coverOffset: number
}) {
  return tool({
    description: [
      '搜索当前阅读书籍的解析全文，返回带当前提示词显示页码的候选文本片段。',
      '当当前页上下文不足，需要在全书中定位概念、人物、术语、段落或证据位置时使用。',
      '如果结果过多，应根据返回片段继续缩小关键词；如果需要完整上下文，再使用 read_book_pages_tool 读取对应页。',
      '推荐和 read_book_pages_tool 结合使用，以获取更详细的内容。',
    ].join(''),
    inputSchema,
    execute: async ({ query, maxResults }) => searchBookPages({
      pages: input.pagesJson.pages,
      pageCount: input.pagesJson.pageCount,
      currentPage: input.currentPage,
      coverOffset: input.coverOffset,
      query,
      maxResults: maxResults ?? 8,
    }),
  })
}

export const bookSearchToolDefinition = {
  name: 'book_search_tool',
  displayName: '书内搜索',
  description: '搜索当前 PDF 书籍全文，返回相关页码和文本片段。',
}

function searchBookPages(input: {
  pages: MineruPage[]
  pageCount: number
  currentPage: number
  coverOffset: number
  query: string
  maxResults: number
}) {
  const query = input.query.trim()
  const coverOffset = normalizeCoverOffset(input.coverOffset)
  const normalizedQuery = normalizeText(query)
  const terms = extractSearchTerms(query)
  const blocks = input.pages.filter((page) => page.page > coverOffset).flatMap(splitPageBlocks)
  const candidates = blocks
    .map((block) => scoreBlock({
      block,
      normalizedQuery,
      terms,
      currentPage: input.currentPage,
    }))
    .filter((candidate): candidate is SearchCandidate => candidate !== null)
    .sort((left, right) => right.score - left.score)

  const pageCounts = new Map<number, number>()
  const results: SearchCandidate[] = []

  for (const candidate of candidates) {
    const count = pageCounts.get(candidate.page) ?? 0

    if (count >= 2) {
      continue
    }

    results.push(candidate)
    pageCounts.set(candidate.page, count + 1)

    if (results.length >= input.maxResults) {
      break
    }
  }

  return {
    query,
    pageCount: toReaderPageCount(input.pageCount, coverOffset),
    totalMatches: candidates.length,
    returned: results.length,
    truncated: candidates.length > results.length,
    searchMode: resolveSearchMode(results),
    results: results.map((result) => ({
      ...result,
      page: toReaderPage(result.page, coverOffset),
    })),
  }
}

function splitPageBlocks(page: MineruPage): SearchBlock[] {
  const content = omitMineruImagePlaceholders(page.content).trim()

  if (!content) {
    return []
  }

  const paragraphs = content.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean)
  const source = paragraphs.length > 1 ? paragraphs : chunkText(content, 900)

  return source.map((text) => ({
    page: page.page,
    text,
  }))
}

function chunkText(text: string, size: number) {
  const chunks: string[] = []

  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size))
  }

  return chunks
}

function scoreBlock(input: {
  block: SearchBlock
  normalizedQuery: string
  terms: string[]
  currentPage: number
}): SearchCandidate | null {
  const normalizedText = normalizeText(input.block.text)
  const pageDistancePenalty = Math.min(Math.abs(input.block.page - input.currentPage), 40) * 0.2

  if (input.normalizedQuery && normalizedText.includes(input.normalizedQuery)) {
    return {
      page: input.block.page,
      score: 1000 - pageDistancePenalty,
      matchType: 'exact',
      snippet: buildSnippet(input.block.text, input.normalizedQuery, input.terms),
      matchedTerms: input.terms.length > 0 ? input.terms : [input.normalizedQuery],
    }
  }

  const matchedTerms = input.terms.filter((term) => normalizedText.includes(normalizeText(term)))

  if (matchedTerms.length === 0) {
    return null
  }

  const coverage = matchedTerms.length / Math.max(input.terms.length, 1)

  if (coverage < 0.35 && matchedTerms.length < 2) {
    return null
  }

  const matchType = coverage >= 0.6 ? 'keywords' : 'similarity'

  return {
    page: input.block.page,
    score: (matchType === 'keywords' ? 500 : 260) + coverage * 120 + matchedTerms.length * 8 - pageDistancePenalty,
    matchType,
    snippet: buildSnippet(input.block.text, '', matchedTerms),
    matchedTerms,
  }
}

function extractSearchTerms(query: string) {
  const normalized = normalizeText(query)
  const words = normalized.match(/[a-z0-9][a-z0-9_-]{1,}|[\u4e00-\u9fff]{2,}/g) ?? []
  const unique = Array.from(new Set(words))

  if (unique.length > 0 && unique.join('').length >= Math.min(normalized.length, 6)) {
    return unique.slice(0, 16)
  }

  return Array.from(new Set(buildShingles(normalized, normalized.length > 24 ? 4 : 3))).slice(0, 20)
}

function buildShingles(text: string, size: number) {
  const compact = text.replace(/\s+/g, '')
  const shingles: string[] = []

  for (let index = 0; index <= compact.length - size; index += 1) {
    shingles.push(compact.slice(index, index + size))
  }

  return shingles
}

function buildSnippet(text: string, normalizedQuery: string, terms: string[]) {
  const normalizedText = normalizeText(text)
  const anchors = [
    normalizedQuery,
    ...terms.map(normalizeText),
  ].filter(Boolean)
  const anchor = anchors.find((item) => normalizedText.includes(item)) ?? ''
  const normalizedIndex = anchor ? normalizedText.indexOf(anchor) : 0
  const approximateIndex = normalizedText.length > 0
    ? Math.floor((normalizedIndex / normalizedText.length) * text.length)
    : 0
  const start = Math.max(0, approximateIndex - 220)
  const end = Math.min(text.length, approximateIndex + 380)
  const prefix = start > 0 ? '...' : ''
  const suffix = end < text.length ? '...' : ''

  return `${prefix}${text.slice(start, end).trim()}${suffix}`
}

function resolveSearchMode(results: SearchCandidate[]) {
  if (results.some((item) => item.matchType === 'exact')) {
    return 'exact'
  }

  if (results.some((item) => item.matchType === 'keywords')) {
    return 'keywords'
  }

  return results.length > 0 ? 'similarity' : 'none'
}

function normalizeText(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
