// 使用内存数据库验证便利贴隔离、保存和接口校验，并检查摘要缓存与颜色分配。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { test } = require('node:test')
const { DatabaseSync } = require('node:sqlite')
const ts = require('typescript')
const fastify = require('fastify')
const root = path.resolve(__dirname, '../..')

function load(relative, dependencies) {
  let source = fs.readFileSync(path.join(root, relative), 'utf8')
  if (relative.endsWith('.vue')) {
    const { parse, compileScript } = require('@vue/compiler-sfc')
    source = compileScript(parse(source).descriptor, { id: 'sticky-test' }).content
  }
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports, require: (id) => {
      if (!(id in dependencies)) throw new Error(`Unexpected dependency: ${id}`)
      return dependencies[id]
    }, crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout,
  })
  return exports
}

test('便利贴存储与接口：空内容、隔离、移动、校验和级联删除', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON; CREATE TABLE bookshelf_books (id TEXT PRIMARY KEY); INSERT INTO bookshelf_books VALUES (\'book-a\'), (\'book-b\');')
  const schema = fs.readFileSync(path.join(root, 'server/src/db/schema.ts'), 'utf8')
  db.exec(schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS bookshelf_pdf_sticky_notes'), schema.indexOf('CREATE TABLE IF NOT EXISTS bookshelf_mineru_jobs')))
  const repository = load('server/src/modules/bookshelf/sticky-note-repository.ts', { '../../db/database': { getDatabase: () => db } })
  const { registerStickyNoteRoutes } = load('server/src/routes/bookshelf-sticky-notes.ts', {
    '../modules/bookshelf/repository': { getBookshelfBookById: (id) => ['book-a', 'book-b'].includes(id) ? { id, pageCount: 10 } : null },
    '../modules/bookshelf/sticky-note-repository': repository,
  })
  const app = fastify()
  registerStickyNoteRoutes(app)
  const note = { pageNumber: 2, xRatio: 0.5, yRatio: 0.4, color: 'yellow', content: '' }
  const url = '/books/book-a/sticky-notes/note-1'
  try {
    let response = await app.inject({ method: 'PUT', url, payload: note })
    assert.equal(response.statusCode, 200)
    assert.equal(response.json().item.preview, '便利贴')
    response = await app.inject({ method: 'PUT', url, payload: { ...note, content: '# 矩阵的秩\n\n**重点**' } })
    assert.equal(response.json().item.preview, '矩阵的..')
    assert.equal(response.json().item.content, '# 矩阵的秩\n\n**重点**')
    response = await app.inject({ method: 'GET', url: '/books/book-a/sticky-notes?page=2' })
    assert.equal(response.json().items.length, 1)
    assert.equal('content' in response.json().items[0], false)
    assert.equal((await app.inject({ method: 'GET', url: '/books/book-a/sticky-notes?page=1' })).json().items.length, 0)
    assert.equal((await app.inject({ method: 'GET', url: '/books/book-b/sticky-notes/note-1' })).statusCode, 404)
    assert.equal((await app.inject({ method: 'PUT', url: '/books/book-b/sticky-notes/note-1', payload: note })).statusCode, 404)
    assert.equal((await app.inject({ method: 'PATCH', url, payload: { xRatio: 0.8, yRatio: 0.9 } })).statusCode, 200)
    response = await app.inject({ method: 'GET', url })
    assert.equal(response.json().item.xRatio, 0.8)
    assert.equal(response.json().item.content, '# 矩阵的秩\n\n**重点**')
    for (const payload of [{ ...note, pageNumber: 11 }, { ...note, xRatio: -0.1 }, { ...note, color: 'purple' }, { ...note, content: '字'.repeat(200001) }]) {
      assert.equal((await app.inject({ method: 'PUT', url, payload })).statusCode, 400)
    }
    response = await app.inject({ method: 'PUT', url, payload: { ...note, content: '123数字\n'.repeat(10000) } })
    assert.equal(response.statusCode, 200)
    assert.equal(response.json().item.preview, '123..')
    assert.equal((await app.inject({ method: 'DELETE', url })).statusCode, 200)
    assert.equal((await app.inject({ method: 'GET', url })).statusCode, 404)
    await app.inject({ method: 'PUT', url, payload: note })
    db.exec("DELETE FROM bookshelf_books WHERE id = 'book-a'")
    assert.equal(repository.listStickyNotes('book-a', 2).length, 0)
  } finally {
    await app.close()
    db.close()
  }
})

test('便利贴控制器：按页去重请求、均衡四色、限制缓存和切书隔离', async () => {
  const saved = []
  let fetches = 0
  const api = {
    fetchStickyNotes: async () => { fetches++; return [] },
    saveStickyNote: async (note) => { saved.push(note); return note },
  }
  const { createPdfStickyNoteController } = load('web/src/components/bookshelf/pdf-sticky-note-controller.ts', {
    vue: require('vue'), '../../app/api/bookshelf-sticky-notes': api,
    '../../app/utils/error': { getErrorMessage: (_error, fallback) => fallback }, './pdf-sticky-notes.css': {},
  })
  const errors = []
  const controller = createPdfStickyNoteController({ error: (error) => errors.push(error), info: () => {} })
  const page = { dataset: { pageNumber: '2' }, isConnected: true, getBoundingClientRect: () => ({ top: 100, bottom: 1100, left: 0, width: 1000, height: 1000 }) }
  const container = {
    getBoundingClientRect: () => ({ top: 100, bottom: 700, left: 0, width: 1000, height: 600 }),
    querySelectorAll: (selector) => selector === '.page[data-page-number]' ? [page] : [],
    querySelector: () => null,
  }
  controller.setBook('book-a')
  controller.attachViewer('main', container)
  controller.handlePageRendered('main', 2)
  controller.handlePageRendered('main', 2)
  await new Promise(setImmediate)
  assert.equal(fetches, 1)
  for (let index = 0; index < 9; index++) await controller.create(container)
  assert.equal(new Set(saved.slice(0, 4).map((note) => note.color)).size, 4)
  const counts = ['red', 'yellow', 'blue', 'green'].map((color) => saved.filter((note) => note.color === color).length)
  assert.equal(Math.max(...counts) - Math.min(...counts), 1)
  assert.equal(saved[0].pageNumber, 2)
  assert.equal(saved[0].xRatio, 0.5)
  assert.equal(saved[0].yRatio, 0.3)
  assert.equal(controller.selected.value, null)
  for (let pageNumber = 3; pageNumber < 36; pageNumber++) {
    controller.handlePageRendered('main', pageNumber)
    await new Promise(setImmediate)
  }
  const before = fetches
  controller.handlePageRendered('main', 2)
  await new Promise(setImmediate)
  assert.equal(fetches, before + 1)
  controller.setBook('book-b')
  await controller.create(container)
  assert.equal(saved.at(-1).bookId, 'book-b')
  assert.equal(errors.length, 0)
  controller.destroy()
})

test('便利贴编辑：串行保存最新输入、关闭前完成保存、失败保留草稿', async () => {
  const requests = []
  const events = []
  const summary = { id: 'note-1', bookId: 'book-a', pageNumber: 1, xRatio: 0.5, yRatio: 0.5, color: 'red', preview: '已有内..' }
  const component = load('web/src/components/bookshelf/BookshelfStickyNoteModal.vue', {
    vue: { ...require('vue'), onMounted: () => {}, onBeforeUnmount: () => {}, defineAsyncComponent: () => ({}) },
    'naive-ui': { useMessage: () => ({}) },
    '../../app/store/ui': { useUiStore: () => ({ isDarkMode: false }) },
    '../../app/utils/error': { getErrorMessage: (_error, fallback) => fallback },
    '../../app/api/bookshelf-sticky-notes': {
      fetchStickyNote: async () => ({ ...summary, content: '已有内容' }),
      saveStickyNote: (note) => new Promise((resolve, reject) => requests.push({ note, resolve, reject })),
    },
  }).default
  const state = component.setup({ summary, container: null, restore: () => {} }, { expose: () => {}, emit: (event) => events.push(event) })
  await state.load()
  assert.equal(state.editing.value, false)
  state.draft.value = '第一版'
  const first = state.flush()
  state.draft.value = '最新版本'
  const second = state.flush()
  const closing = state.close()
  assert.equal(requests.length, 1)
  requests[0].resolve({ ...requests[0].note, preview: '第一版..' })
  await new Promise(setImmediate)
  assert.equal(requests.length, 2)
  assert.equal(requests[1].note.content, '最新版本')
  assert.equal(events.includes('close'), false)
  requests[1].resolve({ ...requests[1].note, preview: '最新版..' })
  await Promise.all([first, second, closing])
  assert.equal(events.filter((event) => event === 'close').length, 1)
  assert.equal(state.draft.value, '最新版本')
  events.length = 0
  state.draft.value = '保存失败的草稿'
  const failedClose = state.close()
  requests[2].reject(new Error('offline'))
  await failedClose
  assert.equal(events.includes('close'), false)
  assert.equal(state.draft.value, '保存失败的草稿')
  assert.ok(state.saveError.value)
  const retry = state.close()
  requests[3].resolve({ ...requests[3].note, preview: '保存失..' })
  await retry
  assert.equal(events.includes('close'), true)
})

test('便利贴删除确认和全屏：有内容先确认，空内容直接删除，切换保留草稿和原尺寸', async () => {
  let deleted = 0
  let confirmations = 0
  const summary = { id: 'note-1', bookId: 'book-a', pageNumber: 1, xRatio: 0.5, yRatio: 0.5, color: 'red', preview: '便利贴' }
  const component = load('web/src/components/bookshelf/BookshelfStickyNoteModal.vue', {
    vue: { ...require('vue'), onMounted: () => {}, onBeforeUnmount: () => {}, defineAsyncComponent: () => ({}) },
    'naive-ui': { useMessage: () => ({ info: () => ({ destroy: () => {} }) }) },
    '../../app/store/ui': { useUiStore: () => ({ isDarkMode: false }) },
    '../../app/utils/error': { getErrorMessage: (_error, fallback) => fallback },
    '../../app/api/bookshelf-sticky-notes': {
      fetchStickyNote: async () => ({ ...summary, content: '' }),
      saveStickyNote: async (note) => note,
      deleteStickyNote: async () => { deleted++ },
    },
  }).default
  const state = component.setup({ summary, container: null, restore: () => {} }, { expose: () => {}, emit: () => {} })
  state.deleteDialog.value = { showModal: () => { confirmations++ }, close: () => {} }
  await state.load()
  state.draft.value = '未保存的内容'
  await state.requestRemove()
  assert.equal(confirmations, 1)
  assert.equal(deleted, 0)
  state.cancelRemove()
  assert.equal(deleted, 0)
  assert.equal(state.draft.value, '未保存的内容')
  const originalBounds = { left: '60px', top: '150px', width: '880px', height: '600px' }
  state.bounds.value = originalBounds
  state.fullscreen.value = true
  assert.equal(state.panelBounds.value.width, '100vw')
  assert.equal(state.panelBounds.value.height, '100dvh')
  assert.equal(state.panelBounds.value.maxWidth, '100vw')
  state.fullscreen.value = false
  assert.deepEqual(state.panelBounds.value, originalBounds)
  assert.equal(state.draft.value, '未保存的内容')
  assert.equal(state.editing.value, true)
  await state.confirmRemove()
  assert.equal(deleted, 1)
  state.draft.value = '   '
  await state.requestRemove()
  assert.equal(confirmations, 1)
  assert.equal(deleted, 2)
})
