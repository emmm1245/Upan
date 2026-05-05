// 这个文件用于执行书架 PDF 的 MinerU 解析、pages.json 生成和阅读助手上下文注入。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import extractZip from 'extract-zip'
import { convertToModelMessages, type UIMessage } from 'ai'

import { getRuntimePaths } from '../../config/paths'
import { getAiApiBindingByKey } from '../ai/repository'
import { streamAiConversation } from '../ai/generate'
import { resolveAiFeatureConfig, resolveTemplateModelCapability } from '../ai/provider'
import { resolveAiReasoningControl, type AiReasoningEffort } from '../ai/reasoning-controls'
import { getBookshelfBookAssetsById, getBookshelfBookById } from './repository'
import {
  getBookshelfMineruJob,
  listActiveBookshelfMineruJobs,
  insertBookshelfMineruChunks,
  refreshBookshelfMineruJobProgress,
  replaceBookshelfMineruJob,
  updateBookshelfMineruChunk,
  updateBookshelfMineruJob,
  type BookshelfMineruJobChunkRecord,
  type BookshelfMineruJobSummary,
} from './mineru-repository'

const MINERU_FEATURE_KEY = 'bookshelf.pdf-reader-assistant'
const MINERU_MAX_PAGES_PER_CHUNK = 200
const MAX_PDF_SIZE_BYTES = 200 * 1024 * 1024
const POLL_INTERVAL_MS = 5000
const activeJobs = new Set<string>()

type MineruBatchResult = {
  state: string
  fullZipUrl: string
  errorMessage: string
  extractedPages: number
  totalPages: number
}

type MineruPage = {
  page: number
  content: string
}

type MineruPagesJson = {
  bookId: string
  pageCount: number
  pages: MineruPage[]
}

export async function startOrRetryBookshelfMineruJob(bookId: string) {
  const book = getBookshelfBookById(bookId)

  if (!book) {
    throw new Error('书籍不存在。')
  }

  const token = readMineruToken()
  const now = new Date().toISOString()

  clearMineruTemporaryFiles(bookId)
  replaceBookshelfMineruJob({
    bookId,
    state: token ? 'pending' : 'failed',
    totalPages: book.pageCount,
    totalChunks: buildMineruChunks(book.pageCount).length,
    startedAt: now,
  })

  const chunks = buildMineruChunks(book.pageCount).map((chunk) => ({
    id: randomUUID(),
    bookId,
    chunkIndex: chunk.chunkIndex,
    pageStart: chunk.pageStart,
    pageEnd: chunk.pageEnd,
    state: token ? 'pending' : 'failed',
    batchId: '',
    errorMessage: token ? '' : '未配置 MinerU Token，请先到设置里的其他API绑定配置 MinerU Token。',
    extractedPages: 0,
    totalPages: chunk.pageEnd - chunk.pageStart + 1,
    updatedAt: now,
  } satisfies BookshelfMineruJobChunkRecord))

  insertBookshelfMineruChunks(chunks)

  if (!token) {
    updateBookshelfMineruJob(bookId, {
      state: 'failed',
      errorMessage: '未配置 MinerU Token，请先到设置里的其他API绑定配置 MinerU Token。',
      updatedAt: now,
      finishedAt: now,
    })
    return getBookshelfMineruJob(bookId)
  }

  runBookshelfMineruJobInBackground(bookId)
  return getBookshelfMineruJob(bookId)
}

export async function refreshBookshelfMineruJob(bookId: string) {
  const job = getBookshelfMineruJob(bookId)

  if (job && !isTerminalJob(job)) {
    runBookshelfMineruJobInBackground(bookId)
  }

  return refreshBookshelfMineruJobProgress(bookId)
}

export function recoverBookshelfMineruJobs() {
  for (const job of listActiveBookshelfMineruJobs()) {
    runBookshelfMineruJobInBackground(job.bookId)
  }
}

export async function prepareBookshelfReaderAssistantChat(input: {
  bookId: string
  currentPage: number
  contextMode: 'nearby' | 'deep'
  reasoning: {
    enabled: boolean | null
    effort: AiReasoningEffort | null
  }
  messages: UIMessage[]
  onStepFinish?: Parameters<typeof streamAiConversation>[1]['onStepFinish']
}) {
  const book = getBookshelfBookById(input.bookId)

  if (!book) {
    throw new Error('书籍不存在。')
  }

  const pagesJson = readMineruPagesJson(input.bookId)
  const pagesContext = buildPagesContext(pagesJson, input.currentPage, input.contextMode)

  if (!pagesContext) {
    throw new Error('当前页附近没有可用解析内容，请先确认 MinerU 解析已完成。')
  }

  const modelMessages = await convertToModelMessages(input.messages)
  const result = streamAiConversation(MINERU_FEATURE_KEY, {
    system: buildAssistantSystemPrompt(pagesContext),
    messages: modelMessages,
    useProviderDefaultTemperature: true,
    reasoningPreference: {
      ...(input.reasoning.enabled === null ? {} : { enabled: input.reasoning.enabled }),
      ...(input.reasoning.effort === null ? {} : { effort: input.reasoning.effort }),
    },
    ...(input.onStepFinish === undefined ? {} : { onStepFinish: input.onStepFinish }),
  })

  return {
    result,
    originalMessages: input.messages,
  }
}

export function getBookshelfReaderAssistantRuntimeInfo() {
  const { binding, template } = resolveAiFeatureConfig(MINERU_FEATURE_KEY)
  const modelCapability = resolveTemplateModelCapability(template, binding.model)

  return {
    featureKey: MINERU_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    contextWindowTokens: modelCapability?.contextWindowTokens ?? 128_000,
    providerType: template.providerType,
    reasoningControl: resolveAiReasoningControl(template.providerType, binding.model),
  }
}

function runBookshelfMineruJobInBackground(bookId: string) {
  if (activeJobs.has(bookId)) {
    return
  }

  activeJobs.add(bookId)
  void processBookshelfMineruJob(bookId).finally(() => {
    activeJobs.delete(bookId)
  })
}

async function processBookshelfMineruJob(bookId: string) {
  const token = readMineruToken()

  if (!token) {
    failJob(bookId, '未配置 MinerU Token，请先到设置里的其他API绑定配置 MinerU Token。')
    return
  }

  const assets = getBookshelfBookAssetsById(bookId)

  if (!assets) {
    failJob(bookId, '书籍不存在。')
    return
  }

  const stat = fs.statSync(assets.filePath)

  if (stat.size > MAX_PDF_SIZE_BYTES) {
    failJob(bookId, 'MinerU 精准解析单文件最大支持 200MB，当前 PDF 超出限制。')
    return
  }

  const job = getBookshelfMineruJob(bookId)

  if (!job) {
    return
  }

  try {
    for (const chunk of job.chunks) {
      if (chunk.state === 'done') {
        continue
      }

      try {
        await processMineruChunk({
          bookId,
          filePath: assets.filePath,
          fileName: path.basename(assets.filePath),
          token,
          chunk,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'MinerU chunk 解析失败。'
        updateChunk(bookId, chunk.chunkIndex, {
          state: 'failed',
          errorMessage: message,
        })
        throw error
      }
      refreshBookshelfMineruJobProgress(bookId)
    }

    await writeMergedPagesJson(bookId)
  } catch (error) {
    failJob(bookId, error instanceof Error ? error.message : 'MinerU 解析失败。')
  }
}

async function processMineruChunk(input: {
  bookId: string
  filePath: string
  fileName: string
  token: string
  chunk: BookshelfMineruJobChunkRecord
}) {
  const { bookId, chunk, token, filePath, fileName } = input
  const resultBeforeDownload = chunk.batchId
    ? await resumeMineruChunk(token, chunk, bookId)
    : await uploadAndPollMineruChunk({ bookId, chunk, token, filePath, fileName })

  if (resultBeforeDownload.state !== 'done') {
    throw new Error(resultBeforeDownload.errorMessage || 'MinerU 解析未完成。')
  }

  updateChunk(bookId, chunk.chunkIndex, {
    state: 'downloading',
    extractedPages: resultBeforeDownload.extractedPages,
    totalPages: resultBeforeDownload.totalPages,
  })

  const chunkDir = getChunkTempDir(bookId, chunk.chunkIndex)
  const zipPath = path.join(chunkDir, 'result.zip')
  const extractDir = path.join(chunkDir, 'extract')

  fs.mkdirSync(chunkDir, { recursive: true })
  await downloadFile(resultBeforeDownload.fullZipUrl, zipPath)
  updateChunk(bookId, chunk.chunkIndex, { state: 'post-processing' })

  fs.rmSync(extractDir, { recursive: true, force: true })
  fs.mkdirSync(extractDir, { recursive: true })
  await extractZip(zipPath, { dir: extractDir })

  const contentListPath = findContentListV2Json(extractDir)

  if (!contentListPath) {
    throw new Error(`chunk ${chunk.chunkIndex + 1} 后处理失败：未找到 content_list_v2.json。`)
  }

  const pages = convertContentListV2ToPages(contentListPath, chunk.pageStart)

  writeChunkPages(bookId, chunk.chunkIndex, pages)
  updateChunk(bookId, chunk.chunkIndex, {
    state: 'done',
    extractedPages: pages.length,
    totalPages: chunk.pageEnd - chunk.pageStart + 1,
  })
  fs.rmSync(chunkDir, { recursive: true, force: true })

  return pages
}

async function resumeMineruChunk(token: string, chunk: BookshelfMineruJobChunkRecord, bookId: string) {
  if (chunk.state === 'uploading') {
    const current = await queryMineruBatch(token, chunk.batchId)

    if (current.state === 'waiting-file') {
      throw new Error('MinerU 仍在等待文件上传，请点击重试重新上传 PDF。')
    }
  }

  return pollMineruBatch(token, chunk.batchId, bookId, chunk.chunkIndex)
}

async function uploadAndPollMineruChunk(input: {
  bookId: string
  chunk: BookshelfMineruJobChunkRecord
  token: string
  filePath: string
  fileName: string
}) {
  const { bookId, chunk, token, filePath, fileName } = input

  updateChunk(bookId, chunk.chunkIndex, { state: 'uploading' })

  const uploadInfo = await applyMineruUploadUrl({
    token,
    fileName,
    dataId: `${bookId}-chunk-${chunk.chunkIndex}`,
    pageRanges: `${chunk.pageStart}-${chunk.pageEnd}`,
  })

  updateChunk(bookId, chunk.chunkIndex, {
    state: 'uploading',
    batchId: uploadInfo.batchId,
  })

  await uploadPdfToMineru(uploadInfo.fileUrl, filePath)
  updateChunk(bookId, chunk.chunkIndex, { state: 'waiting-file' })

  return pollMineruBatch(token, uploadInfo.batchId, bookId, chunk.chunkIndex)
}

async function applyMineruUploadUrl(input: {
  token: string
  fileName: string
  dataId: string
  pageRanges: string
}) {
  const url = 'https://mineru.net/api/v4/file-urls/batch'

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.token}`,
      },
      body: JSON.stringify({
        files: [
          {
            name: input.fileName,
            data_id: input.dataId,
            page_ranges: input.pageRanges,
          },
        ],
        model_version: 'vlm',
      }),
    })
    const payload = await response.json() as {
      code?: number
      msg?: string
      data?: {
        batch_id?: string
        file_urls?: string[]
      }
    }

    if (!response.ok || payload.code !== 0 || !payload.data?.batch_id || !payload.data.file_urls?.[0]) {
      throw new Error(payload.msg || `HTTP ${response.status}`)
    }

    return {
      batchId: payload.data.batch_id,
      fileUrl: payload.data.file_urls[0],
    }
  } catch (error) {
    throw wrapMineruNetworkError('申请 MinerU 上传 URL 失败', url, error)
  }
}

async function uploadPdfToMineru(fileUrl: string, filePath: string) {
  try {
    const init = {
      method: 'PUT',
      body: fs.createReadStream(filePath) as unknown as BodyInit,
      duplex: 'half',
    } as unknown as RequestInit
    const response = await fetch(fileUrl, init)

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
  } catch (error) {
    throw wrapMineruNetworkError('上传 PDF 到 MinerU 失败', fileUrl, error)
  }
}

async function pollMineruBatch(token: string, batchId: string, bookId: string, chunkIndex: number) {
  for (;;) {
    let result: MineruBatchResult

    try {
      result = await queryMineruBatch(token, batchId)
    } catch (error) {
      updateChunk(bookId, chunkIndex, {
        state: 'running',
        errorMessage: buildRecoverablePollErrorMessage(error),
      })
      refreshBookshelfMineruJobProgress(bookId)
      await wait(POLL_INTERVAL_MS)
      continue
    }

    if (result.state === 'failed') {
      updateChunk(bookId, chunkIndex, {
        state: 'failed',
        errorMessage: result.errorMessage || 'MinerU 处理失败。',
        extractedPages: result.extractedPages,
        totalPages: result.totalPages,
      })
      throw new Error(result.errorMessage || 'MinerU 处理失败。')
    }

    updateChunk(bookId, chunkIndex, {
      state: normalizeMineruState(result.state),
      errorMessage: '',
      extractedPages: result.extractedPages,
      totalPages: result.totalPages,
    })

    if (result.state === 'done') {
      return result
    }

    await wait(POLL_INTERVAL_MS)
  }
}

async function queryMineruBatch(token: string, batchId: string): Promise<MineruBatchResult> {
  const url = `https://mineru.net/api/v4/extract-results/batch/${batchId}`

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: '*/*',
      },
    })
    const payload = await response.json() as {
      code?: number
      msg?: string
      data?: {
        extract_result?: Array<{
          state?: string
          full_zip_url?: string
          err_msg?: string
          extract_progress?: {
            extracted_pages?: number
            total_pages?: number
          }
        }>
      }
    }
    const item = payload.data?.extract_result?.[0]

    if (!response.ok || payload.code !== 0 || !item) {
      throw new Error(payload.msg || `HTTP ${response.status}`)
    }

    return {
      state: item.state || 'pending',
      fullZipUrl: item.full_zip_url || '',
      errorMessage: item.err_msg || '',
      extractedPages: item.extract_progress?.extracted_pages ?? 0,
      totalPages: item.extract_progress?.total_pages ?? 0,
    }
  } catch (error) {
    throw wrapMineruNetworkError('轮询 MinerU 解析结果失败', url, error)
  }
}

async function downloadFile(url: string, targetPath: string) {
  if (!url) {
    throw new Error('MinerU 没有返回结果 zip 下载地址。')
  }

  try {
    const response = await fetch(url)

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`)
    }

    fs.writeFileSync(targetPath, Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    throw wrapMineruNetworkError('下载 MinerU 结果 zip 失败', url, error)
  }
}

function convertContentListV2ToPages(contentListPath: string, pageStart: number): MineruPage[] {
  const raw = JSON.parse(fs.readFileSync(contentListPath, 'utf-8')) as unknown

  if (!Array.isArray(raw)) {
    throw new Error('content_list_v2.json 结构错误：根节点应为数组。')
  }

  return raw.map((pageItems, localIndex) => {
    const actualPage = pageStart + localIndex
    const contentItems = Array.isArray(pageItems) ? pageItems : []
    const lines = contentItems
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .flatMap((item) => extractContentListV2Lines(item))
      .filter(Boolean)

    return {
      page: actualPage,
      content: lines.join('\n'),
    }
  })
}

function extractContentListV2Lines(item: Record<string, unknown>): string[] {
  const content = typeof item.content === 'object' && item.content !== null
    ? item.content as Record<string, unknown>
    : {}

  if (item.type === 'title') {
    return extractContentTextList(content.title_content)
  }

  if (item.type === 'text' || item.type === 'paragraph') {
    return extractContentTextList(content.paragraph_content)
  }

  if (item.type === 'image') {
    const imageSource = typeof content.image_source === 'object' && content.image_source !== null
      ? content.image_source as { path?: unknown }
      : null
    const imagePath = typeof imageSource?.path === 'string' ? imageSource.path.trim() : ''

    return imagePath ? [`[图片：${imagePath}]`] : []
  }

  if (item.type === 'list') {
    if (!Array.isArray(content.list_items)) {
      return []
    }

    return content.list_items.flatMap((listItem) => {
      if (typeof listItem !== 'object' || listItem === null) {
        return []
      }

      return extractContentTextList((listItem as Record<string, unknown>).item_content)
    })
  }

  return []
}

function extractContentTextList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      if (typeof item !== 'object' || item === null) {
        return ''
      }

      const text = (item as { content?: unknown }).content
      return typeof text === 'string' ? text.trim() : ''
    })
    .filter(Boolean)
}

async function writeMergedPagesJson(bookId: string) {
  const job = getBookshelfMineruJob(bookId)
  const book = getBookshelfBookById(bookId)

  if (!job || !book) {
    return
  }

  const pages: MineruPage[] = []

  for (const chunk of job.chunks) {
    pages.push(...readChunkPages(bookId, chunk.chunkIndex))
  }

  if (pages.length === 0) {
    throw new Error('未生成可用的 PDF 页面解析内容。')
  }

  const bookMineruDir = getBookMineruDir(bookId)
  const pagesJsonPath = path.join(bookMineruDir, 'pages.json')
  const payload: MineruPagesJson = {
    bookId,
    pageCount: book.pageCount,
    pages: pages.sort((a, b) => a.page - b.page),
  }

  fs.mkdirSync(bookMineruDir, { recursive: true })
  fs.writeFileSync(pagesJsonPath, JSON.stringify(payload, null, 2), 'utf-8')
  clearMineruTemporaryFiles(bookId)
  fs.rmSync(getChunkPagesDir(bookId), { recursive: true, force: true })
  updateBookshelfMineruJob(bookId, {
    state: 'done',
    pagesJsonPath,
    errorMessage: '',
    completedPages: book.pageCount,
    completedChunks: job.totalChunks,
    updatedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  })
}

function readMineruPagesJson(bookId: string): MineruPagesJson {
  const job = getBookshelfMineruJob(bookId)
  const pagesJsonPath = job?.pagesJsonPath ?? path.join(getBookMineruDir(bookId), 'pages.json')

  if (!job || job.state !== 'done' || !fs.existsSync(pagesJsonPath)) {
    throw new Error('PDF 还没有完成 MinerU 解析，请先在书架总览页完成解析。')
  }

  return JSON.parse(fs.readFileSync(pagesJsonPath, 'utf-8')) as MineruPagesJson
}

function buildPagesContext(pagesJson: MineruPagesJson, currentPage: number, contextMode: 'nearby' | 'deep') {
  const pageMap = new Map(pagesJson.pages.map((page) => [page.page, page.content]))
  const radius = contextMode === 'deep' ? 10 : 1
  const pageNumbers = Array.from({ length: radius * 2 + 1 }, (_, index) => currentPage - radius + index)
    .filter((page) => page >= 1 && page <= pagesJson.pageCount)

  return pageNumbers
    .map((pageNumber) => {
      const content = pageMap.get(pageNumber)?.trim()

      if (!content) {
        return ''
      }

      const pageTitle = pageNumber === currentPage ? `【第 ${pageNumber} 页（当前页）】` : `【第 ${pageNumber} 页】`
      return `${pageTitle}\n${content}`
    })
    .filter(Boolean)
    .join('\n\n')
}

function buildAssistantSystemPrompt(pagesContext: string) {
  return `
你是阅读助手。你只能基于用户问题和提供的页面上下文回答。
你看到的内容可能与原件有细微差错，这是 OCR 导致的，请自行分辨。
若上下文不足，明确说明“当前上下文不足以判断”，并给出可以继续查看的方向。
回答要简洁，优先针对当前页，不要泛泛而谈。

以下是当前阅读位置附近的内容：
${pagesContext}
  `.trim()
}

function buildMineruChunks(pageCount: number) {
  const chunks: Array<{ chunkIndex: number; pageStart: number; pageEnd: number }> = []

  for (let pageStart = 1; pageStart <= pageCount; pageStart += MINERU_MAX_PAGES_PER_CHUNK) {
    chunks.push({
      chunkIndex: chunks.length,
      pageStart,
      pageEnd: Math.min(pageStart + MINERU_MAX_PAGES_PER_CHUNK - 1, pageCount),
    })
  }

  return chunks
}

function findContentListV2Json(rootDir: string): string {
  if (!fs.existsSync(rootDir)) {
    return ''
  }

  const entries = fs.readdirSync(rootDir, { withFileTypes: true })

  for (const entry of entries) {
    const absolutePath = path.join(rootDir, entry.name)

    if (entry.isFile() && entry.name === 'content_list_v2.json') {
      return absolutePath
    }

    if (entry.isDirectory()) {
      const matched = findContentListV2Json(absolutePath)

      if (matched) {
        return matched
      }
    }
  }

  return ''
}

function updateChunk(bookId: string, chunkIndex: number, patch: Parameters<typeof updateBookshelfMineruChunk>[2]) {
  updateBookshelfMineruChunk(bookId, chunkIndex, {
    ...patch,
    updatedAt: new Date().toISOString(),
  })
}

function failJob(bookId: string, message: string) {
  updateBookshelfMineruJob(bookId, {
    state: 'failed',
    errorMessage: message,
    updatedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  })
}

function wrapMineruNetworkError(stage: string, url: string, error: unknown) {
  const host = readUrlHost(url)
  const details = readErrorDetails(error)
  const suffix = [host ? `host=${host}` : '', details].filter(Boolean).join('，')
  const message = error instanceof Error && error.message && error.message !== 'fetch failed'
    ? error.message
    : ''

  return new Error(`${stage}${suffix ? `：${suffix}` : ''}${message ? `；${message}` : ''}`)
}

function buildRecoverablePollErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : '轮询 MinerU 解析结果暂时失败。'

  return `${message}。任务未终止，后台会继续轮询；如长期无进展，可手动重新解析。`
}

function readUrlHost(url: string) {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

function readErrorDetails(error: unknown) {
  if (!(error instanceof Error)) {
    return ''
  }

  const cause = (error as Error & { cause?: unknown }).cause
  const causeRecord = typeof cause === 'object' && cause !== null
    ? cause as { code?: unknown; name?: unknown; message?: unknown }
    : null
  const parts = [
    typeof causeRecord?.code === 'string' ? `code=${causeRecord.code}` : '',
    typeof causeRecord?.name === 'string' ? `cause=${causeRecord.name}` : '',
    typeof causeRecord?.message === 'string' ? causeRecord.message : '',
  ].filter(Boolean)

  if (parts.length > 0) {
    return parts.join('，')
  }

  if (error.message) {
    return `message=${error.message}`
  }

  return ''
}

function normalizeMineruState(state: string) {
  if (state === 'waiting-file' || state === 'pending' || state === 'running' || state === 'done' || state === 'failed') {
    return state
  }

  return 'pending'
}

function isTerminalJob(job: BookshelfMineruJobSummary) {
  return job.state === 'done' || job.state === 'failed'
}

function readMineruToken() {
  return getAiApiBindingByKey('mineru')?.apiKey.trim() ?? ''
}

function getBookMineruDir(bookId: string) {
  return path.join(getRuntimePaths().bookshelfMineruDir, bookId)
}

function getChunkTempDir(bookId: string, chunkIndex: number) {
  return path.join(getBookMineruDir(bookId), 'tmp', String(chunkIndex))
}

function getChunkExtractDir(bookId: string, chunkIndex: number) {
  return path.join(getChunkTempDir(bookId, chunkIndex), 'extract')
}

function clearMineruTemporaryFiles(bookId: string) {
  fs.rmSync(path.join(getBookMineruDir(bookId), 'tmp'), { recursive: true, force: true })
  fs.rmSync(getChunkPagesDir(bookId), { recursive: true, force: true })
}

function writeChunkPages(bookId: string, chunkIndex: number, pages: MineruPage[]) {
  const chunkPagesDir = getChunkPagesDir(bookId)

  fs.mkdirSync(chunkPagesDir, { recursive: true })
  fs.writeFileSync(path.join(chunkPagesDir, `${chunkIndex}.json`), JSON.stringify(pages), 'utf-8')
}

function readChunkPages(bookId: string, chunkIndex: number): MineruPage[] {
  const chunkPagesPath = path.join(getChunkPagesDir(bookId), `${chunkIndex}.json`)

  if (!fs.existsSync(chunkPagesPath)) {
    return []
  }

  return JSON.parse(fs.readFileSync(chunkPagesPath, 'utf-8')) as MineruPage[]
}

function getChunkPagesDir(bookId: string) {
  return path.join(getBookMineruDir(bookId), 'chunk-pages')
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
