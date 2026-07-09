// 这个文件用于串联 PDF 阅读助手的上下文读取、Agent 创建和流式执行。
import fs from 'node:fs'
import path from 'node:path'

import { convertToModelMessages, type UIMessage } from 'ai'

import { getRuntimePaths } from '../../../config/paths'
import { getAiApiBindingByKey } from '../../ai/repository'
import { resolveAiFeatureConfig, resolveTemplateModelCapability } from '../../ai/provider'
import { resolveAiReasoningControl, type AiReasoningEffort } from '../../ai/reasoning-controls'
import { getBookshelfBookById } from '../repository'
import type { BookshelfReadingSlot } from '../repository'
import { getBookshelfMineruJob } from '../mineru-repository'
import { createReadAgent } from './agent'
import { buildReadAgentSystemPrompt } from './prompt'
import { getReadAgentTools, listReadAgentRuntimeToolMetas, listReadAgentToolMetas } from './tools'
import { omitMineruImagePlaceholders } from './image-placeholders'
import { COVER_OFFSET_PAGE_CONTENT, normalizeCoverOffset, toReaderPage, toReaderPageCount } from './page-mapping'
import type { MineruPagesJson, ReadAgentOutlineNode } from './types'

const READ_AGENT_FEATURE_KEY = 'bookshelf.pdf-reader-assistant'

type ReadAgent = ReturnType<typeof createReadAgent>

export async function prepareBookshelfReaderAssistantChat(input: {
  bookId: string
  slot: BookshelfReadingSlot
  currentPage: number
  contextMode: 'nearby' | 'deep'
  reasoning: {
    enabled: boolean | null
    effort: AiReasoningEffort | null
  }
  messages: UIMessage[]
  outlineItems: ReadAgentOutlineNode[]
  onStepFinish?: Parameters<ReadAgent['stream']>[0]['onStepFinish']
}) {
  const book = getBookshelfBookById(input.bookId, input.slot)

  if (!book) {
    throw new Error('书籍不存在。')
  }

  const pagesJson = readMineruPagesJson(input.bookId)
  const coverOffset = normalizeCoverOffset(book.coverOffset)
  const pagesContext = buildPagesContext(pagesJson, input.currentPage, input.contextMode, coverOffset)

  if (!pagesContext) {
    throw new Error('当前页附近没有可用解析内容，请先确认解析已完成。')
  }

  const runtime = getBookshelfReaderAssistantRuntimeInfo()
  const { template } = resolveAiFeatureConfig(READ_AGENT_FEATURE_KEY)
  const tavilyBinding = getAiApiBindingByKey('tavily')
  const toolContext = {
    tavilyApiKey: tavilyBinding?.apiKey ?? '',
    pagesJson,
    currentPage: input.currentPage,
    coverOffset,
    outlineItems: input.outlineItems,
  }
  const tools = getReadAgentTools(toolContext)
  const agent = createReadAgent({
    template,
    model: runtime.model,
    tools,
    instructions: buildReadAgentSystemPrompt({
      bookName: book.name,
      currentPage: toReaderPage(input.currentPage, coverOffset),
      pageCount: toReaderPageCount(pagesJson.pageCount, coverOffset),
      pagesContext,
      tools: listReadAgentToolMetas(toolContext),
    }),
    reasoningPreference: {
      ...(input.reasoning.enabled === null ? {} : { enabled: input.reasoning.enabled }),
      ...(input.reasoning.effort === null ? {} : { effort: input.reasoning.effort }),
    },
  })
  const modelMessages = await convertToModelMessages(input.messages, {
    ignoreIncompleteToolCalls: true,
  })
  const result = await agent.stream({
    messages: modelMessages,
    ...(input.onStepFinish === undefined ? {} : { onStepFinish: input.onStepFinish }),
  })

  return {
    result,
    originalMessages: input.messages,
  }
}

export function getBookshelfReaderAssistantRuntimeInfo() {
  const { binding, template } = resolveAiFeatureConfig(READ_AGENT_FEATURE_KEY)
  const modelCapability = resolveTemplateModelCapability(template, binding.model)
  const tavilyBinding = getAiApiBindingByKey('tavily')

  return {
    featureKey: READ_AGENT_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    contextWindowTokens: modelCapability?.contextWindowTokens ?? 128_000,
    providerType: template.providerType,
    reasoningControl: resolveAiReasoningControl(template.providerType, binding.model),
    tools: listReadAgentRuntimeToolMetas({
      tavilyApiKey: tavilyBinding?.apiKey ?? '',
    }),
  }
}

function readMineruPagesJson(bookId: string): MineruPagesJson {
  const job = getBookshelfMineruJob(bookId)
  const pagesJsonPath = job?.pagesJsonPath ?? path.join(getBookMineruDir(bookId), 'pages.json')

  if (!job || job.state !== 'done' || !fs.existsSync(pagesJsonPath)) {
    throw new Error('PDF 还没有完成 MinerU 解析，请先在书架总览页完成解析。')
  }

  return JSON.parse(fs.readFileSync(pagesJsonPath, 'utf-8')) as MineruPagesJson
}

function buildPagesContext(
  pagesJson: MineruPagesJson,
  currentPage: number,
  contextMode: 'nearby' | 'deep',
  coverOffset: number,
) {
  if (currentPage <= coverOffset) {
    return `【第 0 页（当前页）】\n${COVER_OFFSET_PAGE_CONTENT}`
  }

  const pageMap = new Map(pagesJson.pages.map((page) => [page.page, page.content]))
  const radius = contextMode === 'deep' ? 10 : 1
  const pageNumbers = Array.from({ length: radius * 2 + 1 }, (_, index) => currentPage - radius + index)
    .filter((page) => page > coverOffset && page <= pagesJson.pageCount)

  return pageNumbers
    .map((pageNumber) => {
      const content = pageMap.get(pageNumber)?.trim()

      if (!content) {
        return ''
      }

      const readerPage = toReaderPage(pageNumber, coverOffset)
      const pageTitle = pageNumber === currentPage ? `【第 ${readerPage} 页（当前页）】` : `【第 ${readerPage} 页】`
      return `${pageTitle}\n${omitMineruImagePlaceholders(content)}`
    })
    .filter(Boolean)
    .join('\n\n')
}

function getBookMineruDir(bookId: string) {
  return path.join(getRuntimePaths().bookshelfMineruDir, bookId)
}
