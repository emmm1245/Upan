// 这个文件用于管理 PDF 文字批注的按页加载、页面覆盖层和编辑拖动交互。
import { h } from 'vue'
import { NButton, type MessageApi } from 'naive-ui'

import {
  deleteBookshelfTextAnnotation,
  fetchBookshelfTextAnnotations,
  saveBookshelfTextAnnotation,
  type BookshelfReadingSlot,
  type BookshelfTextAnnotationColor,
  type BookshelfTextAnnotationFontSize,
  type BookshelfTextAnnotationRecord,
} from '../../app/api/bookshelf'
import { getErrorMessage } from '../../app/utils/error'
import './pdf-text-annotations.css'

type ViewerAttachment = {
  container: HTMLDivElement
  onClick: (event: MouseEvent) => void
  onDoubleClick: (event: MouseEvent) => void
  onPointerDown: (event: PointerEvent) => void
  onKeyDown: (event: KeyboardEvent) => void
}

type EditingState = {
  id: string
  original: BookshelfTextAnnotationRecord | null
  container: HTMLDivElement
  selectionStart: number
  selectionEnd: number
}

type DragState = {
  annotation: BookshelfTextAnnotationRecord
  pageElement: HTMLElement
  annotationElement: HTMLElement
  startClientX: number
  startClientY: number
  startXRatio: number
  startYRatio: number
  moved: boolean
}

const LAYER_CLASS = 'upan-pdf-text-annotation-layer'
const ANNOTATION_CLASS = 'upan-pdf-text-annotation'
const MAX_BATCH_PAGES = 12
const LOAD_BATCH_DELAY = 40

export function createPdfTextAnnotationController(message: MessageApi) {
  const viewers = new Map<BookshelfReadingSlot, ViewerAttachment>()
  const annotationsByPage = new Map<number, BookshelfTextAnnotationRecord[]>()
  const loadedPages = new Set<number>()
  const loadingPages = new Set<number>()
  const pendingPages = new Set<number>()
  const persistedIds = new Set<string>()
  const deletedIds = new Set<string>()
  const saveChains = new Map<string, Promise<void>>()

  let bookId = ''
  let pageCount = 0
  let enabled = true
  let loadGeneration = 0
  let loadTimer: number | null = null
  let selectedId: string | null = null
  let editing: EditingState | null = null
  let drag: DragState | null = null
  let defaultFontSize: BookshelfTextAnnotationFontSize = 'medium'
  let defaultColor: BookshelfTextAnnotationColor = 'black'

  function setBook(nextBookId: string, nextPageCount: number) {
    if (bookId === nextBookId) {
      pageCount = nextPageCount
      return
    }

    finishEditing(true)
    loadGeneration += 1
    clearLoadTimer()
    bookId = nextBookId
    pageCount = nextPageCount
    selectedId = null
    editing = null
    annotationsByPage.clear()
    loadedPages.clear()
    loadingPages.clear()
    pendingPages.clear()
    persistedIds.clear()
    deletedIds.clear()
    removeAllLayers()
  }

  function setEnabled(value: boolean) {
    if (enabled === value) {
      return
    }

    enabled = value
    if (!enabled) {
      finishEditing(true)
      selectedId = null
      removeAllLayers()
      return
    }

    for (const attachment of viewers.values()) {
      attachment.container.querySelectorAll<HTMLElement>('.page[data-page-number][data-loaded="true"]').forEach((pageElement) => {
        renderPageElement(pageElement)
      })
    }
  }

  function attachViewer(slot: BookshelfReadingSlot, container: HTMLDivElement) {
    detachViewer(slot)

    const attachment: ViewerAttachment = {
      container,
      onClick: handleClick,
      onDoubleClick: handleDoubleClick,
      onPointerDown: handlePointerDown,
      onKeyDown: handleKeyDown,
    }
    viewers.set(slot, attachment)
    container.addEventListener('click', attachment.onClick)
    container.addEventListener('dblclick', attachment.onDoubleClick)
    container.addEventListener('pointerdown', attachment.onPointerDown)
    container.addEventListener('keydown', attachment.onKeyDown)
  }

  function detachViewer(slot: BookshelfReadingSlot) {
    const attachment = viewers.get(slot)
    if (!attachment) {
      return
    }

    attachment.container.removeEventListener('click', attachment.onClick)
    attachment.container.removeEventListener('dblclick', attachment.onDoubleClick)
    attachment.container.removeEventListener('pointerdown', attachment.onPointerDown)
    attachment.container.removeEventListener('keydown', attachment.onKeyDown)
    attachment.container.querySelectorAll(`.${LAYER_CLASS}`).forEach((layer) => layer.remove())
    viewers.delete(slot)
  }

  function preloadAround(pageNumber: number) {
    if (!bookId || pageCount < 1) {
      return
    }

    for (let page = pageNumber - 1; page <= pageNumber + 1; page += 1) {
      if (page >= 1 && page <= pageCount && !loadedPages.has(page) && !loadingPages.has(page)) {
        pendingPages.add(page)
      }
    }
    schedulePageLoad()
  }

  function handlePageRendered(slot: BookshelfReadingSlot, pageNumber: number) {
    const attachment = viewers.get(slot)
    const pageElement = attachment?.container.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"]`)
    if (pageElement) {
      renderPageElement(pageElement)
    }
    preloadAround(pageNumber)
  }

  function schedulePageLoad() {
    if (loadTimer != null || pendingPages.size === 0) {
      return
    }

    loadTimer = window.setTimeout(() => {
      loadTimer = null
      void flushPageLoad()
    }, LOAD_BATCH_DELAY)
  }

  async function flushPageLoad() {
    const pages = Array.from(pendingPages).sort((left, right) => left - right).slice(0, MAX_BATCH_PAGES)
    pages.forEach((page) => {
      pendingPages.delete(page)
      loadingPages.add(page)
    })
    if (pages.length === 0 || !bookId) {
      return
    }

    const targetBookId = bookId
    const generation = loadGeneration
    try {
      const records = await fetchBookshelfTextAnnotations(targetBookId, pages)
      if (generation !== loadGeneration || targetBookId !== bookId) {
        return
      }

      const recordsByPage = new Map<number, BookshelfTextAnnotationRecord[]>()
      pages.forEach((page) => recordsByPage.set(page, []))
      records.forEach((record) => {
        if (deletedIds.has(record.id)) {
          return
        }
        persistedIds.add(record.id)
        recordsByPage.get(record.pageNumber)?.push(record)
      })
      pages.forEach((page) => {
        const localRecords = annotationsByPage.get(page) ?? []
        const remoteRecords = recordsByPage.get(page) ?? []
        const merged = new Map(remoteRecords.map((record) => [record.id, record]))
        localRecords.forEach((record) => merged.set(record.id, record))
        annotationsByPage.set(page, Array.from(merged.values()))
        loadedPages.add(page)
        renderPageAcrossViewers(page, true)
      })
    } catch (error) {
      if (generation === loadGeneration) {
        message.error(getErrorMessage(error, '加载文字批注失败。'))
      }
    } finally {
      pages.forEach((page) => loadingPages.delete(page))
      schedulePageLoad()
    }
  }

  function renderPageAcrossViewers(pageNumber: number, preserveEditing = false) {
    const activeSelection = preserveEditing ? captureEditingSelection() : null
    for (const attachment of viewers.values()) {
      const pageElement = attachment.container.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"]`)
      if (pageElement) {
        renderPageElement(pageElement)
      }
    }
    if (activeSelection) {
      restoreEditingFocus(activeSelection)
    }
  }

  function renderPageElement(pageElement: HTMLElement) {
    pageElement.querySelector(`:scope > .${LAYER_CLASS}`)?.remove()
    if (!enabled) {
      return
    }

    const pageNumber = readPageNumber(pageElement)
    if (!pageNumber) {
      return
    }

    const layer = document.createElement('div')
    layer.className = LAYER_CLASS
    layer.dataset.pageNumber = String(pageNumber)
    for (const annotation of annotationsByPage.get(pageNumber) ?? []) {
      layer.append(createAnnotationElement(annotation))
    }
    pageElement.append(layer)
  }

  function createAnnotationElement(annotation: BookshelfTextAnnotationRecord) {
    const element = document.createElement('div')
    const isSelected = annotation.id === selectedId
    const isEditing = annotation.id === editing?.id
    element.className = [
      ANNOTATION_CLASS,
      `${ANNOTATION_CLASS}--${annotation.fontSize}`,
      `${ANNOTATION_CLASS}--${annotation.color}`,
      isSelected ? `${ANNOTATION_CLASS}--selected` : '',
    ].filter(Boolean).join(' ')
    element.dataset.annotationId = annotation.id
    element.style.left = `${annotation.xRatio * 100}%`
    element.style.top = `${annotation.yRatio * 100}%`
    element.style.setProperty('--annotation-available-width', `${Math.max((1 - annotation.xRatio) * 100, 2)}%`)
    element.tabIndex = 0
    element.setAttribute('role', 'note')
    element.setAttribute('aria-label', `文字批注：${annotation.content || '未输入内容'}`)

    if (isSelected) {
      element.append(createToolbar(annotation))
    }

    if (isEditing) {
      const textarea = document.createElement('textarea')
      textarea.className = `${ANNOTATION_CLASS}__editor`
      textarea.value = annotation.content
      textarea.maxLength = 1000
      textarea.placeholder = '输入文字…'
      textarea.setAttribute('aria-label', '编辑文字批注')
      textarea.addEventListener('input', () => {
        annotation.content = textarea.value
        resizeTextarea(textarea)
      })
      textarea.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          cancelEditing()
          return
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          finishEditing(true)
        }
      })
      textarea.addEventListener('focusout', (event) => {
        const nextTarget = event.relatedTarget
        if (nextTarget instanceof Node && element.contains(nextTarget)) {
          return
        }
        window.setTimeout(() => finishEditing(true), 0)
      })
      element.append(textarea)
      queueMicrotask(() => resizeTextarea(textarea))
    } else {
      const content = document.createElement('div')
      content.className = `${ANNOTATION_CLASS}__content`
      content.textContent = annotation.content
      element.append(content)
    }

    return element
  }

  function createToolbar(annotation: BookshelfTextAnnotationRecord) {
    const toolbar = document.createElement('div')
    toolbar.className = `${ANNOTATION_CLASS}__toolbar`
    toolbar.setAttribute('role', 'toolbar')
    toolbar.setAttribute('aria-label', '文字批注工具')
    toolbar.append(createActionButton('drag', '拖动批注', '⋮⋮', false, `${ANNOTATION_CLASS}__drag-handle`))

    const sizeLabels: Record<BookshelfTextAnnotationFontSize, string> = { small: '小', medium: '中', large: '大' }
    for (const size of ['small', 'medium', 'large'] as const) {
      toolbar.append(createActionButton(`size:${size}`, `字号：${sizeLabels[size]}`, sizeLabels[size], annotation.fontSize === size))
    }

    toolbar.append(createDivider())
    const colorLabels: Record<BookshelfTextAnnotationColor, string> = { black: '黑色', red: '红色', blue: '蓝色' }
    const colorValues: Record<BookshelfTextAnnotationColor, string> = { black: '#171717', red: '#d32f2f', blue: '#1565c0' }
    for (const color of ['black', 'red', 'blue'] as const) {
      const button = createActionButton(`color:${color}`, colorLabels[color], '', annotation.color === color)
      const dot = document.createElement('span')
      dot.className = `${ANNOTATION_CLASS}__color-dot`
      dot.style.setProperty('--dot-color', colorValues[color])
      button.append(dot)
      toolbar.append(button)
    }

    toolbar.append(createDivider())
    toolbar.append(createActionButton('delete', '删除批注', '×', false, `${ANNOTATION_CLASS}__delete`))
    return toolbar
  }

  function createActionButton(action: string, label: string, text: string, pressed: boolean, className = '') {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.annotationAction = action
    button.className = className
    button.title = label
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-pressed', String(pressed))
    button.textContent = text
    return button
  }

  function createDivider() {
    const divider = document.createElement('span')
    divider.className = `${ANNOTATION_CLASS}__divider`
    divider.setAttribute('aria-hidden', 'true')
    return divider
  }

  function handleDoubleClick(event: MouseEvent) {
    if (!enabled || !(event.target instanceof Element)) {
      return
    }

    const annotationElement = event.target.closest<HTMLElement>(`.${ANNOTATION_CLASS}`)
    if (annotationElement) {
      const annotation = findAnnotation(annotationElement.dataset.annotationId)
      if (annotation) {
        event.preventDefault()
        event.stopPropagation()
        beginEditing(annotation, annotationElement.closest(`.${LAYER_CLASS}`)?.parentElement as HTMLElement)
      }
      return
    }

    const pageElement = event.target.closest<HTMLElement>('.page[data-page-number]')
    if (!pageElement || event.target.closest('.textLayer span')) {
      return
    }

    const pageNumber = readPageNumber(pageElement)
    if (!pageNumber || !bookId) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    finishEditing(true)
    const rect = pageElement.getBoundingClientRect()
    const now = new Date().toISOString()
    const annotation: BookshelfTextAnnotationRecord = {
      id: crypto.randomUUID(),
      bookId,
      pageNumber,
      xRatio: clamp((event.clientX - rect.left) / rect.width, 0, 0.98),
      yRatio: clamp((event.clientY - rect.top) / rect.height, 0, 0.98),
      content: '',
      fontSize: defaultFontSize,
      color: defaultColor,
      createdAt: now,
      updatedAt: now,
    }
    annotationsByPage.set(pageNumber, [...(annotationsByPage.get(pageNumber) ?? []), annotation])
    loadedPages.add(pageNumber)
    selectedId = annotation.id
    editing = {
      id: annotation.id,
      original: null,
      container: pageElement.closest('.reader-scroll') as HTMLDivElement,
      selectionStart: 0,
      selectionEnd: 0,
    }
    renderPageAcrossViewers(pageNumber)
    restoreEditingFocus({ start: 0, end: 0 })
  }

  function handleClick(event: MouseEvent) {
    if (!enabled || !(event.target instanceof Element)) {
      return
    }

    const actionElement = event.target.closest<HTMLElement>('[data-annotation-action]')
    if (actionElement) {
      event.preventDefault()
      event.stopPropagation()
      handleToolbarAction(actionElement.dataset.annotationAction ?? '')
      return
    }

    const annotationElement = event.target.closest<HTMLElement>(`.${ANNOTATION_CLASS}`)
    if (annotationElement) {
      event.stopPropagation()
      const nextId = annotationElement.dataset.annotationId ?? null
      if (nextId && nextId !== selectedId) {
        finishEditing(true)
        const previousId = selectedId
        selectedId = nextId
        updateSelectionAcrossViewers(previousId, nextId)
      }
      annotationElement.focus({ preventScroll: true })
      return
    }

    const previousId = selectedId
    finishEditing(true)
    selectedId = null
    updateSelectionAcrossViewers(previousId, null)
  }

  function handleToolbarAction(action: string) {
    const annotation = findAnnotation(selectedId)
    if (!annotation) {
      return
    }

    if (action.startsWith('size:')) {
      annotation.fontSize = action.slice(5) as BookshelfTextAnnotationFontSize
      defaultFontSize = annotation.fontSize
      annotation.updatedAt = new Date().toISOString()
      renderPageAcrossViewers(annotation.pageNumber, true)
      if (!editing) {
        void queuePersistAnnotation(annotation)
      }
      return
    }
    if (action.startsWith('color:')) {
      annotation.color = action.slice(6) as BookshelfTextAnnotationColor
      defaultColor = annotation.color
      annotation.updatedAt = new Date().toISOString()
      renderPageAcrossViewers(annotation.pageNumber, true)
      if (!editing) {
        void queuePersistAnnotation(annotation)
      }
      return
    }
    if (action === 'delete') {
      void removeAnnotation(annotation)
    }
  }

  function handlePointerDown(event: PointerEvent) {
    if (!enabled || event.button !== 0 || !(event.target instanceof Element)) {
      return
    }

    const annotationElement = event.target.closest<HTMLElement>(`.${ANNOTATION_CLASS}`)
    if (!annotationElement) {
      return
    }

    event.stopPropagation()
    const action = event.target.closest<HTMLElement>('[data-annotation-action]')?.dataset.annotationAction
    if (event.target.closest('textarea, button') && action !== 'drag') {
      return
    }
    if (editing && action !== 'drag') {
      return
    }

    const annotation = findAnnotation(annotationElement.dataset.annotationId)
    const pageElement = annotationElement.closest<HTMLElement>('.page[data-page-number]')
    if (!annotation || !pageElement) {
      return
    }

    drag = {
      annotation,
      pageElement,
      annotationElement,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startXRatio: annotation.xRatio,
      startYRatio: annotation.yRatio,
      moved: false,
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })
  }

  function handlePointerMove(event: PointerEvent) {
    if (!drag) {
      return
    }

    const deltaX = event.clientX - drag.startClientX
    const deltaY = event.clientY - drag.startClientY
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 4) {
      return
    }

    event.preventDefault()
    drag.moved = true
    drag.annotationElement.classList.add(`${ANNOTATION_CLASS}--dragging`)
    const rect = drag.pageElement.getBoundingClientRect()
    const maxX = Math.max(0, 1 - drag.annotationElement.offsetWidth / rect.width)
    const maxY = Math.max(0, 1 - drag.annotationElement.offsetHeight / rect.height)
    drag.annotation.xRatio = clamp(drag.startXRatio + deltaX / rect.width, 0, maxX)
    drag.annotation.yRatio = clamp(drag.startYRatio + deltaY / rect.height, 0, maxY)
    drag.annotationElement.style.left = `${drag.annotation.xRatio * 100}%`
    drag.annotationElement.style.top = `${drag.annotation.yRatio * 100}%`
  }

  function handlePointerUp() {
    window.removeEventListener('pointermove', handlePointerMove)
    if (!drag) {
      return
    }

    const completedDrag = drag
    drag = null
    if (completedDrag.moved) {
      const previousId = selectedId
      selectedId = completedDrag.annotation.id
      updateSelectionAcrossViewers(previousId, selectedId)
      completedDrag.annotation.updatedAt = new Date().toISOString()
      renderPageAcrossViewers(completedDrag.annotation.pageNumber, true)
      if (!editing) {
        void queuePersistAnnotation(completedDrag.annotation)
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!enabled || event.target instanceof HTMLTextAreaElement) {
      return
    }

    const annotationElement = event.target instanceof Element
      ? event.target.closest<HTMLElement>(`.${ANNOTATION_CLASS}`)
      : null
    if (!annotationElement) {
      return
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      event.stopPropagation()
      const annotation = findAnnotation(annotationElement.dataset.annotationId)
      if (annotation) {
        void removeAnnotation(annotation)
      }
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      const annotation = findAnnotation(annotationElement.dataset.annotationId)
      if (annotation) {
        beginEditing(annotation, annotationElement.closest<HTMLElement>('.page[data-page-number]'))
      }
    }
  }

  function beginEditing(annotation: BookshelfTextAnnotationRecord, pageElement: HTMLElement | null) {
    if (!pageElement) {
      return
    }

    finishEditing(true)
    selectedId = annotation.id
    editing = {
      id: annotation.id,
      original: { ...annotation },
      container: pageElement.closest('.reader-scroll') as HTMLDivElement,
      selectionStart: annotation.content.length,
      selectionEnd: annotation.content.length,
    }
    renderPageAcrossViewers(annotation.pageNumber)
    restoreEditingFocus({ start: annotation.content.length, end: annotation.content.length })
  }

  function finishEditing(save: boolean) {
    if (!editing) {
      return
    }

    if (!save) {
      cancelEditing()
      return
    }

    const currentEditing = editing
    const annotation = findAnnotation(currentEditing.id)
    editing = null
    if (!annotation) {
      return
    }

    annotation.content = annotation.content.trim()
    if (!annotation.content) {
      if (currentEditing.original) {
        void removeAnnotation(annotation)
      } else {
        removeLocalAnnotation(annotation)
        selectedId = null
        renderPageAcrossViewers(annotation.pageNumber)
      }
      return
    }

    annotation.updatedAt = new Date().toISOString()
    renderPageAcrossViewers(annotation.pageNumber)
    void queuePersistAnnotation(annotation)
  }

  function cancelEditing() {
    if (!editing) {
      return
    }

    const currentEditing = editing
    const annotation = findAnnotation(currentEditing.id)
    editing = null
    if (!annotation) {
      return
    }

    if (currentEditing.original) {
      replaceLocalAnnotation(currentEditing.original)
      selectedId = currentEditing.original.id
    } else {
      removeLocalAnnotation(annotation)
      selectedId = null
    }
    renderPageAcrossViewers(annotation.pageNumber)
  }

  function queuePersistAnnotation(annotation: BookshelfTextAnnotationRecord) {
    if (!bookId || !annotation.content.trim()) {
      return Promise.resolve()
    }

    const snapshot = { ...annotation, content: annotation.content.trim() }
    const targetBookId = bookId
    const previous = saveChains.get(annotation.id) ?? Promise.resolve()
    const task = previous.catch(() => undefined).then(async () => {
      try {
        const saved = await saveBookshelfTextAnnotation(targetBookId, snapshot.id, snapshot)
        if (targetBookId === bookId && !deletedIds.has(saved.id)) {
          persistedIds.add(saved.id)
          replaceLocalAnnotation(saved)
        }
      } catch (error) {
        message.error(getErrorMessage(error, '保存文字批注失败。'))
      }
    })
    saveChains.set(annotation.id, task)
    void task.finally(() => {
      if (saveChains.get(annotation.id) === task) {
        saveChains.delete(annotation.id)
      }
    })
    return task
  }

  async function removeAnnotation(annotation: BookshelfTextAnnotationRecord) {
    const snapshot = { ...annotation }
    const wasPersisted = persistedIds.has(annotation.id) || saveChains.has(annotation.id)
    deletedIds.add(annotation.id)
    if (editing?.id === annotation.id) {
      editing = null
    }
    selectedId = null
    removeLocalAnnotation(annotation)
    renderPageAcrossViewers(annotation.pageNumber)
    if (!wasPersisted) {
      return
    }

    const targetBookId = bookId
    try {
      await saveChains.get(annotation.id)
      await deleteBookshelfTextAnnotation(targetBookId, annotation.id)
      persistedIds.delete(annotation.id)
      message.info(() => h('span', { class: 'annotation-delete-message' }, [
        '已删除文字批注。',
        h(NButton, {
          text: true,
          type: 'primary',
          style: { marginLeft: '8px' },
          onClick: () => { void restoreDeletedAnnotation(snapshot, targetBookId) },
        }, { default: () => '撤销' }),
      ]), { duration: 5000 })
    } catch (error) {
      if (targetBookId === bookId) {
        deletedIds.delete(snapshot.id)
        replaceLocalAnnotation(snapshot)
        persistedIds.add(snapshot.id)
        renderPageAcrossViewers(snapshot.pageNumber)
      }
      message.error(getErrorMessage(error, '删除文字批注失败。'))
    }
  }

  async function restoreDeletedAnnotation(annotation: BookshelfTextAnnotationRecord, targetBookId: string) {
    if (targetBookId !== bookId) {
      return
    }

    deletedIds.delete(annotation.id)
    replaceLocalAnnotation(annotation)
    renderPageAcrossViewers(annotation.pageNumber)
    try {
      const saved = await saveBookshelfTextAnnotation(targetBookId, annotation.id, annotation)
      persistedIds.add(saved.id)
      replaceLocalAnnotation(saved)
    } catch (error) {
      deletedIds.add(annotation.id)
      removeLocalAnnotation(annotation)
      renderPageAcrossViewers(annotation.pageNumber)
      message.error(getErrorMessage(error, '撤销删除失败。'))
    }
  }

  function findAnnotation(id: string | null | undefined) {
    if (!id) {
      return null
    }
    for (const records of annotationsByPage.values()) {
      const annotation = records.find((record) => record.id === id)
      if (annotation) {
        return annotation
      }
    }
    return null
  }

  function replaceLocalAnnotation(annotation: BookshelfTextAnnotationRecord) {
    const records = annotationsByPage.get(annotation.pageNumber) ?? []
    const index = records.findIndex((record) => record.id === annotation.id)
    if (index >= 0) {
      records[index] = annotation
    } else {
      annotationsByPage.set(annotation.pageNumber, [...records, annotation])
    }
  }

  function removeLocalAnnotation(annotation: BookshelfTextAnnotationRecord) {
    const records = annotationsByPage.get(annotation.pageNumber) ?? []
    annotationsByPage.set(annotation.pageNumber, records.filter((record) => record.id !== annotation.id))
  }

  function updateSelectionAcrossViewers(previousId: string | null, nextId: string | null) {
    for (const attachment of viewers.values()) {
      if (previousId) {
        attachment.container.querySelectorAll<HTMLElement>(
          `.${ANNOTATION_CLASS}[data-annotation-id="${previousId}"]`,
        ).forEach((element) => {
          element.classList.remove(`${ANNOTATION_CLASS}--selected`)
          element.querySelector(`:scope > .${ANNOTATION_CLASS}__toolbar`)?.remove()
        })
      }
      if (nextId) {
        const annotation = findAnnotation(nextId)
        if (!annotation) {
          continue
        }
        attachment.container.querySelectorAll<HTMLElement>(
          `.${ANNOTATION_CLASS}[data-annotation-id="${nextId}"]`,
        ).forEach((element) => {
          element.classList.add(`${ANNOTATION_CLASS}--selected`)
          if (!element.querySelector(`:scope > .${ANNOTATION_CLASS}__toolbar`)) {
            element.prepend(createToolbar(annotation))
          }
        })
      }
    }
  }

  function captureEditingSelection() {
    if (!editing) {
      return null
    }
    const textarea = editing.container.querySelector<HTMLTextAreaElement>(
      `.${ANNOTATION_CLASS}[data-annotation-id="${editing.id}"] textarea`,
    )
    if (!textarea) {
      return { start: editing.selectionStart, end: editing.selectionEnd }
    }
    editing.selectionStart = textarea.selectionStart
    editing.selectionEnd = textarea.selectionEnd
    return { start: textarea.selectionStart, end: textarea.selectionEnd }
  }

  function restoreEditingFocus(selection: { start: number; end: number }) {
    const currentEditing = editing
    if (!currentEditing) {
      return
    }
    queueMicrotask(() => {
      if (editing !== currentEditing) {
        return
      }
      const textarea = currentEditing.container.querySelector<HTMLTextAreaElement>(
        `.${ANNOTATION_CLASS}[data-annotation-id="${currentEditing.id}"] textarea`,
      )
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(selection.start, selection.end)
      if (textarea) {
        resizeTextarea(textarea)
      }
    })
  }

  function removeAllLayers() {
    for (const attachment of viewers.values()) {
      attachment.container.querySelectorAll(`.${LAYER_CLASS}`).forEach((layer) => layer.remove())
    }
  }

  function clearLoadTimer() {
    if (loadTimer != null) {
      window.clearTimeout(loadTimer)
      loadTimer = null
    }
  }

  function destroy() {
    finishEditing(true)
    clearLoadTimer()
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerup', handlePointerUp)
    for (const slot of Array.from(viewers.keys())) {
      detachViewer(slot)
    }
  }

  return {
    setBook,
    setEnabled,
    attachViewer,
    detachViewer,
    preloadAround,
    handlePageRendered,
    destroy,
  }
}

function readPageNumber(pageElement: HTMLElement) {
  const value = Number(pageElement.dataset.pageNumber)
  return Number.isInteger(value) && value > 0 ? value : null
}

function resizeTextarea(textarea: HTMLTextAreaElement) {
  textarea.style.height = 'auto'
  textarea.style.height = `${textarea.scrollHeight}px`
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}
