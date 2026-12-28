<!-- 预览、导入和导出项目或普通会话中的工作文件。 -->
<template>
  <div v-if="!result || items.length" class="files" :class="{ delivery: result }">
    <template v-if="!result">
    <div v-if="folder" class="location">
      <n-button size="small" @click="$emit('open-folder')">打开文件夹</n-button>
      <p>{{ folder }}</p>
      <small>直接读写本地文件。列表最多显示 200 个支持的文件，隐藏路径和链接不在范围内。</small>
    </div>
    <p v-else class="note">文件保存在应用内。点击下载图标导出到电脑。</p>
    <div class="tools">
      <span>{{ files.length }} 个文件 · {{ formatSize(total) }}</span>
      <n-button size="small" :loading="uploading" @click="picker?.click()">导入文件</n-button>
      <input ref="picker" hidden type="file" multiple accept=".txt,.csv,.md,.pdf,.png,.jpg,.jpeg,.webp,.json,.py,.tex,.tsv,.yaml,.log,.js,.ts,.css,.html,.xml,.yml,.vue,.tsx,.jsx,.rs,.go,.java,.c,.cpp,.h,.sql,.toml" @change="upload">
    </div>
    <form class="search" @submit.prevent="search(0)">
      <n-input v-model:value="keyword" clearable placeholder="搜索文件内容" size="small" @clear="hits = []; next = undefined" />
      <n-button size="small" attr-type="submit" :loading="searching" :disabled="!keyword.trim()">全文检索</n-button>
    </form>
    <template v-if="keyword.trim() && searched === keyword">
      <p v-if="!hits.length && !searching" class="note">没有匹配的内容</p>
      <button v-for="hit in hits" :key="hit.path + ':' + hit.line" class="hit" @click="open({ path:hit.path, media:'text/plain' })">
        <b>{{ hit.path }} · 第 {{ hit.line }} 行</b><span>{{ hit.text }}</span>
      </button>
      <n-button v-if="next !== undefined" size="small" :loading="searching" @click="search(next)">更多结果</n-button>
    </template>
    <p v-if="!files.length" class="note">这里还没有可用文件。文本限 1 MB，图片或 PDF 限 10 MB。</p>
    </template>
    <div v-for="file in items" :key="scope + file.path" class="entry">
      <button class="name" :title="file.path" @click="open(file)">
        <DocumentTextOutline /><span>{{ file.path }}</span>
      </button>
      <small v-if="!result">{{ formatSize(file.size) }}</small>
      <button v-if="result" title="预览文件" @click="open(file)">预览</button>
      <FileHistory v-if="file.media === 'text/plain'" :path="file.path" :scope="scope" @restored="refresh" />
      <button v-if="folder" title="定位文件" @click="locate(file.path)"><FolderOpenOutline /></button>
      <button title="导出文件" @click="open(file, true)"><DownloadOutline /></button>
      <button v-if="!folder && !result" title="删除文件" @click="remove(file)"><TrashOutline /></button>
    </div>
    <n-modal :show="!!preview" preset="card" :title="preview?.path" style="width:min(760px,92vw)" @update:show="closePreview">
      <template v-if="preview">
        <pre v-if="preview.text !== undefined">{{ preview.text }}</pre>
        <img v-else-if="preview.media.startsWith('image/')" :src="preview.url" :alt="preview.path">
        <iframe v-else :src="preview.url" title="PDF 预览" />
        <n-button @click="download(preview.url, preview.path)">导出文件</n-button>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NButton, NInput, NModal, useDialog, useMessage } from 'naive-ui'
import { DocumentTextOutline, DownloadOutline, FolderOpenOutline, TrashOutline } from '@vicons/ionicons5'
import type { UIMessage } from 'ai'
import FileHistory from './FileHistory.vue'
import { apiClient } from '../../app/api/client'
import { getErrorMessage } from '../../app/utils/error'

type Entry = { path: string; size: number; revision: string; media: string }
defineEmits<{ 'open-folder': [] }>()
const props = defineProps<{ scope: string; refresh?: number; folder: string; result?: UIMessage }>()
const files = ref<Entry[]>([])
const items = computed(() => {
  if (!props.result) return files.value
  const saved = new Map<string, Entry>()
  for (const part of props.result.parts) {
    if ((part.type !== 'tool-write_file' && part.type !== 'tool-edit_file') || part.state !== 'output-available') continue
    const file = part.output as { path:string; size:number; scope:string }
    if (file?.scope === props.scope) saved.set(file.path, { ...file, media:'text/plain', revision:'' })
  }
  return Array.from(saved.values())
})
const keyword = ref('')
const searched = ref('')
const searching = ref(false)
const hits = ref<{ path:string; text:string; line:number }[]>([])
const next = ref<number>()
async function search(offset: number) {
  if (!keyword.value.trim() || searching.value) return
  searching.value = true
  const query = keyword.value
  try {
    const { data } = await apiClient.get(endpoint.value + '/search', { params:{ query, offset } })
    searched.value = query
    hits.value = offset ? [...hits.value, ...data.matches] : data.matches
    next.value = data.nextOffset
  } catch (error) { message.error(getErrorMessage(error, '检索失败')) }
  finally { searching.value = false }
}
async function locate(path: string) {
  try { await window.upanDesktop?.locateProjectFile(props.scope.slice(8), path) }
  catch { message.error('文件已移动或无法定位。') }
}
const picker = ref<HTMLInputElement>()
const uploading = ref(false)
const preview = ref<{ url: string; path: string; text?: string; media: string }>()
const total = computed(() => files.value.reduce((n, file) => n + file.size, 0))
const endpoint = computed(() => '/uagent/files/' + props.scope)
const dialog = useDialog()
const message = useMessage()
function formatSize(bytes: number) {
  return bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB'
}
async function refresh() {
  if (props.result) return
  searched.value = ''
  const url = endpoint.value
  try {
    const { data } = await apiClient.get<Entry[]>(url)
    if (url === endpoint.value) files.value = data
  } catch (error) { message.error(getErrorMessage(error, '读取文件失败')) }
}
watch(() => [props.scope, props.refresh], () => { void refresh() }, { immediate: true })
async function upload() {
  const url = endpoint.value
  const selected = Array.from(picker.value?.files ?? [])
  uploading.value = true
  try {
    for (const file of selected) {
      const body = new FormData()
      body.append('file', file)
      await apiClient.post(url, body)
    }
  } catch (error) { message.error(getErrorMessage(error, '导入失败')) }
  finally {
    uploading.value = false
    if (picker.value) picker.value.value = ''
    await refresh()
  }
}
function closePreview() {
  if (preview.value) URL.revokeObjectURL(preview.value.url)
  preview.value = undefined
}
onBeforeUnmount(closePreview)
function download(url: string, path: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = path.split('/').pop()!
  link.click()
}
async function open(file: Pick<Entry, 'path' | 'media'>, save = false) {
  try {
    const { data } = await apiClient.get<Blob>(endpoint.value + '/content', { params: { path: file.path }, responseType: 'blob' })
    const url = URL.createObjectURL(data)
    if (save) {
      download(url, file.path)
      window.setTimeout(() => URL.revokeObjectURL(url), 2500)
      return
    }
    closePreview()
    preview.value = { ...file, url, ...(file.media === 'text/plain' ? { text: await data.text() } : {}) }
  } catch { message.error('文件读取失败，请刷新后重试。') }
}
function remove(file: Entry) {
  const url = endpoint.value
  dialog.warning({
    title: '删除工作文件', content: '将永久删除「' + file.path + '」的工作副本。', positiveText: '删除', negativeText: '取消',
    onPositiveClick: async () => {
      try { await apiClient.delete(url, { params: { path: file.path, revision: file.revision } }) }
      catch (error) { message.error(getErrorMessage(error, '删除失败')) }
      await refresh()
    },
  })
}
</script>

<style scoped>
.delivery { margin:12px 0; border:1px solid color-mix(in srgb,currentColor 12%,transparent); border-radius:14px; padding:0 9px; max-width:520px }
.delivery .entry:first-child { border-top:0 }
.delivery .entry button { font-size:13px }
.search { display:flex; gap:6px; margin:6px 0 12px }
.hit { text-align:left; width:100%; display:grid; overflow-wrap:anywhere; font-size:12px; margin:3px 0 }
.hit span { color:var(--upan-muted-text) }
.location { overflow-wrap:anywhere; margin-bottom:16px }
.location p { margin:8px 0 }
.location small { color:var(--upan-muted-text) }
.tools,.entry,.name,button { display:flex; align-items:center; gap:8px }
.tools,.note,small { color:var(--upan-muted-text); font-size:12px }
.tools { justify-content:space-between; padding-bottom:10px }
.note { line-height:1.8 }
.entry { border-top:1px solid color-mix(in srgb,currentColor 10%,transparent); padding:9px 0 }
button { background:none; border:0; padding:5px; cursor:pointer; color:inherit; border-radius:6px }
button:hover { background:color-mix(in srgb,currentColor 7%,transparent) }
svg { width:17px; flex:none }
.name { min-width:0; flex:1; font:inherit }
.name span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
pre { white-space:pre-wrap; overflow-wrap:anywhere; overflow:auto; max-height:60vh }
img,iframe { display:block; max-width:100%; max-height:60vh; border:0; margin-bottom:14px }
iframe { width:100%; height:60vh }
</style>
