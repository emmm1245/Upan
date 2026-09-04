// 这个文件用于执行书架 PDF 的 MinerU 解析和 pages.json 生成。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import extractZip from 'extract-zip'

import { getRuntimePaths } from '../../config/paths'
import { getAiApiBindingByKey } from '../ai/repository'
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
import { splitPdfByPageRanges } from './qpdf-service'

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
  const chunkRanges = buildMineruChunks(book.pageCount)

  clearMineruTemporaryFiles(bookId)
  replaceBookshelfMineruJob({
    bookId,
    state: token ? 'pending' : 'failed',
    totalPages: book.pageCount,
    totalChunks: chunkRanges.length,
    startedAt: now,
  })

  const chunks = chunkRanges.map((chunk) => ({
    id: randomUUID(),
    bookId,
    chunkIndex: chunk.chunkIndex,
    pageStart: chunk.pageStart,
    pageEnd: chunk.pageEnd,
    state: token ? 'pending' : 'failed',
    batchId: '',
    uploadUrl: '',
    uploadUrlExpiresAt: '',
    fullZipUrl: '',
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

  runBookshelfMineruJobInBackground(bookId, undefined, now)
  return getBookshelfMineruJob(bookId)
}

export async function retryBookshelfMineruChunk(bookId: string, chunkIndex: number) {
  const book = getBookshelfBookById(bookId)

  if (!book) {
    throw new Error('书籍不存在。')
  }

  const token = readMineruToken()

  if (!token) {
    throw new Error('未配置 MinerU Token，请先到设置里的其他API绑定配置 MinerU Token。')
  }

  const job = getBookshelfMineruJob(bookId)
  const chunk = job?.chunks.find((item) => item.chunkIndex === chunkIndex)

  if (!job || !chunk) {
    throw new Error('MinerU 分片任务不存在。')
  }

  if (!canResumeMineruJob(job, buildMineruChunks(book.pageCount))) {
    throw new Error('当前分片记录与 PDF 页数不匹配，请使用重新解析。')
  }

  if (chunk.state === 'done') {
    return refreshBookshelfMineruJobProgress(bookId)
  }

  const now = new Date().toISOString()
  clearMineruWorkingFiles(bookId)
  updateBookshelfMineruChunk(bookId, chunkIndex, {
    state: 'pending',
    errorMessage: '',
    updatedAt: now,
  }, chunk.id)
  updateBookshelfMineruJob(bookId, {
    state: 'pending',
    errorMessage: '',
    updatedAt: now,
    finishedAt: '',
  })

  runBookshelfMineruJobInBackground(bookId, chunkIndex, job.startedAt)
  return refreshBookshelfMineruJobProgress(bookId)
}

export async function refreshBookshelfMineruJob(bookId: string) {
  const job = getBookshelfMineruJob(bookId)

  if (job && !isTerminalJob(job)) {
    runBookshelfMineruJobInBackground(bookId, undefined, job.startedAt)
  }

  return refreshBookshelfMineruJobProgress(bookId)
}

export function recoverBookshelfMineruJobs() {
  for (const job of listActiveBookshelfMineruJobs()) {
    runBookshelfMineruJobInBackground(job.bookId, undefined, job.startedAt)
  }
}

function runBookshelfMineruJobInBackground(bookId: string, onlyChunkIndex?: number, expectedStartedAt?: string) {
  const startedAt = expectedStartedAt ?? getBookshelfMineruJob(bookId)?.startedAt
  if (!startedAt) {
    return
  }

  const activeJobKey = `${bookId}:${startedAt}`
  if (activeJobs.has(activeJobKey)) {
    return
  }

  activeJobs.add(activeJobKey)
  void processBookshelfMineruJob(bookId, startedAt, onlyChunkIndex).finally(() => {
    activeJobs.delete(activeJobKey)
  })
}

async function processBookshelfMineruJob(bookId: string, expectedStartedAt: string, onlyChunkIndex?: number) {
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

  const job = getBookshelfMineruJob(bookId)

  if (!job || job.startedAt !== expectedStartedAt) {
    return
  }

  try {
    const chunkFiles = await prepareMineruChunkFiles({
      bookId,
      originalFilePath: assets.filePath,
      pageCount: job.totalPages,
      chunks: job.chunks,
    })

    for (const chunk of job.chunks) {
      if (!isCurrentMineruJob(bookId, expectedStartedAt)) {
        return
      }
      if (onlyChunkIndex !== undefined && chunk.chunkIndex !== onlyChunkIndex) {
        continue
      }

      if (chunk.state === 'done') {
        continue
      }

      const chunkFilePath = chunkFiles.get(chunk.chunkIndex) ?? assets.filePath

      try {
        await processMineruChunk({
          bookId,
          filePath: chunkFilePath,
          fileName: path.basename(chunkFilePath),
          token,
          chunk,
          expectedStartedAt,
        })
      } catch (error) {
        if (!isCurrentMineruJob(bookId, expectedStartedAt)) {
          return
        }
        const message = error instanceof Error ? error.message : 'MinerU chunk 解析失败。'
        updateChunk(bookId, chunk.chunkIndex, chunk.id, {
          state: 'failed',
          errorMessage: message,
        })
        refreshBookshelfMineruJobProgress(bookId)
        return
      }
      if (isAllChunksDone(bookId)) {
        await writeMergedPagesJson(bookId, expectedStartedAt)
      } else {
        refreshBookshelfMineruJobProgress(bookId)
      }
    }
  } catch (error) {
    if (isCurrentMineruJob(bookId, expectedStartedAt)) {
      failJob(bookId, error instanceof Error ? error.message : 'MinerU 解析失败。')
    }
  }
}

async function prepareMineruChunkFiles(input: {
  bookId: string
  originalFilePath: string
  pageCount: number
  chunks: BookshelfMineruJobChunkRecord[]
}) {
  const chunkFiles = new Map<number, string>()

  if (input.pageCount <= MINERU_MAX_PAGES_PER_CHUNK) {
    for (const chunk of input.chunks) {
      chunkFiles.set(chunk.chunkIndex, input.originalFilePath)
    }

    return chunkFiles
  }

  const splitFiles = await splitPdfByPageRanges(
    input.originalFilePath,
    getQpdfSplitDir(input.bookId),
    input.chunks.map((chunk) => ({
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
    })),
  )

  if (splitFiles.length !== input.chunks.length) {
    throw new Error(`qpdf 切分结果数量异常：预期 ${input.chunks.length} 个，实际 ${splitFiles.length} 个。`)
  }

  input.chunks.forEach((chunk, index) => {
    const splitFile = splitFiles[index]

    if (!splitFile) {
      throw new Error(`qpdf 切分结果缺少第 ${chunk.chunkIndex + 1} 个 PDF 切片。`)
    }

    chunkFiles.set(chunk.chunkIndex, splitFile)
  })

  return chunkFiles
}

async function processMineruChunk(input: {
  bookId: string
  filePath: string
  fileName: string
  token: string
  chunk: BookshelfMineruJobChunkRecord
  expectedStartedAt: string
}) {
  const { bookId, chunk, token, filePath, fileName, expectedStartedAt } = input
  const resultBeforeDownload = chunk.batchId
    ? await resumeMineruChunk({ token, chunk, bookId, filePath, fileName })
    : await uploadAndPollMineruChunk({ bookId, chunk, token, filePath, fileName })

  if (resultBeforeDownload.state !== 'done') {
    throw new Error(resultBeforeDownload.errorMessage || 'MinerU 解析未完成。')
  }

  if (!isCurrentMineruJob(bookId, expectedStartedAt)) {
    return []
  }

  updateChunk(bookId, chunk.chunkIndex, chunk.id, {
    state: 'downloading',
    extractedPages: resultBeforeDownload.extractedPages,
    totalPages: resultBeforeDownload.totalPages,
    fullZipUrl: resultBeforeDownload.fullZipUrl,
  })

  const chunkDir = getChunkTempDir(bookId, chunk.chunkIndex)
  const zipPath = path.join(chunkDir, 'result.zip')
  const extractDir = path.join(chunkDir, 'extract')

  fs.mkdirSync(chunkDir, { recursive: true })
  await downloadFile(resultBeforeDownload.fullZipUrl, zipPath)
  if (!isCurrentMineruJob(bookId, expectedStartedAt)) {
    return []
  }
  updateChunk(bookId, chunk.chunkIndex, chunk.id, { state: 'post-processing' })

  fs.rmSync(extractDir, { recursive: true, force: true })
  fs.mkdirSync(extractDir, { recursive: true })
  await extractZip(zipPath, { dir: extractDir })

  const contentListPath = findContentListV2Json(extractDir)

  if (!contentListPath) {
    throw new Error(`chunk ${chunk.chunkIndex + 1} 后处理失败：未找到 content_list_v2.json。`)
  }

  const pages = convertContentListV2ToPages(contentListPath, chunk.pageStart)

  if (!isCurrentMineruJob(bookId, expectedStartedAt)) {
    return []
  }
  writeChunkPages(bookId, chunk.chunkIndex, pages)
  updateChunk(bookId, chunk.chunkIndex, chunk.id, {
    state: 'done',
    extractedPages: pages.length,
    totalPages: chunk.pageEnd - chunk.pageStart + 1,
  })
  fs.rmSync(chunkDir, { recursive: true, force: true })

  return pages
}

async function resumeMineruChunk(input: {
  token: string
  chunk: BookshelfMineruJobChunkRecord
  bookId: string
  filePath: string
  fileName: string
}) {
  const { token, chunk, bookId, filePath, fileName } = input
  const current = await queryMineruBatch(token, chunk.batchId)

  if (current.state === 'waiting-file') {
    if (chunk.uploadUrl && isFutureIsoTime(chunk.uploadUrlExpiresAt)) {
      updateChunk(bookId, chunk.chunkIndex, chunk.id, { state: 'uploading', errorMessage: '' })
      await uploadPdfToMineru(chunk.uploadUrl, filePath)
      updateChunk(bookId, chunk.chunkIndex, chunk.id, { state: 'waiting-file' })
      return pollMineruBatch(token, chunk.batchId, bookId, chunk.chunkIndex, chunk.id)
    }

    updateChunk(bookId, chunk.chunkIndex, chunk.id, {
      batchId: '',
      uploadUrl: '',
      uploadUrlExpiresAt: '',
      fullZipUrl: '',
      state: 'pending',
      errorMessage: '',
    })
    return uploadAndPollMineruChunk({ bookId, chunk: { ...chunk, batchId: '' }, token, filePath, fileName })
  }

  if (current.state === 'failed') {
    updateChunk(bookId, chunk.chunkIndex, chunk.id, {
      batchId: '',
      uploadUrl: '',
      uploadUrlExpiresAt: '',
      fullZipUrl: '',
      state: 'pending',
      errorMessage: '',
    })
    return uploadAndPollMineruChunk({ bookId, chunk: { ...chunk, batchId: '' }, token, filePath, fileName })
  }

  return pollMineruBatch(token, chunk.batchId, bookId, chunk.chunkIndex, chunk.id)
}

async function uploadAndPollMineruChunk(input: {
  bookId: string
  chunk: BookshelfMineruJobChunkRecord
  token: string
  filePath: string
  fileName: string
}) {
  const { bookId, chunk, token, filePath, fileName } = input

  updateChunk(bookId, chunk.chunkIndex, chunk.id, { state: 'uploading' })

  const stat = fs.statSync(filePath)

  if (stat.size > MAX_PDF_SIZE_BYTES) {
    throw new Error(`MinerU 精准解析单文件最大支持 200MB，第 ${chunk.chunkIndex + 1} 个 PDF 切片仍超出限制。`)
  }

  const uploadInfo = await applyMineruUploadUrl({
    token,
    fileName,
    dataId: `${bookId}-chunk-${chunk.chunkIndex}`,
  })

  updateChunk(bookId, chunk.chunkIndex, chunk.id, {
    state: 'uploading',
    batchId: uploadInfo.batchId,
    uploadUrl: uploadInfo.fileUrl,
    uploadUrlExpiresAt: uploadInfo.fileUrlExpiresAt,
    fullZipUrl: '',
  })

  await uploadPdfToMineru(uploadInfo.fileUrl, filePath)
  updateChunk(bookId, chunk.chunkIndex, chunk.id, { state: 'waiting-file' })

  return pollMineruBatch(token, uploadInfo.batchId, bookId, chunk.chunkIndex, chunk.id)
}

async function applyMineruUploadUrl(input: {
  token: string
  fileName: string
  dataId: string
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
      fileUrlExpiresAt: new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString(),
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

async function pollMineruBatch(token: string, batchId: string, bookId: string, chunkIndex: number, chunkId: string) {
  for (;;) {
    if (!isCurrentMineruChunk(bookId, chunkIndex, chunkId)) {
      throw new Error('MinerU 解析任务已被新批次替换。')
    }

    let result: MineruBatchResult

    try {
      result = await queryMineruBatch(token, batchId)
    } catch (error) {
      if (!isCurrentMineruChunk(bookId, chunkIndex, chunkId)) {
        throw error
      }
      updateChunk(bookId, chunkIndex, chunkId, {
        state: 'running',
        errorMessage: buildRecoverablePollErrorMessage(error),
      })
      refreshBookshelfMineruJobProgress(bookId)
      await wait(POLL_INTERVAL_MS)
      continue
    }

    if (result.state === 'failed') {
      updateChunk(bookId, chunkIndex, chunkId, {
        state: 'failed',
        errorMessage: result.errorMessage || 'MinerU 处理失败。',
        extractedPages: result.extractedPages,
        totalPages: result.totalPages,
      })
      throw new Error(result.errorMessage || 'MinerU 处理失败。')
    }

    if (result.state === 'done') {
      return result
    }

    updateChunk(bookId, chunkIndex, chunkId, {
      state: normalizeMineruState(result.state),
      errorMessage: '',
      extractedPages: result.extractedPages,
      totalPages: result.totalPages,
    })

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

async function writeMergedPagesJson(bookId: string, expectedStartedAt: string) {
  const job = getBookshelfMineruJob(bookId)
  const book = getBookshelfBookById(bookId)

  if (!job || !book || job.startedAt !== expectedStartedAt) {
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
  const committed = replaceMineruPagesFile(
    pagesJsonPath,
    JSON.stringify(payload, null, 2),
    () => isCurrentMineruJob(bookId, expectedStartedAt),
  )
  if (!committed) {
    return
  }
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

function buildMineruChunks(pageCount: number) {
  const chunks: Array<{ chunkIndex: number; pageStart: number; pageEnd: number }> = []
  const chunkCount = Math.ceil(pageCount / MINERU_MAX_PAGES_PER_CHUNK)

  if (chunkCount <= 0) {
    return chunks
  }

  const baseSize = Math.floor(pageCount / chunkCount)
  const remainder = pageCount % chunkCount
  let pageStart = 1

  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
    const chunkSize = baseSize + (chunkIndex < remainder ? 1 : 0)
    const pageEnd = pageStart + chunkSize - 1

    chunks.push({
      chunkIndex,
      pageStart,
      pageEnd,
    })
    pageStart = pageEnd + 1
  }

  return chunks
}

function canResumeMineruJob(
  job: BookshelfMineruJobSummary,
  chunks: Array<{ chunkIndex: number; pageStart: number; pageEnd: number }>,
) {
  if (job.state === 'done' || job.chunks.length !== chunks.length || job.totalPages <= 0) {
    return false
  }

  return chunks.every((chunk) => {
    const existingChunk = job.chunks[chunk.chunkIndex]

    return existingChunk
      && existingChunk.chunkIndex === chunk.chunkIndex
      && existingChunk.pageStart === chunk.pageStart
      && existingChunk.pageEnd === chunk.pageEnd
  })
}

function isAllChunksDone(bookId: string) {
  const job = getBookshelfMineruJob(bookId)

  return Boolean(job && job.totalChunks > 0 && job.chunks.every((chunk) => chunk.state === 'done'))
}

function findContentListV2Json(rootDir: string): string {
  if (!fs.existsSync(rootDir)) {
    return ''
  }

  const entries = fs.readdirSync(rootDir, { withFileTypes: true })

  for (const entry of entries) {
    const absolutePath = path.join(rootDir, entry.name)

    if (entry.isFile() && entry.name.endsWith('content_list_v2.json')) {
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

function updateChunk(
  bookId: string,
  chunkIndex: number,
  chunkId: string,
  patch: Parameters<typeof updateBookshelfMineruChunk>[2],
) {
  updateBookshelfMineruChunk(bookId, chunkIndex, {
    ...patch,
    updatedAt: new Date().toISOString(),
  }, chunkId)
}

function isCurrentMineruJob(bookId: string, expectedStartedAt: string) {
  return getBookshelfMineruJob(bookId)?.startedAt === expectedStartedAt
}

function isCurrentMineruChunk(bookId: string, chunkIndex: number, chunkId: string) {
  return getBookshelfMineruJob(bookId)?.chunks[chunkIndex]?.id === chunkId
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
  if (state === 'waiting-file' || state === 'pending' || state === 'converting' || state === 'running' || state === 'done' || state === 'failed') {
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

function getQpdfSplitDir(bookId: string) {
  return path.join(getBookMineruDir(bookId), 'tmp', 'qpdf-split')
}

function clearMineruWorkingFiles(bookId: string) {
  fs.rmSync(path.join(getBookMineruDir(bookId), 'tmp'), { recursive: true, force: true })
}

function clearMineruTemporaryFiles(bookId: string) {
  clearMineruWorkingFiles(bookId)
  fs.rmSync(getChunkPagesDir(bookId), { recursive: true, force: true })
}

function replaceMineruPagesFile(targetPath: string, content: string, shouldCommit: () => boolean) {
  const tempPath = `${targetPath}.${randomUUID()}.tmp`
  const backupPath = `${targetPath}.${randomUUID()}.bak`
  let movedOriginal = false

  try {
    fs.writeFileSync(tempPath, content, { encoding: 'utf-8', flush: true })
    if (!shouldCommit()) {
      fs.rmSync(tempPath, { force: true })
      return false
    }
    if (fs.existsSync(targetPath)) {
      fs.renameSync(targetPath, backupPath)
      movedOriginal = true
    }
    fs.renameSync(tempPath, targetPath)
    fs.rmSync(backupPath, { force: true })
    return true
  } catch (error) {
    fs.rmSync(tempPath, { force: true })
    if (movedOriginal && fs.existsSync(backupPath) && !fs.existsSync(targetPath)) {
      fs.renameSync(backupPath, targetPath)
    }
    throw error
  }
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

function isFutureIsoTime(value: string) {
  const time = Date.parse(value)

  return Number.isFinite(time) && time > Date.now()
}
