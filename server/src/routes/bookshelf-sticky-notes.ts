// 注册便利贴的按页摘要、正文读取、保存、移动和删除接口。
import type { FastifyInstance } from 'fastify'
import { getBookshelfBookById } from '../modules/bookshelf/repository'
import { deleteStickyNote, getStickyNote, listStickyNotes, moveStickyNote, saveStickyNote, type StickyNote } from '../modules/bookshelf/sticky-note-repository'

type Params = { id: string; noteId: string }
const position = {
  xRatio: { type: 'number', minimum: 0, maximum: 1 },
  yRatio: { type: 'number', minimum: 0, maximum: 1 },
}

export function registerStickyNoteRoutes(app: FastifyInstance) {
  app.get<{ Params: Params; Querystring: { page: number } }>('/books/:id/sticky-notes', {
    schema: { querystring: { type: 'object', required: ['page'], properties: { page: { type: 'integer', minimum: 1 } } } },
  }, async (request, reply) => {
    const book = getBookshelfBookById(request.params.id)
    if (!book) return reply.code(404).send({ message: '书籍不存在。' })
    if (request.query.page > book.pageCount) return reply.code(400).send({ message: '便利贴页码无效。' })
    return { items: listStickyNotes(book.id, request.query.page) }
  })

  app.get<{ Params: Params }>('/books/:id/sticky-notes/:noteId', async (request, reply) => {
    const item = getStickyNote(request.params.id, request.params.noteId)
    if (!item) return reply.code(404).send({ message: '便利贴不存在。' })
    return { item }
  })

  app.put<{ Params: Params; Body: Omit<StickyNote, 'id' | 'bookId' | 'preview'> }>('/books/:id/sticky-notes/:noteId', {
    schema: {
      params: { type: 'object', required: ['id', 'noteId'], properties: { id: { type: 'string' }, noteId: { type: 'string', minLength: 1, maxLength: 100 } } },
      body: { type: 'object', required: ['pageNumber', 'xRatio', 'yRatio', 'color', 'content'], properties: {
        ...position, pageNumber: { type: 'integer', minimum: 1 },
        color: { type: 'string', enum: ['red', 'yellow', 'blue', 'green'] },
        content: { type: 'string', maxLength: 200000 },
      } },
    },
  }, async (request, reply) => {
    const book = getBookshelfBookById(request.params.id)
    if (!book) return reply.code(404).send({ message: '书籍不存在。' })
    if (request.body.pageNumber > book.pageCount) return reply.code(400).send({ message: '便利贴页码无效。' })
    const item = saveStickyNote({ ...request.body, id: request.params.noteId, bookId: book.id })
    if (!item) return reply.code(404).send({ message: '便利贴不属于这本书。' })
    return { item }
  })

  app.patch<{ Params: Params; Body: { xRatio: number; yRatio: number } }>('/books/:id/sticky-notes/:noteId', {
    schema: { body: { type: 'object', required: ['xRatio', 'yRatio'], properties: position } },
  }, async (request, reply) => {
    const { xRatio, yRatio } = request.body
    if (!moveStickyNote(request.params.id, request.params.noteId, xRatio, yRatio)) {
      return reply.code(404).send({ message: '便利贴不存在。' })
    }
    return { ok: true }
  })

  app.delete<{ Params: Params }>('/books/:id/sticky-notes/:noteId', async (request, reply) => {
    if (!deleteStickyNote(request.params.id, request.params.noteId)) return reply.code(404).send({ message: '便利贴不存在。' })
    return { ok: true }
  })
}
