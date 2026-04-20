// 这个文件用于封装 pdf.js 的 worker 初始化、加载任务、缩略图生成和目录解析。
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url'

let workerConfigured = false

export type PdfPreviewResult = {
  pageCount: number
  thumbnail: Blob
}

export type PdfOutlineNode = {
  key: string
  label: string
  pageNumber: number | null
  children: PdfOutlineNode[]
}

type PdfOutlineSource = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]

export function ensurePdfWorker() {
  if (workerConfigured) {
    return
  }

  GlobalWorkerOptions.workerSrc = workerUrl
  workerConfigured = true
}

export function createPdfDocumentTask(source: string | Uint8Array | ArrayBuffer): PDFDocumentLoadingTask {
  ensurePdfWorker()

  return getDocument(
    typeof source === 'string'
      ? {
          url: source,
          disableAutoFetch: true,
          disableStream: false,
          rangeChunkSize: 256 * 1024,
        }
      : { data: source },
  )
}

export async function loadPdfDocument(source: string | Uint8Array | ArrayBuffer) {
  const task = createPdfDocumentTask(source)
  return task.promise
}

export async function generatePdfPreview(file: File): Promise<PdfPreviewResult> {
  const document = await loadPdfDocument(await file.arrayBuffer())

  try {
    const firstPage = await document.getPage(1)
    const thumbnail = await renderPageToBlob(firstPage, 0.18)

    return {
      pageCount: document.numPages,
      thumbnail,
    }
  } finally {
    await document.destroy()
  }
}

export async function resolvePdfOutline(document: PDFDocumentProxy): Promise<PdfOutlineNode[]> {
  const outline = await document.getOutline()

  if (!outline?.length) {
    return []
  }

  return Promise.all(outline.map((item, index) => mapOutlineItem(document, item, `outline-${index}`)))
}

async function mapOutlineItem(document: PDFDocumentProxy, item: PdfOutlineSource, key: string): Promise<PdfOutlineNode> {
  const pageNumber = await resolveDestination(document, item.dest)
  const children = item.items?.length
    ? await Promise.all(item.items.map((child, index) => mapOutlineItem(document, child, `${key}-${index}`)))
    : []

  return {
    key,
    label: String(item.title || '未命名目录').trim() || '未命名目录',
    pageNumber,
    children,
  }
}

async function resolveDestination(document: PDFDocumentProxy, destination: PdfOutlineSource['dest']) {
  if (!destination) {
    return null
  }

  const explicitDestination = typeof destination === 'string'
    ? await document.getDestination(destination)
    : destination

  if (!Array.isArray(explicitDestination) || explicitDestination.length === 0) {
    return null
  }

  const reference = explicitDestination[0]

  if (!reference || typeof reference !== 'object') {
    return null
  }

  try {
    return await document.getPageIndex(reference as { num: number; gen: number }) + 1
  } catch {
    return null
  }
}

async function renderPageToBlob(page: PDFPageProxy, scale: number) {
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  if (!context) {
    throw new Error('浏览器无法创建 PDF 缩略图。')
  }

  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)

  await page.render({
    canvas,
    viewport,
  }).promise

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/png', 0.92)
  })

  if (!blob) {
    throw new Error('生成 PDF 缩略图失败。')
  }

  return blob
}
