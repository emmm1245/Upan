// 这个文件用于读写书架阅读助手的单会话状态。
import type { UIMessage } from 'ai'

import { getDatabase } from '../../db/database'
import type { BookshelfReadingSlot } from './repository'

export type BookshelfReaderAssistantSessionRecord = {
  sessionId: string
  messages: UIMessage[]
}

type BookshelfReaderAssistantSessionRow = {
  session_id: string
  messages_json: string
}

const EMPTY_SESSION: BookshelfReaderAssistantSessionRecord = {
  sessionId: '',
  messages: [],
}

export function getBookshelfReaderAssistantSession(
  bookId: string,
  slot: BookshelfReadingSlot,
): BookshelfReaderAssistantSessionRecord {
  const db = getDatabase()
  const row = db.prepare(`
    SELECT session_id, messages_json
    FROM bookshelf_reader_assistant_sessions
    WHERE book_id = @book_id AND slot = @slot
  `).get({
    book_id: bookId,
    slot,
  }) as BookshelfReaderAssistantSessionRow | undefined

  if (!row) {
    return EMPTY_SESSION
  }

  return {
    sessionId: row.session_id,
    messages: parseMessages(row.messages_json),
  }
}

export function saveBookshelfReaderAssistantSession(input: {
  bookId: string
  slot: BookshelfReadingSlot
  sessionId: string
  messages: UIMessage[]
  updatedAt: string
}) {
  const db = getDatabase()

  db.prepare(`
    INSERT INTO bookshelf_reader_assistant_sessions (
      book_id,
      slot,
      session_id,
      messages_json,
      updated_at
    )
    VALUES (
      @book_id,
      @slot,
      @session_id,
      @messages_json,
      @updated_at
    )
    ON CONFLICT(book_id, slot) DO UPDATE SET
      session_id = excluded.session_id,
      messages_json = excluded.messages_json,
      updated_at = excluded.updated_at
  `).run({
    book_id: input.bookId,
    slot: input.slot,
    session_id: input.sessionId,
    messages_json: JSON.stringify(input.messages),
    updated_at: input.updatedAt,
  })

  return getBookshelfReaderAssistantSession(input.bookId, input.slot)
}

export function deleteBookshelfReaderAssistantSession(bookId: string, slot: BookshelfReadingSlot) {
  const db = getDatabase()

  db.prepare(`
    DELETE FROM bookshelf_reader_assistant_sessions
    WHERE book_id = @book_id AND slot = @slot
  `).run({
    book_id: bookId,
    slot,
  })
}

function parseMessages(value: string): UIMessage[] {
  const parsed = JSON.parse(value) as unknown

  if (!Array.isArray(parsed)) {
    return []
  }

  return parsed.filter(isUiMessage) as UIMessage[]
}

function isUiMessage(value: unknown): value is UIMessage {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const message = value as { role?: unknown; parts?: unknown }

  return (message.role === 'user' || message.role === 'assistant')
    && Array.isArray(message.parts)
}
