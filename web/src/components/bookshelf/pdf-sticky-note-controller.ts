// 管理便利贴的按页摘要缓存、页面覆盖层、新建与帧节流拖动。
import { ref, shallowRef } from 'vue'
import type { MessageApi } from 'naive-ui'
import type { BookshelfReadingSlot } from '../../app/api/bookshelf'
import { fetchStickyNotes, moveStickyNote, saveStickyNote, type StickyNoteSummary } from '../../app/api/bookshelf-sticky-notes'
import { getErrorMessage } from '../../app/utils/error'
import './pdf-sticky-notes.css'

const colors = ['red', 'yellow', 'blue', 'green'] as const
const layerClass = 'upan-pdf-sticky-layer'
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

export function createPdfStickyNoteController(message: MessageApi) {
  const selected = shallowRef<StickyNoteSummary | null>(null)
  const creating = ref(false)
  const viewers = new Map<BookshelfReadingSlot, HTMLDivElement>()
  const pages = new Map<number, StickyNoteSummary[]>()
  const pending = new Map<number, Promise<StickyNoteSummary[]>>()
  const moving = new Set<string>()
  let bookId = ''
  let generation = 0
  let cancelDrag: (() => void) | null = null

  function setBook(id: string) {
    if (id === bookId) return
    cancelDrag?.()
    generation++
    bookId = id
    selected.value = null
    pages.clear()
    pending.clear()
    for (const container of viewers.values()) container.querySelectorAll(`.${layerClass}`).forEach((layer) => layer.remove())
  }

  async function loadPage(page: number) {
    const cached = pages.get(page)
    if (cached) {
      pages.delete(page)
      pages.set(page, cached)
      return cached
    }
    const existing = pending.get(page)
    if (existing) return existing
    const version = generation
    const task = fetchStickyNotes(bookId, page).then((items) => {
      if (version !== generation) return []
      pages.set(page, items)
      // 仅保留最近 32 页摘要，正文由展开面板单独加载。
      if (pages.size > 32) pages.delete(pages.keys().next().value!)
      return items
    }).finally(() => {
      if (version === generation) pending.delete(page)
    })
    pending.set(page, task)
    return task
  }

  function attachViewer(slot: BookshelfReadingSlot, container: HTMLDivElement) {
    detachViewer(slot)
    viewers.set(slot, container)
  }

  function detachViewer(slot: BookshelfReadingSlot) {
    cancelDrag?.()
    viewers.get(slot)?.querySelectorAll(`.${layerClass}`).forEach((layer) => layer.remove())
    viewers.delete(slot)
  }

  function handlePageRendered(slot: BookshelfReadingSlot, page: number) {
    const version = generation
    void loadPage(page).then(() => {
      if (version === generation) renderPage(slot, page)
    }).catch((error) => {
      if (version === generation) message.error(getErrorMessage(error, '读取便利贴失败，请重新翻到该页重试。'))
    })
  }

  function renderPage(slot: BookshelfReadingSlot, page: number, force = false) {
    const element = viewers.get(slot)?.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`)
    if (!element) return
    const existingLayer = element.querySelector(`.${layerClass}`)
    if (existingLayer && !force) return
    existingLayer?.remove()
    const notes = pages.get(page)
    if (!notes?.length) return
    const layer = document.createElement('div')
    layer.className = layerClass
    for (const note of notes) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `upan-pdf-sticky upan-pdf-sticky--${note.color}`
      button.textContent = note.preview
      button.title = '单击打开便利贴，按住拖动'
      button.setAttribute('aria-label', `打开便利贴：${note.preview}`)
      button.dataset.noteId = note.id
      positionButton(button, note)
      let dragged = false
      button.addEventListener('mousedown', (event) => event.stopPropagation())
      button.addEventListener('dblclick', (event) => event.stopPropagation())
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        if (!dragged && !moving.has(note.id)) selected.value = note
        dragged = false
      })
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || moving.has(note.id)) return
        event.stopPropagation()
        dragged = false
        cancelDrag?.()
        const rect = element.getBoundingClientRect()
        const start = { x: event.clientX, y: event.clientY, xRatio: note.xRatio, yRatio: note.yRatio }
        let frame = 0
        let x = note.xRatio
        let y = note.yRatio
        button.setPointerCapture(event.pointerId)
        const move = (next: PointerEvent) => {
          const dx = next.clientX - start.x
          const dy = next.clientY - start.y
          if (!dragged && Math.hypot(dx, dy) < 5) return
          dragged = true
          const marginX = Math.min(0.5, 44 / rect.width)
          const marginY = Math.min(0.5, 20 / rect.height)
          x = clamp(start.xRatio + dx / rect.width, marginX, 1 - marginX)
          y = clamp(start.yRatio + dy / rect.height, marginY, 1 - marginY)
          if (!frame) frame = requestAnimationFrame(() => {
            frame = 0
            positionButton(button, { xRatio: x, yRatio: y })
          })
        }
        const cleanup = () => {
          cancelAnimationFrame(frame)
          button.removeEventListener('pointermove', move)
          button.removeEventListener('pointerup', finish)
          button.removeEventListener('pointercancel', cancel)
          button.removeEventListener('lostpointercapture', cancel)
          if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId)
          cancelDrag = null
        }
        const cancel = () => { cleanup(); positionButton(button, note) }
        const finish = () => {
          cleanup()
          if (!dragged) return
          const version = generation
          note.xRatio = x
          note.yRatio = y
          positionButton(button, note)
          moving.add(note.id)
          void moveStickyNote(note).catch((error) => {
            note.xRatio = start.xRatio
            note.yRatio = start.yRatio
            message.error(getErrorMessage(error, '位置保存失败，已恢复原位置。'))
          }).finally(() => {
            moving.delete(note.id)
            if (version === generation) refresh(note.pageNumber)
          })
        }
        cancelDrag = cancel
        button.addEventListener('pointermove', move)
        button.addEventListener('pointerup', finish)
        button.addEventListener('pointercancel', cancel)
        button.addEventListener('lostpointercapture', cancel)
      })
      layer.append(button)
    }
    element.append(layer)
  }

  function positionButton(button: HTMLElement, note: { xRatio: number; yRatio: number }) {
    button.style.left = `clamp(44px, ${note.xRatio * 100}%, calc(100% - 44px))`
    button.style.top = `clamp(20px, ${note.yRatio * 100}%, calc(100% - 20px))`
  }

  function refresh(page: number) {
    for (const slot of viewers.keys()) renderPage(slot, page, true)
  }

  async function updated(note: StickyNoteSummary) {
    if (note.bookId !== bookId) return
    if (!pages.has(note.pageNumber)) {
      try { await loadPage(note.pageNumber) }
      catch (error) { message.error(getErrorMessage(error, '便利贴已保存，刷新页面后可显示。')); return }
      if (note.bookId !== bookId) return
    }
    // 不把完整正文留在摘要缓存中。
    const summary: StickyNoteSummary = { id: note.id, bookId: note.bookId, pageNumber: note.pageNumber, xRatio: note.xRatio, yRatio: note.yRatio, color: note.color, preview: note.preview }
    const items = pages.get(note.pageNumber) ?? []
    const index = items.findIndex((item) => item.id === note.id)
    if (index < 0) items.push(summary)
    else items[index] = summary
    pages.set(note.pageNumber, items)
    refresh(note.pageNumber)
  }

  async function removed(note: StickyNoteSummary) {
    if (note.bookId !== bookId) return
    if (!pages.has(note.pageNumber)) {
      try { await loadPage(note.pageNumber) }
      catch (error) { message.error(getErrorMessage(error, '便利贴已删除，刷新页面后可更新显示。')); return }
      if (note.bookId !== bookId) return
    }
    pages.set(note.pageNumber, (pages.get(note.pageNumber) ?? []).filter((item) => item.id !== note.id))
    refresh(note.pageNumber)
  }

  async function create(container: HTMLDivElement | null) {
    if (!container || !bookId || creating.value) return
    creating.value = true
    const version = generation
    try {
      const viewport = container.getBoundingClientRect()
      const centerX = viewport.left + viewport.width / 2
      const centerY = viewport.top + viewport.height / 2
      const candidates = Array.from(container.querySelectorAll<HTMLElement>('.page[data-page-number]'))
      const page = candidates.find((element) => {
        const rect = element.getBoundingClientRect()
        return rect.top <= centerY && rect.bottom >= centerY
      }) ?? candidates.filter((element) => {
        const rect = element.getBoundingClientRect()
        return rect.bottom > viewport.top && rect.top < viewport.bottom
      }).sort((a, b) => Math.abs(a.getBoundingClientRect().top - centerY) - Math.abs(b.getBoundingClientRect().top - centerY))[0]
      if (!page) { message.info('请等待 PDF 页面加载。'); return }
      const pageNumber = Number(page.dataset.pageNumber)
      const items = await loadPage(pageNumber)
      if (version !== generation || !page.isConnected) return
      const counts = colors.map((color) => items.filter((item) => item.color === color).length)
      const choices = colors.filter((_, index) => counts[index] === Math.min(...counts))
      const rect = page.getBoundingClientRect()
      const note = await saveStickyNote({
        id: crypto.randomUUID(), bookId, pageNumber,
        xRatio: clamp((centerX - rect.left) / rect.width, 0, 1),
        yRatio: clamp((centerY - rect.top) / rect.height, 0, 1),
        color: choices[Math.floor(Math.random() * choices.length)]!, content: '', preview: '便利贴',
      })
      if (version === generation) updated(note)
    } catch (error) {
      message.error(getErrorMessage(error, '新建便利贴失败。'))
    } finally {
      creating.value = false
    }
  }

  function destroy() {
    for (const slot of viewers.keys()) detachViewer(slot)
    setBook('')
  }

  return { selected, creating, setBook, attachViewer, detachViewer, handlePageRendered, create, updated, removed, destroy }
}
