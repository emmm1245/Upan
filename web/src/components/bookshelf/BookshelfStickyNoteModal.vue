<!-- 显示固定尺寸的便利贴模态面板，按需读取正文并自动保存编辑。 -->
<template>
  <dialog ref="dialog" class="sticky-dialog" :style="panelBounds" :class="{ 'sticky-dialog--dark': uiStore.isDarkMode }"
    aria-labelledby="sticky-title" @cancel.prevent @keydown.stop @wheel.stop>
    <header class="sticky-header">
      <strong id="sticky-title">便利贴</strong>
      <button :disabled="!note || busy" @click="toggleMode">{{ editing ? '切换到阅读' : '切换到输入' }}</button>
      <span class="sticky-status" role="status">{{ status }}</span>
      <button :aria-pressed="fullscreen" :disabled="busy" @click="fullscreen = !fullscreen">{{ fullscreen ? '退出全屏' : '全屏' }}</button>
      <button class="sticky-danger" :disabled="!note || busy" @click="requestRemove">删除</button>
      <button class="sticky-close" aria-label="收起便利贴" title="收起便利贴" :disabled="busy" @click="close">×</button>
    </header>
    <div v-if="loadError" class="sticky-feedback" role="alert">
      <p>{{ loadError }}</p><button @click="load">重试</button>
    </div>
    <p v-else-if="!note" class="sticky-feedback" role="status">正在读取便利贴…</p>
    <template v-else>
      <textarea v-if="editing" ref="textarea" v-model="draft" class="sticky-input" aria-label="便利贴内容"
        placeholder="写下想法，支持 Markdown 和公式…" :maxlength="200000" :disabled="busy" @input="scheduleSave" />
      <div v-else class="sticky-reading" tabindex="0" aria-label="便利贴阅读内容">
        <AppMarkdownRenderer :content="draft" empty-text="暂无内容，切换到输入开始记录。" />
      </div>
      <div v-if="saveError" class="sticky-error" role="alert">{{ saveError }} <button :disabled="busy" @click="flush">重试保存</button></div>
    </template>
    <dialog ref="deleteDialog" class="sticky-delete-dialog" aria-labelledby="sticky-delete-title" aria-describedby="sticky-delete-description" @cancel.prevent="cancelRemove">
      <strong id="sticky-delete-title">删除便利贴？</strong>
      <p id="sticky-delete-description">这张便利贴已有内容，确定删除吗？</p>
      <div class="sticky-delete-actions">
        <button autofocus @click="cancelRemove">取消</button>
        <button class="sticky-danger" @click="confirmRemove">确认删除</button>
      </div>
    </dialog>
  </dialog>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useUiStore } from '../../app/store/ui'
import { deleteStickyNote, fetchStickyNote, saveStickyNote, type StickyNote, type StickyNoteSummary } from '../../app/api/bookshelf-sticky-notes'
import { getErrorMessage } from '../../app/utils/error'

const AppMarkdownRenderer = defineAsyncComponent(() => import('../AppMarkdownRenderer.vue'))
const props = defineProps<{ summary: StickyNoteSummary; container: HTMLDivElement | null; restore: (note: StickyNoteSummary) => void }>()
const emit = defineEmits<{
  close: []
  saved: [note: StickyNoteSummary]
  removed: [note: StickyNoteSummary]
}>()
const uiStore = useUiStore()
const message = useMessage()
const dialog = ref<HTMLDialogElement | null>(null)
const deleteDialog = ref<HTMLDialogElement | null>(null)
const fullscreen = ref(false)
const textarea = ref<HTMLTextAreaElement | null>(null)
const note = ref<StickyNote | null>(null)
const draft = ref('')
const editing = ref(false)
const busy = ref(false)
const status = ref('')
const loadError = ref('')
const saveError = ref('')
const bounds = ref<Record<string, string>>({})
const panelBounds = computed(() => fullscreen.value ? {
  left: '0', top: '0', width: '100vw', height: '100dvh',
  maxWidth: '100vw', maxHeight: '100dvh', margin: '0', borderRadius: '0',
} : bounds.value)
let resizeObserver: ResizeObserver | undefined
let savedContent = ''
let timer: ReturnType<typeof setTimeout> | undefined
let writing: Promise<boolean> | null = null
let disposed = false

onMounted(() => {
  const resize = () => {
    const rect = props.container?.getBoundingClientRect()
    if (!rect) return
    bounds.value = {
      left: `${rect.left + rect.width * 0.06}px`, top: `${rect.top + rect.height * 0.09}px`,
      width: `${rect.width * 0.88}px`, height: `${rect.height * 0.82}px`, margin: '0',
    }
  }
  resize()
  if (props.container) {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(props.container)
  }
  dialog.value?.showModal()
  void load()
})

async function load() {
  loadError.value = ''
  try {
    const loaded = await fetchStickyNote(props.summary)
    if (disposed) return
    note.value = loaded
    draft.value = savedContent = loaded.content
    editing.value = !loaded.content.trim()
    status.value = '已保存'
    await focusInput()
  } catch (error) {
    loadError.value = getErrorMessage(error, '读取便利贴失败。')
  }
}

async function focusInput() {
  await nextTick()
  if (editing.value) textarea.value?.focus()
}

function toggleMode() {
  editing.value = !editing.value
  void focusInput()
  void flush()
}

function scheduleSave() {
  clearTimeout(timer)
  status.value = '未保存'
  timer = setTimeout(() => { void flush() }, 700)
}

// 串行保存，旧请求完成后不会覆盖编辑框里的新内容。
async function flush(): Promise<boolean> {
  clearTimeout(timer)
  while (writing) {
    if (!await writing) return false
  }
  if (!note.value || draft.value === savedContent) return true
  const snapshot = { ...note.value, content: draft.value }
  status.value = '保存中…'
  saveError.value = ''
  const task = saveStickyNote(snapshot).then((saved) => {
    savedContent = snapshot.content
    note.value = saved
    status.value = draft.value === savedContent ? '已保存' : '未保存'
    if (!disposed) emit('saved', saved)
    return true
  }).catch((error) => {
    status.value = '保存失败'
    saveError.value = getErrorMessage(error, '保存失败，内容仍保留在输入框中。')
    return false
  })
  writing = task
  const success = await task
  if (writing === task) writing = null
  return success
}

async function close() {
  busy.value = true
  if (await flush()) {
    dialog.value?.close()
    emit('close')
  }
  busy.value = false
}

function requestRemove() {
  if (!note.value || busy.value) return
  if (draft.value.trim()) deleteDialog.value?.showModal()
  else return remove()
}

function cancelRemove() {
  deleteDialog.value?.close()
}

function confirmRemove() {
  deleteDialog.value?.close()
  return remove()
}

async function remove() {
  if (!note.value) return
  busy.value = true
  if (!await flush()) { busy.value = false; return }
  const snapshot = { ...note.value, content: draft.value }
  try {
    await deleteStickyNote(snapshot)
    emit('removed', snapshot)
    dialog.value?.close()
    emit('close')
    let restoring = false
    const notice = message.info(() => h('span', ['便利贴已删除。 ', h('button', {
      onClick: async () => {
        if (restoring) return
        restoring = true
        try {
          const restored = await saveStickyNote(snapshot)
          props.restore(restored)
          notice.destroy()
          message.success('便利贴已恢复。')
        } catch (error) {
          message.error(getErrorMessage(error, '恢复便利贴失败。'))
        } finally { restoring = false }
      },
    }, '撤销')]), { duration: 8000 })
  } catch (error) {
    saveError.value = getErrorMessage(error, '删除便利贴失败。')
  } finally { busy.value = false }
}

onBeforeUnmount(() => {
  disposed = true
  resizeObserver?.disconnect()
  clearTimeout(timer)
  void flush()
  deleteDialog.value?.close()
  dialog.value?.close()
})
</script>

<style scoped>
.sticky-dialog {
  --upan-strong-text: #000;
  --upan-soft-text: #555;
  --sticky-danger: #b42318;
  color-scheme: light;
  position: fixed;
  box-sizing: border-box;
  inset: 0;
  width: 88vw;
  height: 66vh;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 48px);
  margin: auto;
  padding: 0;
  border: 1px solid #888;
  border-radius: 4px;
  background: #fff;
  color: #000;
  overflow: hidden;
}
.sticky-dialog[open] { display: flex; flex-direction: column; }
.sticky-dialog::backdrop { background: rgb(0 0 0 / 28%); }
.sticky-dialog--dark {
  --upan-strong-text: #fff;
  --upan-soft-text: #bbb;
  --sticky-danger: #ff8a80;
  color-scheme: dark;
  background: #000;
  color: #fff;
}
.sticky-header {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
  padding: 12px 20px;
  border-bottom: 1px solid #888;
}
.sticky-header strong { font-size: 16px; }
.sticky-status { margin-right: auto; color: var(--upan-soft-text); font-size: 13px; }
button {
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid #888;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:hover { background: rgb(128 128 128 / 18%); }
.sticky-danger { color: var(--sticky-danger); border-color: var(--sticky-danger); }
.sticky-danger:hover { background: color-mix(in srgb, var(--sticky-danger) 12%, transparent); }
.sticky-delete-dialog {
  box-sizing: border-box;
  width: min(400px, calc(100vw - 32px));
  padding: 24px;
  border: 1px solid #888;
  border-radius: 4px;
  background: inherit;
  color: inherit;
}
.sticky-delete-dialog::backdrop { background: rgb(0 0 0 / 40%); }
.sticky-delete-dialog p { margin: 12px 0 24px; }
.sticky-delete-actions { display: flex; justify-content: flex-end; gap: 12px; }
button:disabled { opacity: 0.5; cursor: default; }
button:focus-visible, .sticky-input:focus-visible, .sticky-reading:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
.sticky-close { width: 36px; font-size: 24px; line-height: 1; }
.sticky-input, .sticky-reading {
  flex: 1;
  min-height: 0;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 24px 32px;
  overflow: auto;
  overscroll-behavior: contain;
  color: inherit;
  background: transparent;
}
.sticky-input { border: 0; resize: none; font: inherit; font-size: 16px; line-height: 1.8; }
.sticky-reading { overflow-wrap: anywhere; }
.sticky-reading :deep(.markdown-shell) { max-width: 100%; }
.sticky-feedback { padding: 24px 32px; }
.sticky-error { padding: 8px 20px; border-top: 1px solid #888; flex-shrink: 0; }
@media (max-width: 600px) {
  .sticky-dialog { width: calc(100vw - 24px); height: 80vh; }
  .sticky-header { gap: 8px; padding: 8px; flex-wrap: wrap; }
  .sticky-status { flex: 1; }
  .sticky-input, .sticky-reading { padding: 16px; }
}
</style>
