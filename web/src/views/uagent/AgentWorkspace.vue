<!-- UAgent 工作区，管理项目、侧边栏、文件、审批与运行状态。 -->
<template>
  <div class="desk" :class="{ collapsed }">
    <button v-if="!collapsed" class="veil" aria-label="关闭侧栏" @click="collapsed = true" />
    <aside v-if="!collapsed">
      <div class="brand">
        <button title="返回工作台" @click="emit('back')">
          <svg class="mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M3 6 13 10V28L3 23Z" fill="currentColor"/>
            <path d="M16 10 29 4V21L16 28Z" fill="currentColor" opacity=".56"/>
            <path d="M16 10V4L24 1V6Z" fill="currentColor"/>
          </svg>UAgent
        </button>
        <button class="icon" title="收起侧栏" @click="collapsed = true"><MenuOutline /></button>
      </div>
      <nav>
        <button @click="create('')"><CreateOutline />新建会话</button>
        <button v-if="!searching" aria-label="搜索会话" @click="startSearch"><SearchOutline />搜索会话<kbd>Ctrl K</kbd></button>
        <div v-else class="search">
          <SearchOutline /><input ref="search" v-model="query" placeholder="搜索项目与会话" @keydown.esc="stopSearch">
          <button class="icon" title="关闭搜索" @click="stopSearch"><CloseOutline /></button>
        </div>
        <button @click="emit('tasks')"><TimeOutline />定时任务</button>
      </nav>
      <div class="tree">
        <div class="heading">项目<button class="icon" title="新建项目" aria-label="新建项目" @click="editProject()"><AddOutline /></button></div>
        <button v-if="!projects.length && !query" class="row" @click="editProject()"><FolderOpenOutline />创建第一个项目</button>
        <template v-for="section in sections" :key="section.name">
          <div v-if="section.project" class="row project" :class="{ active: home === section.project.id }">
            <button class="icon" :aria-label="expanded(section.project.id) ? '收起项目' : '展开项目'" @click="toggle(section.project.id)">
              <ChevronDownOutline v-if="expanded(section.project.id)" /><ChevronForwardOutline v-else />
            </button>
            <button class="stretch" @click="openProject(section.project.id)"><FolderOutline /><span>{{ section.project.name }}</span></button>
            <button class="icon" title="新建项目会话" @click="create(section.project.id)"><AddOutline /></button>
          </div>
          <div v-else class="heading">{{ section.name }}</div>
          <template v-if="!section.project || expanded(section.project.id)">
            <div v-for="session in section.sessions" :key="session.id" class="row thread"
              :class="{ active: !home && session.id === store.currentSessionId, nested: section.project }"
              @contextmenu.prevent="emit('menu', $event, session.id)">
              <button class="stretch" :title="session.title" @click="select(session.id)">
                <span>{{ session.title }}</span>
                <i v-if="session.lastRunStatus === 'running'" title="运行中" />
                <small v-else-if="session.lastRunStatus === 'failed'">失败</small>
              </button>
              <button class="icon more" title="会话选项" @click.stop="emit('menu', $event, session.id)"><EllipsisHorizontal /></button>
            </div>
          </template>
        </template>
        <p v-if="query && !sections.length">没有匹配的项目或会话</p>
      </div>
      <footer>
        <button @click="emit('settings')"><SettingsOutline />设置</button>
        <button title="返回工作台" @click="emit('back')"><ArrowBackOutline />工作台</button>
      </footer>
    </aside>
    <main>
      <header>
        <button v-if="collapsed" class="icon" title="展开侧栏" @click="collapsed = false"><MenuOutline /></button>
        <button v-if="project" class="crumb" @click="openProject(project.id)">{{ project.name }}</button>
        <span v-if="project && !home" class="slash">/</span>
        <strong v-if="!home">{{ store.currentSession?.title || '新会话' }}</strong>
        <div class="actions">
          <button v-if="scope" title="工作文件与沙箱任务" @click="filesOpen = true"><FolderOpenOutline /><span>工作文件</span><i v-if="jobs.some(j => j.running)" /></button>
          <slot name="theme" />
          <button class="icon" title="UAgent 设置" @click="emit('settings')"><SettingsOutline /></button>
        </div>
      </header>
      <div v-if="project && home" class="overview">
        <div class="overview-inner">
          <div class="project-title"><FolderOpenOutline /><h1>{{ project.name }}</h1>
            <button title="项目设置" @click="editProject(project)"><OptionsOutline />项目设置</button>
          </div>
          <button v-if="project.folder" class="folder-path" title="打开文件夹" @click="openFolder"><FolderOpenOutline />{{ project.folder }}</button>
          <p>{{ project.instructions || '这个项目中的会话共享资料、指令和项目记忆。' }}</p>
          <form class="prompt" @submit.prevent="create(project.id, prompt)">
            <textarea v-model="prompt" rows="2" placeholder="在项目中开始新任务…" @keydown.ctrl.enter.prevent="create(project.id, prompt)" />
            <div class="prompt-row"><button type="button" @click="filesOpen = true"><DocumentsOutline />项目文件</button>
              <slot name="project-controls" />
              <button class="primary" :disabled="creating"><ArrowUpOutline v-if="prompt.trim()" /><AddOutline v-else />{{ prompt.trim() ? '发送' : '新建会话' }}</button></div>
          </form>
          <div class="tabs">
            <button v-for="label in ['会话', '文件', '项目记忆']" :key="label" :class="{ chosen: tab === label }" @click="tab = label">{{ label }}</button>
          </div>
          <template v-if="tab === '会话'">
            <button v-for="s in projectSessions" :key="s.id" class="recent" @click="select(s.id)" @contextmenu.prevent="emit('menu', $event, s.id)">
              <ChatbubbleOutline /><span>{{ s.title }}</span><small>{{ formatDateTime(s.lastMessageAt) }}</small>
            </button>
            <p v-if="!projectSessions.length">还没有会话。可以从上方开始，或从侧栏将已有会话移入。</p>
          </template>
          <WorkspaceFiles v-else-if="tab === '文件'" :key="scope" :scope="scope" :refresh="refresh" :folder="project.folder" @open-folder="openFolder" />
          <div v-else><p class="memory">{{ project.memory || '还没有项目记忆。你可以保存长期目标、学习偏好和已确认的结论。' }}</p>
            <button class="row" @click="editProject(project)"><CreateOutline />编辑记忆</button></div>
        </div>
      </div>
      <div v-else class="chat"><slot /></div>
    </main>
    <n-modal v-model:show="editing" preset="card" :title="draft.id ? '项目设置' : '创建项目'" style="width:min(540px,94vw);border-radius:22px">
      <form class="editor" @submit.prevent="save">
        <label>项目名称<n-input v-model:value="draft.name" size="large" placeholder="例如，高等数学复习" :maxlength="80" autofocus>
          <template #prefix><FolderOutline style="width:18px;margin-right:8px" /></template>
        </n-input></label>
        <section v-if="!draft.id" class="source">
          <strong>源文件夹 <small>可选</small></strong>
          <div class="folder-choice">
            <template v-if="draft.folder">
              <b><FolderOpenOutline />{{ draft.folder }}</b>
              <small>支持的文件可发给模型，生成的文件直接保存到这里。删除项目会保留整个文件夹。</small>
              <div><button type="button" @click="chooseFolder">更换</button>
                <button type="button" @click="draft.folder = ''; folderTicket = undefined">移除</button></div>
            </template>
            <template v-else>
              <b>在此电脑上添加文件夹</b>
              <button type="button" @click="chooseFolder"><FolderOpenOutline />添加</button>
              <small>留空时文件保存在应用内，随项目一起删除。</small>
            </template>
          </div>
        </section>
        <template v-else>
        <small>存储位置 · {{ draft.folder || '应用内工作文件' }}</small>
        <label>项目指令<n-input v-model:value="draft.instructions" type="textarea" :maxlength="6000" :rows="3" placeholder="告诉 UAgent 这个项目的目标和回答要求" /></label>
        <label>项目记忆<n-input v-model:value="draft.memory" type="textarea" :maxlength="4000" :rows="3" placeholder="仅在项目内共享，每次对话将发给所选模型" /></label>
        <label>工具权限<n-select v-model:value="draft.mode" :options="modes" /></label>
        <label v-if="draft.mode !== 'read'" class="external"><n-switch v-model:value="draft.external" />启用网页工具并连接已信任的 MCP 服务</label>
        <small v-if="draft.external && draft.mode !== 'read'">外部服务在沙箱外运行，连接时可能启动本地程序。调用前仍需确认。</small>
        </template>
        <div class="form-actions">
          <n-button v-if="draft.id" quaternary type="error" @click="remove">删除项目</n-button>
          <n-button v-if="draft.id" style="margin-left:auto" @click="editing = false">取消</n-button>
          <button type="submit" class="save-project" :disabled="saving || !draft.name.trim()">{{ draft.id ? '保存' : '创建项目' }}</button>
        </div>
      </form>
    </n-modal>
    <n-modal v-model:show="moving" preset="card" title="移动会话" style="width:min(405px,92vw)">
      <p>会话历史会一起移动，项目内可检索用户问题。文件留在原处，移回普通会话后可再次访问原来的私人文件。</p>
      <button v-for="p in [{ name: '普通会话', id: '' }, ...projects]" :key="p.id" class="row" :disabled="moveTarget?.projectId === p.id" @click="move(p.id)">
        <FolderOutline />{{ p.name }}
      </button>
    </n-modal>
    <n-drawer v-model:show="filesOpen" width="min(420px, 94vw)" @after-leave="refresh++">
      <n-drawer-content :title="project ? '项目文件' : '会话文件'" closable>
        <WorkspaceFiles v-if="scope" :key="scope" :scope="scope" :refresh="refresh" :folder="project?.folder || ''" @open-folder="openFolder" />
        <section v-if="grants.length" class="sandbox">
          <h3><ShieldCheckmarkOutline />外部读取授权</h3>
          <div v-for="grant in grants" :key="grant.id" class="decision">
            <div>{{ grant.target }}<small>{{ grant.trusted ? (project ? '长期 · 整个项目' : '长期 · 当前会话') : '当前会话 · 退出应用失效' }}</small></div>
            <n-button size="tiny" @click="revoke(grant.id)">撤销</n-button>
          </div>
        </section>
        <div class="sandbox">
          <h3><ShieldCheckmarkOutline />执行环境</h3>
          <p v-if="mode === 'read'">当前只读，代码执行已关闭。</p>
          <p v-else>{{ sandbox.supported ? (sandbox.python ? 'Python · Windows CMD' : 'Windows CMD') + ' · 断网只读 · 每次确认 · 30 秒' : '本机隔离环境不可用，代码执行已关闭。' }}</p>
          <p>{{ modes.find(m => m.value === mode)?.label }}</p>
          <div v-for="job in jobs" :key="job.id">
            <button v-if="job.running" class="row" @click="stop(job)">停止运行中的任务</button>
            <details v-else><summary>任务输出 · {{ job.result?.error ? '失败' : job.result?.cancelled ? '已停止' : job.result?.timedOut ? '超时' : '退出码 ' + job.result?.exitCode }}</summary><pre>{{ job.result?.error || job.result?.output }}</pre></details>
          </div>
        </div>
        <section v-if="!home && approvals.length" class="sandbox">
          <h3><TimeOutline />最近授权</h3>
          <div v-for="(item, index) in approvals" :key="index" class="decision">
            <div>{{ item.title }}<small>{{ formatDateTime(item.time) }}</small></div>
            <span>{{ item.allowed ? '已允许' : '未授权' }}</span>
          </div>
        </section>
      </n-drawer-content>
    </n-drawer>
    <n-modal :show="!!request" :mask-closable="false" :close-on-esc="false" :closable="false" preset="card" :title="request?.title" style="width:min(610px,94vw)">
      <template v-if="request">
        <small>{{ store.sessions.find(s => s.id === request?.sessionId)?.title }} · 5 分钟内有效</small>
        <FileChanges v-if="request.before !== undefined" :before="request.before" :after="request.detail" />
        <div v-else class="review"><pre>{{ request.detail || '（空内容）' }}</pre></div>
        <template v-if="request.pathGrant">
          <n-select v-model:value="duration" :options="grantChoices" />
          <p v-if="duration === 'trusted'">后续请求可直接把此范围内的文件名和内容发送给所选模型。重启后仍有效，可在「工作文件」中撤销。</p>
        </template>
        <n-input v-if="request.kind === 'question'" v-model:value="answer" type="textarea" placeholder="输入回复，继续当前任务" :maxlength="4000" />
        <div class="form-actions">
          <n-button @click="reply(null)">{{ request.kind === 'question' ? '跳过' : '拒绝' }}</n-button>
          <n-button type="primary" :loading="replying" :disabled="request.kind === 'question' && !answer.trim()" @click="reply(request.kind === 'question' ? answer : request.pathGrant ? duration : 'yes')">{{ request.kind === 'question' ? '回复并继续' : request.pathGrant ? grantChoices.find(item => item.value === duration)?.button : '允许一次' }}</n-button>
        </div>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NButton, NDrawer, NDrawerContent, NInput, NModal, NSelect, NSwitch, useDialog, useMessage } from 'naive-ui'
import {
  AddOutline, ArrowBackOutline, ArrowUpOutline, ChatbubbleOutline, ChevronDownOutline, ChevronForwardOutline, CloseOutline,
  CreateOutline, DocumentsOutline, EllipsisHorizontal, FolderOpenOutline, FolderOutline, MenuOutline,
  OptionsOutline, SearchOutline, SettingsOutline, ShieldCheckmarkOutline, TimeOutline,
} from '@vicons/ionicons5'
import { apiClient } from '../../app/api/client'
import { useUAgentStore } from '../../app/store/uagent'
import { formatDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import type { UAgentSessionRecord as Session } from '../../app/api/uagent'
import WorkspaceFiles from './WorkspaceFiles.vue'
import FileChanges from './FileChanges.vue'

type Project = { id: string; name: string; instructions: string; memory: string; mode: string; external: boolean; folder: string }
type Interaction = { id: string; sessionId: string; kind: string; title: string; detail: string; before?: string; pathGrant?: boolean }
type Job = { id: string; sessionId: string; running: boolean; result?: { output?: string; error?: string; exitCode?: number; cancelled?: boolean; timedOut?: boolean } }
const emit = defineEmits<{ tasks: []; settings: []; back: []; select: [id: string]; menu: [event: MouseEvent, id: string]; send: [request: Promise<void>] }>()
const store = useUAgentStore()
const message = useMessage()
const dialog = useDialog()
const narrow = window.matchMedia('(max-width: 800px)')
const collapsed = ref(narrow.matches)
const projects = ref<Project[]>([])
const sandbox = ref({ supported: false, python: false })
const opened = ref<string[]>([])
const searching = ref(false)
const search = ref<HTMLInputElement>()
const query = ref('')
const home = ref('')
const tab = ref('会话')
const prompt = ref('')
const project = computed(() => projects.value.find(p => p.id === (home.value || store.currentSession?.projectId)))
const projectSessions = computed(() => store.sessions.filter(s => s.projectId === home.value))
const scope = computed(() => project.value ? 'project/' + project.value.id : store.currentSessionId ? 'session/' + store.currentSessionId : '')
const filesOpen = ref(false)
const moving = ref(false)
const moveTarget = ref<Session>()
const editing = ref(false)
const saving = ref(false)
const creating = ref(false)
const draft = ref<Project>(blank())
const folderTicket = ref<string>()
const mode = computed(() => project.value?.mode ?? store.currentSession?.approvalMode ?? 'review')
const changingMode = ref(false)
async function setMode(value: string) {
  if (!scope.value || changingMode.value || value === mode.value) return
  changingMode.value = true
  try {
    const target = project.value
    await apiClient.put('/uagent/approval/' + scope.value, { mode: value })
    if (target) await reload()
    else await store.refreshSessions()
  } catch (error) { message.error(getErrorMessage(error, '切换审批失败')) }
  finally { changingMode.value = false }
}
const modes = [
  { value: 'read', label: '只读 · 禁止写入和执行' },
  { value: 'review', label: '逐次确认文件修改与代码执行' },
  { value: 'auto', label: '帮我批准 · 覆盖本地文件和执行仍需确认' },
]
function blank(): Project {
  return { id: '', name: '', instructions: '', memory: '', mode: 'review', external: false, folder: '' }
}
const sections = computed(() => {
  const result: { name: string; project?: Project; sessions: Session[] }[] = []
  const keyword = query.value.trim().toLowerCase()
  const match = (s: string) => s.toLowerCase().includes(keyword)
  for (const p of projects.value) {
    const sessions = store.sessions.filter(s => s.projectId === p.id && (match(s.title) || match(p.name)))
    if (match(p.name) || sessions.length) result.push({ name: p.id, project: p, sessions })
  }
  const today = new Date().setHours(0, 0, 0, 0)
  const groups = new Map<string, Session[]>()
  for (const s of store.sessions) {
    if (s.projectId || !match(s.title)) continue
    const date = new Date(s.lastMessageAt).getTime()
    const label = date >= today ? '今天' : date >= today - 86400000 ? '昨天' : date >= today - 6 * 86400000 ? '最近 7 天' : '更早'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(s)
  }
  for (const [name, sessions] of groups) result.push({ name, sessions })
  return result
})
function toggle(id: string) {
  opened.value = opened.value.includes(id) ? opened.value.filter(i => i !== id) : [...opened.value, id]
}
function expanded(id: string) { return !!query.value || opened.value.includes(id) }
function expand(id: string) { if (id && !opened.value.includes(id)) opened.value.push(id) }
watch(() => store.currentSession?.projectId, id => expand(id || ''), { immediate: true })
async function startSearch() {
  collapsed.value = false
  searching.value = true
  await nextTick()
  search.value?.focus()
}
function stopSearch() { searching.value = false; query.value = '' }
function shortcut(event: KeyboardEvent) {
  if (event.ctrlKey && event.key.toLowerCase() === 'k') { event.preventDefault(); void startSearch() }
}
function resize() { collapsed.value = narrow.matches }
const drafts = new Map<string, string>()
function navigate(id: string) {
  if (home.value) drafts.set(home.value, prompt.value)
  prompt.value = drafts.get(id) ?? ''
  home.value = id
  if (narrow.matches) collapsed.value = true
  stopSearch()
}
function openProject(id: string) {
  navigate(id)
  tab.value = '会话'
  expand(id)
}
function select(id: string) {
  if (creating.value) return
  navigate('')
  emit('select', id)
}
async function create(id: string, content = '') {
  if (creating.value) return
  if (content.trim() && store.runtimeError) return message.warning(store.runtimeError)
  creating.value = true
  try {
    const session = await store.createSessionAndSelect(id)
    if (session.id !== store.currentSessionId) return
    if (content.trim()) prompt.value = ''
    navigate('')
    expand(id)
    await nextTick()
    if (content.trim() && store.currentChat?.id === session.id) emit('send', store.currentChat.sendMessage({ text: content.trim() }))
  } catch (error) { message.error(getErrorMessage(error, '创建会话失败')) }
  finally { creating.value = false }
}
async function reload() {
  try {
    const { data } = await apiClient.get('/uagent/projects')
    projects.value = data.projects
    sandbox.value = data.sandbox
  } catch (error) { message.error(getErrorMessage(error, '加载项目失败')) }
}
function editProject(item?: Project) {
  folderTicket.value = undefined
  draft.value = item ? { ...item } : blank()
  editing.value = true
}
async function chooseFolder() {
  try {
    if (!window.upanDesktop) return message.warning('请使用桌面端选择文件夹。')
    const choice = await window.upanDesktop.chooseProjectFolder()
    if (!choice) return
    if (!draft.value.name.trim() || draft.value.name === draft.value.folder.split(/[\\/]/).pop()) draft.value.name = choice.name.slice(0, 80)
    draft.value.folder = choice.path
    folderTicket.value = choice.ticket
  } catch (error) { message.error(getErrorMessage(error, '无法选择文件夹')) }
}
async function openFolder() {
  if (!project.value?.folder) return
  try { await window.upanDesktop?.openProjectFolder(project.value.id) }
  catch (error) { message.error(getErrorMessage(error, '无法打开文件夹')) }
}
async function save() {
  if (!draft.value.name.trim() || saving.value) return
  saving.value = true
  try {
    const { id, folder: _folder, ...data } = draft.value
    const saved = id ? await apiClient.put('/uagent/projects/' + id, data) : await apiClient.post('/uagent/projects', { ...data, folderTicket: folderTicket.value })
    editing.value = false
    await reload()
    if (!id) openProject(saved.data.id)
  } catch (error) { message.error(getErrorMessage(error, '保存失败')) }
  finally { saving.value = false }
}
function remove() {
  const id = draft.value.id
  dialog.warning({
    title: '删除项目', positiveText: '删除项目', negativeText: '取消',
    content: draft.value.folder ? '项目指令和记忆将删除，会话会移到普通会话。本地文件夹及其中的所有文件将保留。' : '项目指令、记忆和应用内项目文件将永久删除，已有会话会移到普通会话。',
    onPositiveClick: async () => {
      try {
        await apiClient.delete('/uagent/projects/' + id)
        editing.value = false
        navigate('')
        await Promise.all([reload(), store.refreshSessions()])
      } catch (error) { message.error(getErrorMessage(error, '删除项目失败')) }
    },
  })
}
function moveSession(session: Session) { moveTarget.value = session; moving.value = true }
async function move(id: string) {
  try {
    await apiClient.put('/uagent/sessions/' + moveTarget.value!.id + '/project', { projectId: id })
    moving.value = false
    await store.refreshSessions()
    expand(id)
  } catch (error) { message.error(getErrorMessage(error, '移动失败')) }
}
const request = ref<Interaction>()
const duration = ref('yes')
const grantChoices = computed(() => [
  { value:'yes', label:'仅本轮 · 任务完成后失效', button:'允许本轮读取' },
  { value:'session', label:'当前会话 · 退出应用失效', button:'允许当前会话读取' },
  { value:'trusted', label:store.sessions.find(s => s.id === request.value?.sessionId)?.projectId ? '长期信任 · 此项目的全部会话' : '长期信任 · 仅此普通会话', button:'确认长期信任' },
])
watch(() => request.value?.id, () => { duration.value = 'yes' })
const answer = ref('')
const replying = ref(false)
const activity = ref<Job[]>([])
const jobs = computed(() => activity.value.filter(job => job.sessionId === store.currentSessionId && !home.value))
const refresh = ref(0)
const grants = ref<{ id:string; target:string; trusted:boolean }[]>([])
const grantUrl = computed(() => '/uagent/files/' + (home.value ? scope.value : 'session/' + store.currentSessionId) + '/grants')
watch([filesOpen, grantUrl, refresh], async () => {
  grants.value = []
  if (!filesOpen.value || !scope.value) return
  const url = grantUrl.value
  try {
    const { data } = await apiClient.get(url)
    if (url === grantUrl.value) grants.value = data
  } catch (error) { message.error(getErrorMessage(error, '读取授权失败')) }
})
async function revoke(id: string) {
  try {
    await apiClient.delete(grantUrl.value + '/' + id)
    refresh.value++
  } catch (error) { message.error(getErrorMessage(error, '撤销失败')) }
}
const approvals = ref<{ time: string; title: string; allowed: boolean }[]>([])
watch([filesOpen, () => store.currentSessionId, refresh], async () => {
  approvals.value = []
  if (!filesOpen.value || home.value) return
  const id = store.currentSessionId
  try {
    const { data } = await apiClient.get('/uagent/sessions/' + id + '/approvals')
    if (store.currentSessionId === id) approvals.value = data
  } catch (error) { message.error(getErrorMessage(error, '加载授权记录失败')) }
})
const active = computed(() => store.sessions.some(s => s.lastRunStatus === 'running') || activity.value.some(job => job.running))
let timer: number
let disposed = false
let polling = false
async function poll() {
  if (polling) return
  polling = true
  window.clearTimeout(timer)
  try {
    const { data } = await apiClient.get<{ pending: Interaction[]; jobs: Job[] }>('/uagent/activity')
    if (request.value?.id !== data.pending[0]?.id) answer.value = ''
    request.value = data.pending[0]
    activity.value = data.jobs
  } catch { request.value = undefined }
  finally {
    polling = false
    if (!disposed && (active.value || request.value)) timer = window.setTimeout(poll, 950)
  }
}
watch(active, (running) => {
  window.clearTimeout(timer)
  if (running) void poll()
  else { refresh.value++; void reload(); void poll() }
})
async function reply(value: string | null) {
  if (!request.value || replying.value) return
  replying.value = true
  try {
    await apiClient.post('/uagent/interactions/' + request.value.id, { sessionId: request.value.sessionId, answer: value })
    request.value = undefined
  } catch (error) { message.error(getErrorMessage(error, '响应失败')) }
  finally { replying.value = false }
}
async function stop(job: Job) {
  try { await apiClient.post('/uagent/sessions/' + job.sessionId + '/jobs/' + job.id + '/stop') }
  catch (error) { message.error(getErrorMessage(error, '停止失败')) }
}
onMounted(() => {
  void reload()
  void poll()
  narrow.addEventListener('change', resize)
  window.addEventListener('keydown', shortcut)
})
onBeforeUnmount(() => {
  disposed = true
  window.clearTimeout(timer)
  narrow.removeEventListener('change', resize)
  window.removeEventListener('keydown', shortcut)
})
defineExpose({ moveSession, create, mode, setMode, project, changingMode, scope })
</script>
<style scoped>
.desk {
  --line:color-mix(in srgb,var(--upan-strong-text) 10%,transparent);
  --hover:color-mix(in srgb,var(--upan-strong-text) 5%,transparent);
  --selected:color-mix(in srgb,var(--upan-strong-text) 8%,transparent);
  --paper:var(--n-body-color, var(--upan-ai-input-bg));
  --ink:var(--upan-strong-text);
  --muted:var(--upan-muted-text);
  display:flex; height:100%; color:var(--ink); background:var(--paper);
}
aside,main { display:flex; flex-direction:column; min-width:0; min-height:0 }
aside { width:clamp(225px,20vw,282px); flex:none; padding:0 12px 10px; background:color-mix(in srgb,var(--ink) 3%,var(--paper)); border-right:1px solid var(--line) }
main { flex:1 }
.chat,.overview,.tree { flex:1; min-height:0 }
.tree,.overview { overflow:auto; scrollbar-width:thin; scrollbar-color:var(--line) transparent }
button,.brand,.heading,.row,header,.actions,footer,.project-title,.tabs,.prompt div,.form-actions,.search,h3,.external {
  display:flex; align-items:center;
}
button,.row,.search { padding:0 10px; min-height:35px; border:0; border-radius:8px; font:inherit; color:inherit; text-align:left; gap:10px }
button { background:none; cursor:pointer; transition:background .14s }
button:hover,.thread:hover,.project:hover { background:var(--hover) }
button:disabled { opacity:.45; cursor:default }
button:focus-visible,input:focus-visible { outline:2px solid var(--muted) }
button svg,.search svg,h3 svg { width:18px; height:18px; flex:none }
.brand,.heading,footer,.prompt div { justify-content:space-between }
.brand,header { height:61px; flex:none }
.brand button:first-child { font-weight:650; font-size:17px; letter-spacing:-.45px; gap:8px }
.brand .mark { width:26px; height:26px; color:#408877 }
.icon { min-height:29px; width:29px; padding:0; justify-content:center; flex:none; color:var(--muted) }
nav { display:grid; gap:2px; padding-bottom:12px }
nav button { font-size:14px }
kbd,small,.heading,.slash,.sandbox p { color:var(--muted); font:inherit; font-size:12px }
kbd { margin-left:auto; font-size:11px }
.search { background:var(--paper); box-shadow:inset 0 0 0 1px var(--line); padding-right:3px }
.search input { flex:1; min-width:0; background:none; color:inherit; border:none; outline:none; font:inherit }
.heading { padding:12px 4px 6px 10px; font-weight:550 }
.row { width:100%; overflow-wrap:anywhere; font-size:13px; margin:1px 0 }
.thread,.project { padding:0 4px 0 0; gap:0 }
.thread.nested { padding-left:20px }
.stretch { flex:1; min-width:0; font-size:13px; padding-right:0 }
.stretch span,.crumb,strong,.recent span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
.stretch:hover { background:transparent }
.project .stretch { padding-left:0; font-size:14px; gap:7px }
.project .stretch svg { width:16px }
.project .icon svg { width:14px }
.more,.project .icon:last-child { opacity:0 }
.row:hover .icon,.row:focus-within .icon,.active .more { opacity:1 }
.active { background:var(--selected); font-weight:550 }
i { width:7px; height:7px; border-radius:50%; background:#399780; flex:none }
footer { margin-top:10px; border-top:1px solid var(--line); padding-top:9px; font-size:13px }
header { padding:0 22px; gap:8px; font-size:13px }
header strong { font-weight:550 }
.crumb { color:var(--muted); padding:0; display:block; max-width:35% }
.actions { gap:10px; margin-left:auto; flex:none }
.actions button { font-size:13px; gap:6px }
.overview-inner { width:min(740px,92%); margin:clamp(25px,10vh,115px) auto 50px }
.project-title { gap:12px }
.project-title>svg { width:30px; flex:none; color:#408877 }
h1 { margin:0; font-size:26px; font-weight:600; overflow-wrap:anywhere; line-height:1.3 }
.project-title button { margin-left:auto; flex:none; font-size:13px; color:var(--muted) }
p { font-size:13px; color:var(--upan-muted-text); line-height:1.75; overflow-wrap:anywhere }
.overview-inner>p { max-height:112px; overflow:auto }
.memory { white-space:pre-wrap }
.prompt { background:var(--upan-ai-input-bg); padding:16px; border:1px solid var(--upan-ai-input-border); border-radius:18px; box-shadow:0 5px 18px #14120d09; margin:25px 0 38px }
.prompt:focus-within { border-color:var(--upan-ai-input-focus-border) }
.prompt textarea { display:block; background:none; color:inherit; width:100%; outline:none; resize:vertical; border:none; font:inherit; min-height:54px; margin-bottom:6px }
.prompt button,.tabs button,.recent { font-size:13px }
.prompt .primary { background:var(--ink); color:var(--paper); border-radius:18px; padding:0 15px }
.tabs { border-bottom:1px solid var(--line); margin-bottom:12px; gap:14px }
.tabs button { border-radius:0; padding:0 5px; height:42px; color:var(--muted) }
.tabs .chosen { box-shadow:inset 0 -2px var(--ink); color:var(--ink); font-weight:600 }
.recent { width:100%; min-height:48px; border-bottom:1px solid var(--line); border-radius:0 }
.recent small { margin-left:auto; flex:none }
.editor { display:grid; gap:15px; max-height:72vh; overflow:auto }
.source { display:grid; gap:10px; font-size:14px }
.editor small { color:var(--upan-muted-text); font-weight:400; overflow-wrap:anywhere }
.folder-choice { display:grid; justify-items:center; gap:10px; border:1px solid color-mix(in srgb,currentColor 12%,transparent); border-radius:14px; padding:22px; text-align:center }
.folder-choice b,.folder-choice div { display:flex; gap:8px; align-items:center; font-weight:500; overflow-wrap:anywhere }
.folder-choice svg { width:18px; flex:none }
.folder-choice button { background:color-mix(in srgb,currentColor 8%,transparent); border-radius:20px; min-height:30px; padding:0 14px; gap:6px }
.folder-choice button:hover { background:color-mix(in srgb,currentColor 14%,transparent) }
.folder-path { color:var(--muted); font-size:13px; overflow-wrap:anywhere; max-width:100% }
.prompt .prompt-row { gap:5px; flex-wrap:wrap; justify-content:flex-start }
.prompt-row :deep(.model) { margin-left:auto }
.save-project { background:var(--upan-strong-text); color:var(--upan-ai-input-bg); border-radius:22px; padding:0 17px; height:39px; font-weight:550 }
.save-project:hover { opacity:.87 }
.editor :deep(.n-input) { --n-border-radius:12px !important }
.editor label { display:grid; gap:6px; font-size:13px }
.editor .external { display:flex; align-items:center; gap:10px }
.editor :deep(.n-input),.editor :deep(.n-select) { margin-top:5px }
.form-actions { justify-content:flex-end; gap:10px; margin-top:10px }
.decision { display:flex; justify-content:space-between; align-items:center; font-size:13px; gap:8px; padding:7px 0; overflow-wrap:anywhere }
.decision small { display:block; color:var(--upan-muted-text) }
.decision span { flex:none; font-size:12px }
.sandbox { margin-top:30px; border-top:1px solid var(--line) }
h3 { font-size:14px; gap:8px }
.review { max-height:48vh; overflow:auto; margin:12px 0 }
pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:13px; background:color-mix(in srgb,currentColor 5%,transparent); padding:12px; border-radius:9px }
.veil { display:none }
@media(max-width:800px) {
  aside { position:absolute; top:0; left:0; bottom:0; z-index:6; width:min(295px,85vw) }
  .veil { display:block; position:absolute; inset:0; z-index:5; background:#0003 }
  .actions button span { display:none }
  header { padding:0 10px }
  .actions { gap:4px }
  .more,.project .icon:last-child { opacity:1 }
}
</style>
