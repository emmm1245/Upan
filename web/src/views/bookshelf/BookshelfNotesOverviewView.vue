<!-- 这个文件用于渲染书架笔记 tab 的笔记本列表与基础管理操作。 -->
<template>
  <section class="notes-page">
    <div class="page-toolbar">
      <div class="toolbar-copy">
        <h2 class="section-title">笔记本</h2>
        <p class="section-description">
          每个笔记本对应一个真实文件夹，目录和 Markdown 文件会按真实结构保存。
        </p>
      </div>

      <n-button type="primary" secondary @click="openCreateModal">
        新建笔记本
      </n-button>
    </div>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <div v-if="loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <div v-else-if="notebooks.length === 0" class="empty-state">
      <n-empty description="还没有笔记本。">
        <template #extra>
          <n-button type="primary" secondary @click="openCreateModal">
            现在创建
          </n-button>
        </template>
      </n-empty>
    </div>

    <div v-else class="notebook-grid">
      <article
        v-for="notebook in notebooks"
        :key="notebook.id"
        class="notebook-card"
        @click="handleOpenNotebook(notebook.id)"
      >
        <n-dropdown trigger="click" :options="buildNotebookActions(notebook.id)" @select="handleNotebookAction">
          <button
            type="button"
            class="notebook-action-button"
            aria-label="更多操作"
            @click.stop
          >
            ⋯
          </button>
        </n-dropdown>

        <div class="notebook-badge">MD</div>

        <div class="notebook-copy">
          <h3 class="notebook-title">{{ notebook.name }}</h3>
          <p class="notebook-meta">{{ notebook.noteCount }} 篇笔记</p>
          <p class="notebook-path">{{ notebook.rootPath }}</p>
        </div>

        <div class="notebook-access" @click.stop>
          <span>允许 UAgent 读取</span>
          <n-switch
            size="small"
            :value="notebook.uagentReadable"
            @update:value="(value) => handleUAgentAccessChange(notebook.id, value)"
          />
        </div>
      </article>
    </div>

    <AppSingleFieldModal
      :show="showCreateModal"
      v-model:value="createName"
      title="新建笔记本"
      placeholder="请输入笔记本名称"
      confirm-text="创建"
      :loading="creating"
      @update:show="(value) => !value && closeCreateModal()"
      @confirm="handleCreateNotebook"
    />

    <AppSingleFieldModal
      :show="showRenameModal"
      v-model:value="renameName"
      title="重命名笔记本"
      placeholder="请输入笔记本名称"
      :loading="renaming"
      @update:show="(value) => !value && closeRenameModal()"
      @confirm="handleRenameNotebook"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  NAlert,
  NButton,
  NDropdown,
  NEmpty,
  NSpin,
  NSwitch,
  useDialog,
  useMessage,
  type DropdownOption,
} from 'naive-ui'

import {
  createBookshelfNotebook,
  deleteBookshelfNotebook,
  fetchBookshelfNotebooks,
  renameBookshelfNotebook,
  updateBookshelfNotebookUAgentAccess,
  type BookshelfNotebookRecord,
} from '../../app/api/bookshelf'
import AppSingleFieldModal from '../../components/AppSingleFieldModal.vue'
import { getErrorMessage } from '../../app/utils/error'

const LAST_OPENED_NOTE_STORAGE_KEY = 'upan.bookshelf.notebook.last-opened-note-map'

const router = useRouter()
const message = useMessage()
const dialog = useDialog()

const notebooks = ref<BookshelfNotebookRecord[]>([])
const loading = ref(false)
const creating = ref(false)
const renaming = ref(false)
const errorMessage = ref('')
const showCreateModal = ref(false)
const showRenameModal = ref(false)
const createName = ref('')
const renameName = ref('')
const renameTargetId = ref('')

onMounted(() => {
  void loadNotebooks()
})

const notebookMap = computed(() => new Map(notebooks.value.map((item) => [item.id, item])))

async function loadNotebooks() {
  loading.value = true
  errorMessage.value = ''

  try {
    notebooks.value = await fetchBookshelfNotebooks()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取笔记本失败。')
  } finally {
    loading.value = false
  }
}

function openCreateModal() {
  showCreateModal.value = true
}

function closeCreateModal() {
  showCreateModal.value = false
  createName.value = ''
}

async function handleCreateNotebook() {
  creating.value = true

  try {
    const item = await createBookshelfNotebook({
      name: createName.value,
    })

    notebooks.value = [item, ...notebooks.value]
    closeCreateModal()
    message.success('笔记本已创建。')
  } catch (error) {
    message.error(getErrorMessage(error, '创建笔记本失败。'))
  } finally {
    creating.value = false
  }
}

function buildNotebookActions(notebookId: string): DropdownOption[] {
  return [
    { key: `rename:${notebookId}`, label: '重命名' },
    { key: `delete:${notebookId}`, label: '删除' },
  ]
}

function handleNotebookAction(key: string | number) {
  const [action, notebookId] = String(key).split(':')
  const notebook = notebookId ? notebookMap.value.get(notebookId) : null

  if (!notebook) {
    return
  }

  if (action === 'rename') {
    renameTargetId.value = notebook.id
    renameName.value = notebook.name
    showRenameModal.value = true
    return
  }

  if (action === 'delete') {
    dialog.warning({
      title: '删除笔记本',
      content: `确定删除“${notebook.name}”吗？会连同目录下全部笔记一起删除。`,
      positiveText: '删除',
      negativeText: '取消',
      onPositiveClick: () => {
        void handleDeleteNotebook(notebook.id)
      },
    })
  }
}

function closeRenameModal() {
  showRenameModal.value = false
  renameTargetId.value = ''
  renameName.value = ''
}

async function handleRenameNotebook() {
  if (!renameTargetId.value) {
    return
  }

  renaming.value = true

  try {
    const item = await renameBookshelfNotebook(renameTargetId.value, {
      name: renameName.value,
    })

    notebooks.value = notebooks.value.map((notebook) => (notebook.id === item.id ? item : notebook))
    closeRenameModal()
    message.success('笔记本名称已更新。')
  } catch (error) {
    message.error(getErrorMessage(error, '重命名笔记本失败。'))
  } finally {
    renaming.value = false
  }
}

async function handleDeleteNotebook(notebookId: string) {
  try {
    await deleteBookshelfNotebook(notebookId)
    notebooks.value = notebooks.value.filter((notebook) => notebook.id !== notebookId)
    message.success('笔记本已删除。')
  } catch (error) {
    message.error(getErrorMessage(error, '删除笔记本失败。'))
  }
}

async function handleUAgentAccessChange(notebookId: string, enabled: boolean) {
  try {
    const item = await updateBookshelfNotebookUAgentAccess(notebookId, { enabled })
    notebooks.value = notebooks.value.map((notebook) => (notebook.id === item.id ? item : notebook))
    message.success(enabled ? '已允许 UAgent 读取该笔记本。' : '已关闭 UAgent 读取。')
  } catch (error) {
    message.error(getErrorMessage(error, '更新 UAgent 读取授权失败。'))
  }
}

function handleOpenNotebook(notebookId: string) {
  const lastOpenedNoteId = getLastOpenedNoteId(notebookId)

  void router.push({
    path: `/bookshelf/notebooks/${notebookId}`,
    query: {
      tab: 'notes',
      ...(lastOpenedNoteId ? { note: lastOpenedNoteId } : {}),
    },
  })
}

function getLastOpenedNoteId(notebookId: string) {
  if (typeof window === 'undefined') {
    return ''
  }

  try {
    const rawValue = window.localStorage.getItem(LAST_OPENED_NOTE_STORAGE_KEY)

    if (!rawValue) {
      return ''
    }

    const parsedValue = JSON.parse(rawValue) as unknown

    if (!parsedValue || typeof parsedValue !== 'object' || Array.isArray(parsedValue)) {
      return ''
    }

    const noteId = (parsedValue as Record<string, unknown>)[notebookId]
    return typeof noteId === 'string' ? noteId : ''
  } catch {
    return ''
  }
}
</script>

<style scoped>
.notes-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.toolbar-copy {
  max-width: 760px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.section-description {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.6;
}

.loading-state,
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
}

.notebook-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 18px;
}

.notebook-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 196px;
  padding: 18px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 18px;
  background: var(--upan-panel-bg);
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}

.notebook-card:hover {
  transform: translateY(-2px);
  border-color: var(--upan-soft-text);
  box-shadow: var(--upan-panel-shadow);
}

.notebook-action-button {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 999px;
  background: var(--upan-surface-bg);
  color: var(--upan-strong-text);
  cursor: pointer;
}

.notebook-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  background: linear-gradient(180deg, #26231c, #4b4437);
  color: #f7f4ed;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

html[data-theme='dark'] .notebook-badge {
  background: linear-gradient(180deg, #f1ece2, #c5bcaf);
  color: #111111;
}

.notebook-copy {
  min-width: 0;
}

.notebook-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--upan-strong-text);
  word-break: break-word;
}

.notebook-meta,
.notebook-path {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  font-size: 13px;
  line-height: 1.5;
  word-break: break-all;
}

.notebook-access {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--upan-panel-border);
  color: var(--upan-muted-text);
  font-size: 13px;
}

</style>
