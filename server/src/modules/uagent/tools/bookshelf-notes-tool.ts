// 这个文件用于提供 UAgent 查询和按行读取已授权书架笔记的工具。
import { tool } from 'ai'
import { z } from 'zod'

import {
  listUAgentReadableBookshelfNotes,
  readUAgentReadableBookshelfNoteLines,
} from '../../bookshelf/notebook-repository'
import type { UAgentToolDefinition } from './types'

const readBookshelfNoteLinesInputSchema = (visualRepliesEnabled: boolean) => z.object({
  ...(visualRepliesEnabled && { display: z.boolean().optional().describe('展示当前片段的笔记引用与原文入口，仅取材时省略') }),
  noteIndex: z
    .number()
    .int()
    .min(1)
    .describe('list_readable_bookshelf_notes 返回的笔记序号 index'),
  startLine: z
    .number()
    .int()
    .min(1)
    .default(1)
    .describe('从第几行开始读取，行号从 1 开始'),
  lineCount: z
    .number()
    .int()
    .min(1)
    .max(120)
    .default(120)
    .describe('读取行数，最多 120 行'),
})

export function createListReadableBookshelfNotesTool() {
  return tool({
    description: '列出用户已授权 UAgent 读取的笔记本内 Markdown 笔记，不返回正文。',
    inputSchema: z.object({}),
    execute: async () => ({
      notes: listUAgentReadableBookshelfNotes().map((note) => ({
        index: note.index,
        notebookName: note.notebookName,
        relativePath: note.relativePath,
        updatedAt: note.updatedAt,
        totalLines: note.totalLines,
      })),
    }),
  })
}

export function createReadBookshelfNoteLinesTool(visualRepliesEnabled = false) {
  return tool({
    description: '按行读取已授权笔记本内的一篇 Markdown 笔记。单次最多读取 120 行；如 hasMore 为 true，可用 nextStartLine 继续读取后续内容。',
    inputSchema: readBookshelfNoteLinesInputSchema(visualRepliesEnabled),
    execute: async ({ noteIndex, startLine, lineCount, display }) => {
      const result = readUAgentReadableBookshelfNoteLines(noteIndex, startLine, lineCount)

      if (!result) {
        return {
          ok: false,
          message: '笔记不存在，或用户尚未授权 UAgent 读取该笔记本。',
        }
      }

      const { notebookId, noteId, ...excerpt } = result
      return {
        ok: true,
        ...(visualRepliesEnabled && display === true ? { display: true, notebookId, noteId } : {}),
        ...excerpt,
      }
    },
  })
}

export const listReadableBookshelfNotesToolDefinition = {
  name: 'list_readable_bookshelf_notes',
  displayName: '可读笔记列表',
  description: '列出用户已授权 UAgent 读取的笔记本内 Markdown 笔记。',
  policies: [
    '需要读取书架笔记前，先调用 list_readable_bookshelf_notes 获取用户已授权笔记本内的笔记列表和 index。',
    '如果列表为空，说明用户没有授权任何笔记本；不要假设可以读取未授权笔记本内的内容。',
  ],
  createTool: () => createListReadableBookshelfNotesTool(),
} satisfies UAgentToolDefinition

export const readBookshelfNoteLinesToolDefinition = {
  name: 'read_bookshelf_note_lines',
  displayName: '读取笔记行',
  description: '按行读取用户已授权笔记本内的 Markdown 笔记，单次最多 120 行。',
  policies: [
    'read_bookshelf_note_lines 只能读取用户已授权笔记本内的笔记；工具返回未授权或不存在时，不要编造笔记内容。',
    '调用 read_bookshelf_note_lines 时使用 list_readable_bookshelf_notes 返回的 index 填 noteIndex，不要自行猜测或编造序号。',
    '如果工具返回 hasMore 为 true 且当前内容不足以回答用户问题，可使用 nextStartLine 继续读取后续内容。',
    '不要一次性反复读取无关内容；先根据笔记标题、路径和已读内容判断是否需要继续读。',
  ],
  createTool: ({ visualRepliesEnabled }) => createReadBookshelfNoteLinesTool(visualRepliesEnabled),
} satisfies UAgentToolDefinition
