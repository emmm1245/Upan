// 这个文件用于处理书架笔记本、真实文件树和节点索引的读写同步。
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'
import { getDatabase } from '../../db/database'

export type BookshelfNotebookRecord = {
  id: string
  name: string
  rootPath: string
  uagentReadable: boolean
  noteCount: number
  createdAt: string
  updatedAt: string
}

export type BookshelfNoteNodeRecord = {
  id: string
  notebookId: string
  parentId: string | null
  type: 'folder' | 'note'
  name: string
  relativePath: string
  createdAt: string
  updatedAt: string
  children: BookshelfNoteNodeRecord[]
}

export type UAgentReadableBookshelfNoteRecord = {
  index: number
  noteId: string
  notebookId: string
  notebookName: string
  relativePath: string
  updatedAt: string
  totalLines: number
}

type UAgentReadableBookshelfNoteDraft = Omit<UAgentReadableBookshelfNoteRecord, 'index'>

type BookshelfNotebookRow = {
  id: string
  name: string
  root_path: string
  uagent_read_enabled: number
  created_at: string
  updated_at: string
  note_count?: number
}

type BookshelfNoteNodeRow = {
  id: string
  notebook_id: string
  parent_id: string | null
  type: 'folder' | 'note'
  name: string
  relative_path: string
  created_at: string
  updated_at: string
}

type UAgentReadableBookshelfNoteRow = {
  note_id: string
  notebook_id: string
  notebook_name: string
  root_path: string
  relative_path: string
  updated_at: string
}

type DiskEntry = {
  name: string
  type: 'folder' | 'note'
  relativePath: string
  createdAt: string
  updatedAt: string
}

export function listBookshelfNotebooks() {
  const db = getDatabase()
  const rows = db.prepare(
    `
      SELECT
        notebooks.id,
        notebooks.name,
        notebooks.root_path,
        notebooks.uagent_read_enabled,
        notebooks.created_at,
        notebooks.updated_at,
        COUNT(CASE WHEN nodes.type = 'note' THEN 1 END) AS note_count
      FROM bookshelf_notebooks AS notebooks
      LEFT JOIN bookshelf_note_nodes AS nodes
        ON nodes.notebook_id = notebooks.id
      GROUP BY notebooks.id
      ORDER BY notebooks.updated_at DESC, notebooks.created_at DESC, notebooks.id DESC
    `,
  ).all() as BookshelfNotebookRow[]

  return rows.map(mapNotebookRow)
}

export function getBookshelfNotebookById(id: string) {
  const db = getDatabase()
  const row = db.prepare(
    `
      SELECT
        notebooks.id,
        notebooks.name,
        notebooks.root_path,
        notebooks.uagent_read_enabled,
        notebooks.created_at,
        notebooks.updated_at,
        COUNT(CASE WHEN nodes.type = 'note' THEN 1 END) AS note_count
      FROM bookshelf_notebooks AS notebooks
      LEFT JOIN bookshelf_note_nodes AS nodes
        ON nodes.notebook_id = notebooks.id
      WHERE notebooks.id = ?
      GROUP BY notebooks.id
    `,
  ).get(id) as BookshelfNotebookRow | undefined

  return row ? mapNotebookRow(row) : null
}

export function createBookshelfNotebook(id: string, name: string, createdAt: string) {
  const db = getDatabase()
  const runtimePaths = getRuntimePaths()
  const rootPath = name

  ensureNotebookNameAvailable(name, null)

  const absoluteNotebookDir = path.join(runtimePaths.bookshelfNotebooksDir, rootPath)

  if (fs.existsSync(absoluteNotebookDir)) {
    throw new Error('笔记本目录已存在，请更换名称。')
  }

  fs.mkdirSync(absoluteNotebookDir, { recursive: true })

  db.prepare(
    `
      INSERT INTO bookshelf_notebooks (
        id,
        name,
        root_path,
        uagent_read_enabled,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @name,
        @root_path,
        @uagent_read_enabled,
        @created_at,
        @updated_at
      )
    `,
  ).run({
    id,
    name,
    root_path: rootPath,
    uagent_read_enabled: 0,
    created_at: createdAt,
    updated_at: createdAt,
  })

  syncBookshelfNotebookTree(id)
  return getBookshelfNotebookById(id)
}

export function renameBookshelfNotebook(id: string, name: string, updatedAt: string) {
  const db = getDatabase()
  const notebook = getBookshelfNotebookById(id)

  if (!notebook) {
    return null
  }

  ensureNotebookNameAvailable(name, id)

  const runtimePaths = getRuntimePaths()
  const currentDir = path.join(runtimePaths.bookshelfNotebooksDir, notebook.rootPath)
  const targetDir = path.join(runtimePaths.bookshelfNotebooksDir, name)

  if (!fs.existsSync(currentDir)) {
    throw new Error('笔记本目录不存在。')
  }

  if (currentDir !== targetDir && fs.existsSync(targetDir)) {
    throw new Error('目标笔记本目录已存在。')
  }

  if (currentDir !== targetDir) {
    fs.renameSync(currentDir, targetDir)
  }

  try {
    db.prepare(
      `
        UPDATE bookshelf_notebooks
        SET name = @name, root_path = @root_path, updated_at = @updated_at
        WHERE id = @id
      `,
    ).run({
      id,
      name,
      root_path: name,
      updated_at: updatedAt,
    })
  } catch (error) {
    if (currentDir !== targetDir && fs.existsSync(targetDir) && !fs.existsSync(currentDir)) {
      fs.renameSync(targetDir, currentDir)
    }
    throw error
  }

  return getBookshelfNotebookById(id)
}

export function deleteBookshelfNotebook(id: string) {
  const db = getDatabase()
  const notebook = getBookshelfNotebookById(id)

  if (!notebook) {
    return false
  }

  const absoluteNotebookDir = resolveNotebookRoot(id)
  const recoveryDir = path.join(
    path.dirname(absoluteNotebookDir),
    `.upan-delete-${id}-${randomUUID()}`,
  )

  if (fs.existsSync(absoluteNotebookDir)) {
    fs.renameSync(absoluteNotebookDir, recoveryDir)
  }

  try {
    const result = db.prepare('DELETE FROM bookshelf_notebooks WHERE id = ?').run(id)

    if (result.changes === 0) {
      if (fs.existsSync(recoveryDir)) {
        fs.renameSync(recoveryDir, absoluteNotebookDir)
      }
      return false
    }

    fs.rmSync(recoveryDir, { recursive: true, force: true })
    return true
  } catch (error) {
    if (fs.existsSync(recoveryDir) && !fs.existsSync(absoluteNotebookDir)) {
      fs.renameSync(recoveryDir, absoluteNotebookDir)
    }
    throw error
  }
}

export function listBookshelfNotebookTree(notebookId: string) {
  syncBookshelfNotebookTree(notebookId)

  const db = getDatabase()
  const rows = db.prepare(
    `
      SELECT
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      FROM bookshelf_note_nodes
      WHERE notebook_id = ?
      ORDER BY relative_path ASC
    `,
  ).all(notebookId) as BookshelfNoteNodeRow[]

  return buildNodeTree(rows.map(mapNodeRow))
}

export function getBookshelfNoteNodeById(nodeId: string) {
  const db = getDatabase()
  const row = db.prepare(
    `
      SELECT
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      FROM bookshelf_note_nodes
      WHERE id = ?
    `,
  ).get(nodeId) as BookshelfNoteNodeRow | undefined

  return row ? mapNodeRow(row) : null
}

export function createBookshelfFolder(notebookId: string, parentId: string | null, name: string, createdAt: string) {
  const notebook = requireNotebook(notebookId)
  const parent = resolveParentNode(notebook.id, parentId)
  const targetRelativePath = joinChildRelativePath(parent?.relativePath ?? '', name)
  const targetAbsolutePath = path.join(resolveNotebookRoot(notebook.id), targetRelativePath)

  if (fs.existsSync(targetAbsolutePath)) {
    throw new Error('同级目录下已存在同名项目。')
  }

  fs.mkdirSync(targetAbsolutePath, { recursive: false })
  touchNotebookUpdatedAt(notebook.id, createdAt)
  syncBookshelfNotebookTree(notebook.id)

  return findBookshelfNodeByRelativePath(notebook.id, targetRelativePath)
}

export function createBookshelfNote(notebookId: string, parentId: string | null, name: string, createdAt: string) {
  const notebook = requireNotebook(notebookId)
  const parent = resolveParentNode(notebook.id, parentId)
  const targetRelativePath = joinChildRelativePath(parent?.relativePath ?? '', name)
  const targetAbsolutePath = path.join(resolveNotebookRoot(notebook.id), targetRelativePath)

  if (fs.existsSync(targetAbsolutePath)) {
    throw new Error('同级目录下已存在同名项目。')
  }

  fs.writeFileSync(targetAbsolutePath, '', 'utf-8')
  touchNotebookUpdatedAt(notebook.id, createdAt)
  syncBookshelfNotebookTree(notebook.id)

  return findBookshelfNodeByRelativePath(notebook.id, targetRelativePath)
}

export function renameBookshelfNode(nodeId: string, nextName: string, updatedAt: string) {
  const node = getBookshelfNoteNodeById(nodeId)

  if (!node) {
    return null
  }

  const notebook = requireNotebook(node.notebookId)
  const notebookRoot = resolveNotebookRoot(notebook.id)
  const parentRelativePath = getParentRelativePath(node.relativePath)
  const nextRelativePath = joinChildRelativePath(parentRelativePath, nextName)
  const currentAbsolutePath = path.join(notebookRoot, node.relativePath)
  const nextAbsolutePath = path.join(notebookRoot, nextRelativePath)

  if (!fs.existsSync(currentAbsolutePath)) {
    throw new Error('目标节点不存在。')
  }

  if (currentAbsolutePath !== nextAbsolutePath && fs.existsSync(nextAbsolutePath)) {
    throw new Error('同级目录下已存在同名项目。')
  }

  if (currentAbsolutePath !== nextAbsolutePath) {
    fs.renameSync(currentAbsolutePath, nextAbsolutePath)
  }

  updateNodePathIndex(node, nextName, nextRelativePath, updatedAt)
  touchNotebookUpdatedAt(notebook.id, updatedAt)
  syncBookshelfNotebookTree(notebook.id)

  return getBookshelfNoteNodeById(nodeId)
}

export function moveBookshelfNode(nodeId: string, parentId: string | null, updatedAt: string) {
  const node = getBookshelfNoteNodeById(nodeId)

  if (!node) {
    return null
  }

  const notebook = requireNotebook(node.notebookId)
  const nextParent = resolveParentNode(notebook.id, parentId)

  if (nextParent?.id === node.id) {
    throw new Error('不能把节点移动到自己下面。')
  }

  if (nextParent && isDescendantPath(nextParent.relativePath, node.relativePath)) {
    throw new Error('不能把目录移动到自己的子目录里。')
  }

  const notebookRoot = resolveNotebookRoot(notebook.id)
  const currentAbsolutePath = path.join(notebookRoot, node.relativePath)
  const nextRelativePath = joinChildRelativePath(nextParent?.relativePath ?? '', node.name)
  const nextAbsolutePath = path.join(notebookRoot, nextRelativePath)

  if (node.relativePath === nextRelativePath) {
    return node
  }

  if (fs.existsSync(nextAbsolutePath)) {
    throw new Error('目标目录下已存在同名项目。')
  }

  fs.renameSync(currentAbsolutePath, nextAbsolutePath)
  updateNodePathIndex(node, node.name, nextRelativePath, updatedAt)
  touchNotebookUpdatedAt(notebook.id, updatedAt)
  syncBookshelfNotebookTree(notebook.id)

  return getBookshelfNoteNodeById(nodeId)
}

export function deleteBookshelfNode(nodeId: string, deletedAt: string) {
  const node = getBookshelfNoteNodeById(nodeId)

  if (!node) {
    return false
  }

  const absolutePath = path.join(resolveNotebookRoot(node.notebookId), node.relativePath)

  if (fs.existsSync(absolutePath)) {
    if (node.type === 'folder') {
      fs.rmSync(absolutePath, { recursive: true, force: true })
    } else {
      fs.unlinkSync(absolutePath)
    }
  }

  touchNotebookUpdatedAt(node.notebookId, deletedAt)
  syncBookshelfNotebookTree(node.notebookId)

  return true
}

export function getBookshelfNoteContent(nodeId: string) {
  const node = getBookshelfNoteNodeById(nodeId)

  if (!node || node.type !== 'note') {
    return null
  }

  const absolutePath = path.join(resolveNotebookRoot(node.notebookId), node.relativePath)

  if (!fs.existsSync(absolutePath)) {
    syncBookshelfNotebookTree(node.notebookId)
    return null
  }

  return {
    node,
    content: fs.readFileSync(absolutePath, 'utf-8'),
  }
}

export function updateBookshelfNoteContent(nodeId: string, content: string, updatedAt: string) {
  const node = getBookshelfNoteNodeById(nodeId)

  if (!node || node.type !== 'note') {
    return null
  }

  const absolutePath = path.join(resolveNotebookRoot(node.notebookId), node.relativePath)
  replaceTextFileSafely(absolutePath, content)

  const db = getDatabase()
  db.prepare(
    `
      UPDATE bookshelf_note_nodes
      SET updated_at = @updated_at
      WHERE id = @id
    `,
  ).run({
    id: nodeId,
    updated_at: updatedAt,
  })

  touchNotebookUpdatedAt(node.notebookId, updatedAt)
  return getBookshelfNoteNodeById(nodeId)
}

function replaceTextFileSafely(targetPath: string, content: string) {
  const tempPath = path.join(path.dirname(targetPath), `.${path.basename(targetPath)}.${randomUUID()}.tmp`)
  const backupPath = `${tempPath}.bak`
  let movedOriginal = false

  try {
    fs.writeFileSync(tempPath, content, { encoding: 'utf-8', flush: true })

    if (fs.existsSync(targetPath)) {
      fs.renameSync(targetPath, backupPath)
      movedOriginal = true
    }

    fs.renameSync(tempPath, targetPath)
    if (movedOriginal) {
      fs.rmSync(backupPath, { force: true })
    }
  } catch (error) {
    fs.rmSync(tempPath, { force: true })
    if (movedOriginal && fs.existsSync(backupPath) && !fs.existsSync(targetPath)) {
      fs.renameSync(backupPath, targetPath)
    }
    throw error
  }
}

export function updateBookshelfNotebookUAgentAccess(notebookId: string, enabled: boolean, updatedAt: string) {
  const notebook = getBookshelfNotebookById(notebookId)

  if (!notebook) {
    return null
  }

  const db = getDatabase()
  db.prepare(
    `
      UPDATE bookshelf_notebooks
      SET uagent_read_enabled = @uagent_read_enabled,
          updated_at = @updated_at
      WHERE id = @id
    `,
  ).run({
    id: notebookId,
    uagent_read_enabled: enabled ? 1 : 0,
    updated_at: updatedAt,
  })

  return getBookshelfNotebookById(notebookId)
}

export function listUAgentReadableBookshelfNotes(): UAgentReadableBookshelfNoteRecord[] {
  const db = getDatabase()
  const rows = db.prepare(
    `
      SELECT
        nodes.id AS note_id,
        nodes.notebook_id,
        notebooks.name AS notebook_name,
        notebooks.root_path,
        nodes.relative_path,
        nodes.updated_at
      FROM bookshelf_note_nodes AS nodes
      INNER JOIN bookshelf_notebooks AS notebooks
        ON notebooks.id = nodes.notebook_id
      WHERE nodes.type = 'note'
        AND notebooks.uagent_read_enabled = 1
      ORDER BY nodes.updated_at DESC, notebooks.name ASC, nodes.relative_path ASC
    `,
  ).all() as UAgentReadableBookshelfNoteRow[]

  return rows
    .map((row) => {
      const absolutePath = path.join(getRuntimePaths().bookshelfNotebooksDir, row.root_path, row.relative_path)

      if (!fs.existsSync(absolutePath)) {
        return null
      }

      return {
        noteId: row.note_id,
        notebookId: row.notebook_id,
        notebookName: row.notebook_name,
        relativePath: row.relative_path,
        updatedAt: row.updated_at,
        totalLines: countTextLines(fs.readFileSync(absolutePath, 'utf-8')),
      } satisfies UAgentReadableBookshelfNoteDraft
    })
    .filter((item): item is UAgentReadableBookshelfNoteDraft => item !== null)
    .map((item, index) => ({
      ...item,
      index: index + 1,
    }))
}

export function readUAgentReadableBookshelfNoteLines(noteIndex: number, startLine: number, lineCount: number) {
  const note = listUAgentReadableBookshelfNotes().find((item) => item.index === noteIndex)

  if (!note) {
    return null
  }

  const node = getBookshelfNoteNodeById(note.noteId)

  if (!node || node.type !== 'note') {
    return null
  }

  const notebook = requireNotebook(node.notebookId)

  if (!notebook.uagentReadable) {
    return null
  }
  const absolutePath = path.join(getRuntimePaths().bookshelfNotebooksDir, notebook.rootPath, node.relativePath)

  if (!fs.existsSync(absolutePath)) {
    syncBookshelfNotebookTree(node.notebookId)
    return null
  }

  const lines = splitTextLines(fs.readFileSync(absolutePath, 'utf-8'))
  const safeStartLine = Math.max(1, Math.floor(startLine))
  const safeLineCount = Math.min(120, Math.max(1, Math.floor(lineCount)))
  const startIndex = safeStartLine - 1
  const selectedLines = lines.slice(startIndex, startIndex + safeLineCount)
  const nextStartLine = safeStartLine + selectedLines.length
  const hasMore = nextStartLine <= lines.length

  return {
    noteIndex: note.index,
    notebookId: node.notebookId,
    noteId: node.id,
    notebookName: notebook.name,
    relativePath: node.relativePath,
    startLine: safeStartLine,
    returnedLineCount: selectedLines.length,
    totalLines: lines.length,
    hasMore,
    nextStartLine: hasMore ? nextStartLine : null,
    content: selectedLines.join('\n'),
  }
}

export function syncBookshelfNotebookTree(notebookId: string) {
  const notebook = getBookshelfNotebookById(notebookId)

  if (!notebook) {
    return
  }

  const db = getDatabase()
  const notebookRoot = resolveNotebookRoot(notebookId)
  fs.mkdirSync(notebookRoot, { recursive: true })

  const existingRows = db.prepare(
    `
      SELECT
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      FROM bookshelf_note_nodes
      WHERE notebook_id = ?
    `,
  ).all(notebookId) as BookshelfNoteNodeRow[]

  const existingByPath = new Map(existingRows.map((row) => [row.relative_path, row]))
  const diskEntries = scanNotebookEntries(notebookRoot)
  const diskPathSet = new Set(diskEntries.map((entry) => entry.relativePath))

  const insertNode = db.prepare(
    `
      INSERT INTO bookshelf_note_nodes (
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @notebook_id,
        @parent_id,
        @type,
        @name,
        @relative_path,
        @created_at,
        @updated_at
      )
      ON CONFLICT(notebook_id, relative_path) DO UPDATE SET
        parent_id = excluded.parent_id,
        type = excluded.type,
        name = excluded.name,
        updated_at = excluded.updated_at
    `,
  )

  const deleteNode = db.prepare('DELETE FROM bookshelf_note_nodes WHERE notebook_id = ? AND relative_path = ?')
  const updateNotebook = db.prepare('UPDATE bookshelf_notebooks SET updated_at = @updated_at WHERE id = @id')

  const runSync = db.transaction(() => {
    for (const row of existingRows) {
      if (!diskPathSet.has(row.relative_path)) {
        deleteNode.run(notebookId, row.relative_path)
      }
    }

    const idByPath = new Map<string, string>()

    for (const entry of diskEntries) {
      const current = existingByPath.get(entry.relativePath)
      const parentRelativePath = getParentRelativePath(entry.relativePath)
      const parentId = parentRelativePath ? idByPath.get(parentRelativePath) ?? null : null
      const nodeId = current?.id ?? randomUUID()
      const createdAt = current?.created_at ?? entry.createdAt
      const updatedAt = latestIsoTime(current?.updated_at ?? '', entry.updatedAt)

      idByPath.set(entry.relativePath, nodeId)

      insertNode.run({
        id: nodeId,
        notebook_id: notebookId,
        parent_id: parentId,
        type: entry.type,
        name: entry.name,
        relative_path: entry.relativePath,
        created_at: createdAt,
        updated_at: updatedAt,
      })
    }

    const latestUpdatedAt = diskEntries.reduce(
      (current, entry) => latestIsoTime(current, entry.updatedAt),
      notebook.updatedAt,
    )

    updateNotebook.run({
      id: notebookId,
      updated_at: latestUpdatedAt,
    })
  })

  runSync()
}

function updateNodePathIndex(
  node: BookshelfNoteNodeRecord,
  nextName: string,
  nextRelativePath: string,
  updatedAt: string,
) {
  const db = getDatabase()
  const descendants = db.prepare(
    `
      SELECT
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      FROM bookshelf_note_nodes
      WHERE notebook_id = ?
        AND (relative_path = ? OR relative_path LIKE ?)
      ORDER BY LENGTH(relative_path) ASC
    `,
  ).all(node.notebookId, node.relativePath, `${node.relativePath}/%`) as BookshelfNoteNodeRow[]

  const updateNode = db.prepare(
    `
      UPDATE bookshelf_note_nodes
      SET name = @name, relative_path = @relative_path, updated_at = @updated_at
      WHERE id = @id
    `,
  )

  const runUpdate = db.transaction(() => {
    for (const current of descendants) {
      const isRootNode = current.id === node.id
      const nextPath = isRootNode
        ? nextRelativePath
        : `${nextRelativePath}${current.relative_path.slice(node.relativePath.length)}`

      updateNode.run({
        id: current.id,
        name: isRootNode ? nextName : path.posix.basename(nextPath),
        relative_path: nextPath,
        updated_at: updatedAt,
      })
    }
  })

  runUpdate()
}

function findBookshelfNodeByRelativePath(notebookId: string, relativePath: string) {
  const db = getDatabase()
  const row = db.prepare(
    `
      SELECT
        id,
        notebook_id,
        parent_id,
        type,
        name,
        relative_path,
        created_at,
        updated_at
      FROM bookshelf_note_nodes
      WHERE notebook_id = ?
        AND relative_path = ?
    `,
  ).get(notebookId, normalizeRelativePath(relativePath)) as BookshelfNoteNodeRow | undefined

  return row ? mapNodeRow(row) : null
}

function buildNodeTree(nodes: BookshelfNoteNodeRecord[]) {
  const nodeMap = new Map(nodes.map((node) => [node.id, { ...node, children: [] as BookshelfNoteNodeRecord[] }]))
  const roots: BookshelfNoteNodeRecord[] = []

  for (const node of nodeMap.values()) {
    if (node.parentId) {
      const parent = nodeMap.get(node.parentId)
      parent?.children.push(node)
      continue
    }

    roots.push(node)
  }

  const sortNodes = (items: BookshelfNoteNodeRecord[]) => {
    items.sort((left, right) => {
      if (left.type !== right.type) {
        return left.type === 'folder' ? -1 : 1
      }

      return left.name.localeCompare(right.name, 'zh-CN')
    })

    items.forEach((item) => sortNodes(item.children))
  }

  sortNodes(roots)
  return roots
}

function scanNotebookEntries(notebookRoot: string) {
  const entries: DiskEntry[] = []

  const walk = (currentAbsolutePath: string, parentRelativePath: string) => {
    const children = fs.readdirSync(currentAbsolutePath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.name.toLowerCase().endsWith('.md'))
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))

    for (const entry of children) {
      const absolutePath = path.join(currentAbsolutePath, entry.name)
      const relativePath = joinChildRelativePath(parentRelativePath, entry.name)
      const stats = fs.statSync(absolutePath)
      const type = entry.isDirectory() ? 'folder' : 'note'

      entries.push({
        name: entry.name,
        type,
        relativePath,
        createdAt: stats.birthtime.toISOString(),
        updatedAt: stats.mtime.toISOString(),
      })

      if (entry.isDirectory()) {
        walk(absolutePath, relativePath)
      }
    }
  }

  walk(notebookRoot, '')
  return entries
}

function ensureNotebookNameAvailable(name: string, notebookId: string | null) {
  const db = getDatabase()
  const row = db.prepare(
    `
      SELECT id
      FROM bookshelf_notebooks
      WHERE name = ?
        AND (? IS NULL OR id != ?)
    `,
  ).get(name, notebookId, notebookId) as { id: string } | undefined

  if (row) {
    throw new Error('笔记本名称已存在。')
  }
}

function resolveParentNode(notebookId: string, parentId: string | null) {
  if (!parentId) {
    return null
  }

  const parent = getBookshelfNoteNodeById(parentId)

  if (!parent || parent.notebookId !== notebookId || parent.type !== 'folder') {
    throw new Error('父目录不存在。')
  }

  return parent
}

function requireNotebook(notebookId: string) {
  const notebook = getBookshelfNotebookById(notebookId)

  if (!notebook) {
    throw new Error('笔记本不存在。')
  }

  return notebook
}

function resolveNotebookRoot(notebookId: string) {
  const notebook = requireNotebook(notebookId)
  return path.join(getRuntimePaths().bookshelfNotebooksDir, notebook.rootPath)
}

function touchNotebookUpdatedAt(notebookId: string, updatedAt: string) {
  const db = getDatabase()
  db.prepare(
    `
      UPDATE bookshelf_notebooks
      SET updated_at = @updated_at
      WHERE id = @id
    `,
  ).run({
    id: notebookId,
    updated_at: updatedAt,
  })
}

function getParentRelativePath(relativePath: string) {
  const normalized = normalizeRelativePath(relativePath)
  const index = normalized.lastIndexOf('/')
  return index >= 0 ? normalized.slice(0, index) : ''
}

function joinChildRelativePath(parentRelativePath: string, name: string) {
  return normalizeRelativePath(parentRelativePath ? `${parentRelativePath}/${name}` : name)
}

function normalizeRelativePath(value: string) {
  return value.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/')
}

function latestIsoTime(left: string, right: string) {
  if (!left) {
    return right
  }

  if (!right) {
    return left
  }

  return new Date(left).getTime() >= new Date(right).getTime() ? left : right
}

function isDescendantPath(targetRelativePath: string, sourceRelativePath: string) {
  return targetRelativePath === sourceRelativePath || targetRelativePath.startsWith(`${sourceRelativePath}/`)
}

function splitTextLines(content: string) {
  return content ? content.split(/\r?\n/) : []
}

function countTextLines(content: string) {
  return splitTextLines(content).length
}

function mapNotebookRow(row: BookshelfNotebookRow): BookshelfNotebookRecord {
  return {
    id: row.id,
    name: row.name,
    rootPath: row.root_path,
    uagentReadable: row.uagent_read_enabled === 1,
    noteCount: Number(row.note_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapNodeRow(row: BookshelfNoteNodeRow): BookshelfNoteNodeRecord {
  return {
    id: row.id,
    notebookId: row.notebook_id,
    parentId: row.parent_id,
    type: row.type,
    name: row.name,
    relativePath: row.relative_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    children: [],
  }
}
