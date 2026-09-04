<!-- 这个文件用于渲染书架笔记本的沉浸式目录树与 Markdown 编辑工作区。 -->
<template>
  <BookshelfWorkspaceShell>
    <template v-if="errorMessage" #alert>
      <n-alert type="error" :show-icon="false">
        {{ errorMessage }}
      </n-alert>
    </template>

    <template v-if="notebook" #toolbar>
      <div class="workspace-toolbar">
        <div class="toolbar-main">
          <n-button secondary @click="handleBack">返回笔记列表</n-button>

          <div class="toolbar-copy">
            <h2 class="workspace-title">{{ notebook.name }}</h2>
            <p class="workspace-meta">
              {{ activeNode ? formatNodePath(activeNode) : notebook.rootPath }}
            </p>
          </div>
        </div>

        <div class="toolbar-actions">
          <n-button @click="openCreateFolderModal(selectedFolderId)">新建目录</n-button>
          <n-button type="primary" secondary @click="openCreateNoteModal(selectedFolderId)">新建笔记</n-button>
          <n-button :disabled="!activeNode" @click="openRenameModal">重命名</n-button>
          <n-button :disabled="!activeNode" tertiary @click="handleDeleteActiveNode">删除</n-button>
          <n-tag size="small" :type="dirty ? 'warning' : 'success'">
            {{ saving ? '保存中' : dirty ? '待保存' : '已保存' }}
          </n-tag>
        </div>
      </div>
    </template>

    <div v-if="notebook" class="workspace-body">
      <aside class="tree-panel">
        <div class="tree-panel-header">
          <div>
            <div class="tree-title">目录树</div>
            <div class="tree-subtitle">{{ notebook.rootPath }}</div>
          </div>
          <n-button quaternary @click="loadNotebookWorkspace">刷新</n-button>
        </div>

        <div class="root-actions">
          <n-button size="small" secondary @click="openCreateFolderModal(null)">
            根目录新建目录
          </n-button>
          <n-button size="small" type="primary" secondary @click="openCreateNoteModal(null)">
            根目录新建笔记
          </n-button>
        </div>

        <div v-if="treeLoading" class="tree-loading">
          <n-spin size="small" />
        </div>

        <div v-else-if="nodes.length === 0" class="tree-empty">
          当前笔记本还是空的。
        </div>

        <div
          v-else
          class="tree-scroll"
          :class="{ 'tree-scroll--drag-over': dragOverTargetId === '__root__' }"
          @dragover.prevent="handleRootDragOver"
          @dragleave="handleRootDragLeave"
          @drop.prevent="handleRootDrop"
        >
          <BookshelfNotebookTree
            :items="nodes"
            :selected-id="selectedNodeId"
            :expanded-ids="expandedKeys"
            :drag-over-target-id="dragOverTargetId"
            @select="handleTreeNodeSelect"
            @toggle="toggleExpandedKey"
            @contextmenu-node="handleNodeContextMenu"
            @contextmenu-root="handleRootContextMenu"
            @dragstart="handleNodeDragStart"
            @dragend="handleNodeDragEnd"
            @dragover-node="handleNodeDragOver"
            @dragleave="handleNodeDragLeave"
            @drop="handleNodeDrop"
          />
        </div>
      </aside>

      <section class="editor-panel">
        <div v-if="selectedNote && noteLoading" class="editor-empty">
          <n-spin size="small" />
        </div>

        <div v-else-if="selectedNote" class="editor-wrap">
          <MdEditor
            v-model="noteContent"
            class="editor"
            :preview="true"
            :theme="editorTheme"
            :code-theme="'atom'"
            :preview-theme="previewTheme"
            :toolbars="editorToolbars"
            @save="handleForceSave"
          />
        </div>

        <div v-else class="editor-empty">
          先从左侧选择一篇 Markdown 笔记，或者直接新建一篇。
        </div>
      </section>
    </div>

    <BookshelfPageLoader
      v-else-if="pageLoading"
      full-page
      title="正在加载笔记本"
      description="正在准备目录树和编辑区。"
    />

    <AppSingleFieldModal
      :show="showCreateModal"
      v-model:value="draftName"
      :title="createModalTitle"
      :placeholder="createModalPlaceholder"
      confirm-text="创建"
      :loading="nodeCreating"
      @update:show="(value) => !value && closeCreateModal()"
      @confirm="handleCreateNode"
    />

    <AppSingleFieldModal
      :show="showRenameModal"
      v-model:value="draftName"
      title="重命名"
      placeholder="请输入新名称"
      :loading="nodeRenaming"
      @update:show="(value) => !value && closeRenameModal()"
      @confirm="handleRenameNode"
    />

    <AppContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :items="contextMenuItems"
      @select="handleContextMenuSelect"
    />
  </BookshelfWorkspaceShell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import {
  NAlert,
  NButton,
  NSpin,
  NTag,
  useDialog,
  useMessage,
} from 'naive-ui'
import { MdEditor, type ToolbarNames } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'

import {
  createBookshelfFolder,
  createBookshelfNote,
  deleteBookshelfNode,
  fetchBookshelfNoteContent,
  fetchBookshelfNotebook,
  fetchBookshelfNotebookTree,
  moveBookshelfNode,
  renameBookshelfNode,
  updateBookshelfNoteContent,
  type BookshelfNoteNodeRecord,
  type BookshelfNotebookRecord,
} from '../../app/api/bookshelf'
import AppContextMenu, { type AppContextMenuItem } from '../../components/AppContextMenu.vue'
import AppSingleFieldModal from '../../components/AppSingleFieldModal.vue'
import { useUiStore } from '../../app/store/ui'
import BookshelfPageLoader from '../../components/bookshelf/BookshelfPageLoader.vue'
import BookshelfNotebookTree from '../../components/bookshelf/BookshelfNotebookTree.vue'
import BookshelfWorkspaceShell from '../../components/bookshelf/BookshelfWorkspaceShell.vue'
import { getErrorMessage } from '../../app/utils/error'

type CreateNodeMode = 'folder' | 'note'
type ContextMenuAction = 'create-folder' | 'create-note' | 'rename' | 'delete'
type ContextMenuState = {
  visible: boolean
  x: number
  y: number
  targetId: string | null
  targetType: 'root' | 'folder' | 'note'
}

const LAST_OPENED_NOTE_STORAGE_KEY = 'upan.bookshelf.notebook.last-opened-note-map'

const route = useRoute()
const router = useRouter()
const dialog = useDialog()
const message = useMessage()
const uiStore = useUiStore()

const notebook = ref<BookshelfNotebookRecord | null>(null)
const nodes = ref<BookshelfNoteNodeRecord[]>([])
const pageLoading = ref(false)
const treeLoading = ref(false)
const noteLoading = ref(false)
const errorMessage = ref('')
const selectedNodeId = ref('')
const expandedKeys = ref<string[]>([])
const noteContent = ref('')
const loadedContent = ref('')
const saving = ref(false)
const dirty = ref(false)
const showCreateModal = ref(false)
const showRenameModal = ref(false)
const nodeCreating = ref(false)
const nodeRenaming = ref(false)
const createMode = ref<CreateNodeMode>('note')
const createParentId = ref<string | null>(null)
const draftName = ref('')
const dragNodeId = ref('')
const dragOverTargetId = ref('')
const contextMenu = ref<ContextMenuState>({
  visible: false,
  x: 0,
  y: 0,
  targetId: null,
  targetType: 'root',
})

let saveTimer: number | null = null
let saveTask: Promise<void> | null = null

const editorToolbars: ToolbarNames[] = [
  'bold',
  'underline',
  'italic',
  '-',
  'title',
  'strikeThrough',
  'quote',
  'unorderedList',
  'orderedList',
  'task',
  '-',
  'codeRow',
  'code',
  'link',
  'table',
  'mermaid',
  'katex',
  '-',
  'preview',
  'fullscreen',
  '=',
  'save',
]

const nodeMap = computed(() => {
  const map = new Map<string, BookshelfNoteNodeRecord>()

  const walk = (items: BookshelfNoteNodeRecord[]) => {
    items.forEach((item) => {
      map.set(item.id, item)
      walk(item.children)
    })
  }

  walk(nodes.value)
  return map
})

const activeNode = computed(() => nodeMap.value.get(selectedNodeId.value) ?? null)
const selectedNote = computed(() => (activeNode.value?.type === 'note' ? activeNode.value : null))
const selectedFolderId = computed(() => {
  if (!activeNode.value) {
    return null
  }

  return activeNode.value.type === 'folder' ? activeNode.value.id : activeNode.value.parentId
})

const createModalTitle = computed(() => (createMode.value === 'folder' ? '新建目录' : '新建笔记'))
const createModalPlaceholder = computed(() => (createMode.value === 'folder' ? '请输入目录名称' : '请输入笔记名称'))
const editorTheme = computed(() => (uiStore.isDarkMode ? 'dark' : 'light'))
const previewTheme = computed(() => (uiStore.isDarkMode ? 'default' : 'github'))
const contextMenuItems = computed<AppContextMenuItem[]>(() => {
  if (contextMenu.value.targetType === 'note') {
    const noteItems: AppContextMenuItem[] = [
      { key: 'rename', label: '重命名' },
      { key: 'delete', label: '删除' },
    ]

    return noteItems
  }

  const nodeItems: AppContextMenuItem[] = [
    { key: 'create-note', label: '新建笔记' },
    { key: 'create-folder', label: '新建目录' },
    { key: 'rename', label: '重命名' },
    { key: 'delete', label: '删除' },
  ]

  return nodeItems.filter((item) => contextMenu.value.targetType !== 'root' || !['rename', 'delete'].includes(item.key))
})

onMounted(() => {
  void loadNotebookWorkspace()
  window.addEventListener('click', handleWindowClick)
  window.addEventListener('keydown', handleWindowKeydown)
})

watch(() => route.params.notebookId, () => {
  void saveCurrentNote(true).then(() => loadNotebookWorkspace())
})

watch(
  () => route.query.note,
  async (noteId) => {
    const nextNoteId = typeof noteId === 'string' ? noteId : ''

    if (nextNoteId && nextNoteId !== selectedNodeId.value) {
      await saveCurrentNote(true)
      selectedNodeId.value = nextNoteId
      await loadSelectedNoteContent()
    }
  },
)

watch(noteContent, (value) => {
  if (!selectedNote.value) {
    return
  }

  dirty.value = value !== loadedContent.value

  if (!dirty.value) {
    clearSaveTimer()
    return
  }

  clearSaveTimer()
  saveTimer = window.setTimeout(() => {
    void saveCurrentNote()
  }, 100)
})

onBeforeUnmount(() => {
  clearSaveTimer()
  window.removeEventListener('click', handleWindowClick)
  window.removeEventListener('keydown', handleWindowKeydown)
})

onBeforeRouteLeave(async () => {
  await saveCurrentNote(true)
})

async function loadNotebookWorkspace() {
  const notebookId = String(route.params.notebookId ?? '')

  if (!notebookId) {
    return
  }

  pageLoading.value = true
  treeLoading.value = true
  errorMessage.value = ''

  try {
    const [nextNotebook, nextTree] = await Promise.all([
      fetchBookshelfNotebook(notebookId),
      fetchBookshelfNotebookTree(notebookId),
    ])

    notebook.value = nextNotebook
    nodes.value = nextTree
    expandedKeys.value = collectFolderKeys(nextTree)

    const queryNoteId = typeof route.query.note === 'string' ? route.query.note : ''
    const rememberedNoteId = getLastOpenedNoteId(notebookId)
    const treeNodeMap = nodeMapFromTree(nextTree)
    const matchedNoteId = queryNoteId && treeNodeMap.has(queryNoteId)
      ? queryNoteId
      : rememberedNoteId && treeNodeMap.has(rememberedNoteId)
        ? rememberedNoteId
      : findFirstNoteId(nextTree)

    selectedNodeId.value = matchedNoteId || ''

    if (selectedNodeId.value) {
      setLastOpenedNoteId(notebookId, selectedNodeId.value)
      await loadSelectedNoteContent()
    } else {
      clearLastOpenedNoteId(notebookId)
      await replaceNoteQuery('')
      resetEditor()
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取笔记本失败。')
  } finally {
    pageLoading.value = false
    treeLoading.value = false
  }
}

async function handleBack() {
  if (selectedNote.value && dirty.value) {
    await saveCurrentNote(true)
  }

  void router.push('/bookshelf?tab=notes')
}

function toggleExpandedKey(nodeId: string) {
  if (expandedKeys.value.includes(nodeId)) {
    expandedKeys.value = expandedKeys.value.filter((item) => item !== nodeId)
    return
  }

  expandedKeys.value = [...expandedKeys.value, nodeId]
}

async function handleTreeSelected(keys: Array<string | number>) {
  if (selectedNote.value && dirty.value) {
    await saveCurrentNote(true)
  }

  const nextKey = keys[0] ? String(keys[0]) : ''
  selectedNodeId.value = nextKey

  const node = nextKey ? nodeMap.value.get(nextKey) : null

  if (!node || node.type !== 'note') {
    resetEditor()
    await replaceNoteQuery('')
    return
  }

  if (notebook.value) {
    setLastOpenedNoteId(notebook.value.id, node.id)
  }
  await replaceNoteQuery(node.id)
  await loadSelectedNoteContent()
}

async function handleTreeNodeSelect(nodeId: string) {
  await handleTreeSelected(nodeId ? [nodeId] : [])
}

async function loadSelectedNoteContent() {
  if (!selectedNote.value) {
    resetEditor()
    return
  }

  const noteId = selectedNote.value.id
  noteLoading.value = true

  try {
    const result = await fetchBookshelfNoteContent(noteId)
    if (selectedNote.value?.id !== noteId) {
      return
    }
    loadedContent.value = result.content
    noteContent.value = result.content
    dirty.value = false
  } catch (error) {
    message.error(getErrorMessage(error, '读取笔记失败。'))
  } finally {
    noteLoading.value = false
  }
}

function openCreateFolderModal(parentId: string | null) {
  hideContextMenu()
  createMode.value = 'folder'
  createParentId.value = parentId
  draftName.value = ''
  showCreateModal.value = true
}

function openCreateNoteModal(parentId: string | null) {
  hideContextMenu()
  createMode.value = 'note'
  createParentId.value = parentId
  draftName.value = ''
  showCreateModal.value = true
}

function closeCreateModal() {
  showCreateModal.value = false
  draftName.value = ''
  createParentId.value = null
}

async function handleCreateNode() {
  if (!notebook.value) {
    return
  }

  nodeCreating.value = true

  try {
    const item = createMode.value === 'folder'
      ? await createBookshelfFolder(notebook.value.id, {
        parentId: createParentId.value,
        name: draftName.value,
      })
      : await createBookshelfNote(notebook.value.id, {
        parentId: createParentId.value,
        name: draftName.value,
      })

    await reloadTreeAndSelect(item.id)
    closeCreateModal()
    message.success(createMode.value === 'folder' ? '目录已创建。' : '笔记已创建。')
  } catch (error) {
    message.error(getErrorMessage(error, createMode.value === 'folder' ? '创建目录失败。' : '创建笔记失败。'))
  } finally {
    nodeCreating.value = false
  }
}

function openRenameModal() {
  if (!activeNode.value) {
    return
  }

  hideContextMenu()
  draftName.value = getEditableNodeName(activeNode.value)
  showRenameModal.value = true
}

function closeRenameModal() {
  showRenameModal.value = false
  draftName.value = ''
}

async function handleRenameNode() {
  if (!activeNode.value) {
    return
  }

  nodeRenaming.value = true

  try {
    const item = await renameBookshelfNode(activeNode.value.id, {
      name: draftName.value,
    })

    await reloadTreeAndSelect(item.id)
    closeRenameModal()
    message.success('名称已更新。')
  } catch (error) {
    message.error(getErrorMessage(error, '重命名失败。'))
  } finally {
    nodeRenaming.value = false
  }
}

async function handleDeleteActiveNode() {
  if (!activeNode.value) {
    return
  }

  const currentNode = activeNode.value
  const content = currentNode.type === 'folder'
    ? `确定删除目录“${currentNode.name}”吗？会连同其下全部内容一起删除。`
    : `确定删除笔记“${currentNode.name}”吗？`

  dialog.warning({
    title: currentNode.type === 'folder' ? '删除目录' : '删除笔记',
    content,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      try {
        await deleteBookshelfNode(currentNode.id)
        hideContextMenu()
        selectedNodeId.value = ''
        await loadNotebookWorkspace()
        message.success('已删除。')
      } catch (error) {
        message.error(getErrorMessage(error, '删除失败。'))
      }
    },
  })
}

async function handleForceSave() {
  await saveCurrentNote(true)
}

async function saveCurrentNote(force = false) {
  if (saveTask) {
    await saveTask
  }

  if (!selectedNote.value) {
    return
  }

  if (!force && !dirty.value) {
    return
  }

  const noteId = selectedNote.value.id
  const content = noteContent.value
  saving.value = true
  clearSaveTimer()

  const currentTask = (async () => {
    try {
      await updateBookshelfNoteContent(noteId, { content })
      if (selectedNote.value?.id === noteId) {
        loadedContent.value = content
        dirty.value = noteContent.value !== content
      }
    } catch (error) {
      message.error(getErrorMessage(error, '保存笔记失败。'))
    }
  })()
  saveTask = currentTask

  try {
    await currentTask
  } finally {
    if (saveTask === currentTask) {
      saveTask = null
      saving.value = false
    }
  }
}

async function reloadTreeAndSelect(nodeId: string) {
  if (!notebook.value) {
    return
  }

  nodes.value = await fetchBookshelfNotebookTree(notebook.value.id)
  expandedKeys.value = collectFolderKeys(nodes.value)
  selectedNodeId.value = nodeId

  const node = nodeMap.value.get(nodeId)

  if (node?.type === 'note') {
    setLastOpenedNoteId(notebook.value.id, node.id)
    await replaceNoteQuery(node.id)
    await loadSelectedNoteContent()
    return
  }

  await replaceNoteQuery('')
  resetEditor()
}

function handleNodeContextMenu(payload: { event: MouseEvent; node: BookshelfNoteNodeRecord }) {
  const { event, node } = payload
  selectedNodeId.value = node.id
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    targetId: node.id,
    targetType: node.type,
  }
}

function handleRootContextMenu(event: MouseEvent) {
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    targetId: null,
    targetType: 'root',
  }
}

function hideContextMenu() {
  contextMenu.value.visible = false
}

function handleWindowClick() {
  hideContextMenu()
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    hideContextMenu()
  }
}

function handleContextMenuAction(action: ContextMenuAction) {
  const targetNode = contextMenu.value.targetId ? nodeMap.value.get(contextMenu.value.targetId) ?? null : null

  if (action === 'create-folder') {
    openCreateFolderModal(targetNode?.type === 'folder' ? targetNode.id : targetNode?.parentId ?? null)
    return
  }

  if (action === 'create-note') {
    openCreateNoteModal(targetNode?.type === 'folder' ? targetNode.id : targetNode?.parentId ?? null)
    return
  }

  if (action === 'rename' && targetNode) {
    selectedNodeId.value = targetNode.id
    openRenameModal()
    return
  }

  if (action === 'delete' && targetNode) {
    selectedNodeId.value = targetNode.id
    void handleDeleteActiveNode()
  }
}

function handleContextMenuSelect(key: string) {
  if (key !== 'create-folder' && key !== 'create-note' && key !== 'rename' && key !== 'delete') {
    return
  }

  handleContextMenuAction(key)
}

function handleNodeDragStart(node: BookshelfNoteNodeRecord) {
  dragNodeId.value = node.id
}

function handleNodeDragEnd() {
  dragNodeId.value = ''
  dragOverTargetId.value = ''
}

function handleNodeDragOver(node: BookshelfNoteNodeRecord) {
  if (!dragNodeId.value) {
    return
  }

  dragOverTargetId.value = node.id
}

function handleRootDragOver() {
  if (!dragNodeId.value) {
    return
  }

  dragOverTargetId.value = '__root__'
}

function handleRootDragLeave() {
  if (dragOverTargetId.value === '__root__') {
    dragOverTargetId.value = ''
  }
}

function handleNodeDragLeave(nodeId: string) {
  if (dragOverTargetId.value === nodeId) {
    dragOverTargetId.value = ''
  }
}

async function handleNodeDrop(node: BookshelfNoteNodeRecord) {
  if (!dragNodeId.value) {
    return
  }

  const targetParentId = node.type === 'folder' ? node.id : node.parentId
  await moveNodeToParent(dragNodeId.value, targetParentId)
}

async function handleRootDrop() {
  if (!dragNodeId.value) {
    return
  }

  await moveNodeToParent(dragNodeId.value, null)
}

async function moveNodeToParent(nodeId: string, parentId: string | null) {
  if (!notebook.value) {
    return
  }

  try {
    await moveBookshelfNode(nodeId, { parentId })
    await reloadTreeAndSelect(nodeId)
  } catch (error) {
    message.error(getErrorMessage(error, '移动失败。'))
  } finally {
    handleNodeDragEnd()
  }
}

function resetEditor() {
  clearSaveTimer()
  noteContent.value = ''
  loadedContent.value = ''
  dirty.value = false
}

function clearSaveTimer() {
  if (saveTimer != null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
}

async function replaceNoteQuery(noteId: string) {
  const query: LocationQueryRaw = {
    ...route.query,
    tab: 'notes',
  }

  if (noteId) {
    query.note = noteId
  } else {
    delete query.note
  }

  await router.replace({
    path: route.path,
    query,
  })
}

function collectFolderKeys(items: BookshelfNoteNodeRecord[]) {
  const keys: string[] = []

  const walk = (nodesToWalk: BookshelfNoteNodeRecord[]) => {
    nodesToWalk.forEach((item) => {
      if (item.type === 'folder') {
        keys.push(item.id)
      }

      walk(item.children)
    })
  }

  walk(items)
  return keys
}

function findFirstNoteId(items: BookshelfNoteNodeRecord[]): string {
  for (const item of items) {
    if (item.type === 'note') {
      return item.id
    }

    const childMatch = findFirstNoteId(item.children)

    if (childMatch) {
      return childMatch
    }
  }

  return ''
}

function nodeMapFromTree(items: BookshelfNoteNodeRecord[]) {
  const map = new Map<string, BookshelfNoteNodeRecord>()

  const walk = (nodesToWalk: BookshelfNoteNodeRecord[]) => {
    nodesToWalk.forEach((item) => {
      map.set(item.id, item)
      walk(item.children)
    })
  }

  walk(items)
  return map
}

function getEditableNodeName(node: Pick<BookshelfNoteNodeRecord, 'name' | 'type'>) {
  if (node.type !== 'note') {
    return node.name
  }

  return node.name.replace(/\.md$/i, '')
}

function formatNodePath(node: Pick<BookshelfNoteNodeRecord, 'relativePath' | 'type'>) {
  if (node.type !== 'note') {
    return node.relativePath
  }

  return node.relativePath.replace(/\.md$/i, '')
}

function getLastOpenedNoteId(notebookId: string) {
  const storage = readLastOpenedNoteMap()
  return storage[notebookId] ?? ''
}

function setLastOpenedNoteId(notebookId: string, noteId: string) {
  if (!notebookId || !noteId) {
    return
  }

  const storage = readLastOpenedNoteMap()
  storage[notebookId] = noteId
  writeLastOpenedNoteMap(storage)
}

function clearLastOpenedNoteId(notebookId: string) {
  if (!notebookId) {
    return
  }

  const storage = readLastOpenedNoteMap()

  if (!(notebookId in storage)) {
    return
  }

  delete storage[notebookId]
  writeLastOpenedNoteMap(storage)
}

function readLastOpenedNoteMap() {
  if (typeof window === 'undefined') {
    return {} as Record<string, string>
  }

  try {
    const rawValue = window.localStorage.getItem(LAST_OPENED_NOTE_STORAGE_KEY)

    if (!rawValue) {
      return {} as Record<string, string>
    }

    const parsedValue = JSON.parse(rawValue) as unknown

    if (!parsedValue || typeof parsedValue !== 'object' || Array.isArray(parsedValue)) {
      return {} as Record<string, string>
    }

    return Object.fromEntries(
      Object.entries(parsedValue).filter(
        (entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string',
      ),
    )
  } catch {
    return {} as Record<string, string>
  }
}

function writeLastOpenedNoteMap(storage: Record<string, string>) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(LAST_OPENED_NOTE_STORAGE_KEY, JSON.stringify(storage))
}
</script>

<style scoped>
.workspace-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.toolbar-main {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.toolbar-copy {
  min-width: 0;
}

.workspace-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
}

.workspace-meta {
  margin: 4px 0 0;
  color: var(--upan-muted-text);
  font-size: 13px;
  word-break: break-all;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.workspace-body {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 16px;
  height: 100%;
  padding: 16px;
}

.tree-panel,
.editor-panel {
  min-height: 0;
  border: 1px solid var(--upan-panel-border);
  border-radius: 22px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.tree-panel {
  display: flex;
  flex-direction: column;
  padding: 16px;
  overflow: hidden;
}

.tree-panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.tree-title {
  font-size: 15px;
  font-weight: 600;
}

.tree-subtitle {
  margin-top: 4px;
  color: var(--upan-muted-text);
  font-size: 12px;
  word-break: break-all;
}

.root-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

.tree-loading,
.tree-empty,
.editor-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  color: var(--upan-muted-text);
}

.tree-loading,
.tree-empty {
  flex: 1;
}

.tree-scroll {
  flex: 1;
  overflow: auto;
  margin-top: 14px;
  padding-right: 4px;
}

.tree-scroll--drag-over {
  border-radius: 14px;
  outline: 1px dashed var(--upan-strong-text);
  outline-offset: -1px;
}

.editor-panel {
  overflow: hidden;
}

.editor-wrap {
  height: 100%;
}

.editor {
  height: 100%;
}

:deep(.md-editor) {
  height: 100%;
  border: 0;
  border-radius: 22px;
}

:deep(.md-editor-dark) {
  --md-bk-color: #1c1c1c;
  --md-color: #f3efe6;
}

@media (max-width: 1180px) {
  .workspace-toolbar {
    flex-direction: column;
  }

  .toolbar-actions {
    justify-content: flex-start;
  }

  .workspace-body {
    grid-template-columns: 1fr;
  }

  .tree-panel {
    max-height: 280px;
  }
}
</style>
