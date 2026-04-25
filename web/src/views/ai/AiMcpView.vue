<!-- 这个文件用于渲染 AI 管理里的 MCP 服务配置页。 -->
<template>
  <section class="mcp-page">
    <header class="page-header">
      <div class="page-copy">
        <h2 class="page-title">MCP 配置</h2>
        <p class="page-description">
          启用后，UAgent 会默认挂载这里的 MCP 工具。这里兼容两种粘贴方式：直接贴 MCP 服务本体，或直接贴官方常见的 `mcpServers` 配置片段。
        </p>
      </div>
      <div class="page-stats">
        <n-tag size="small" type="success">{{ enabledCount }} 个已启用</n-tag>
        <n-tag size="small" type="default">{{ items.length }} 个服务</n-tag>
      </div>
    </header>

    <div class="page-layout">
      <aside class="sidebar">
        <div class="sidebar-head">
          <div>
            <h3 class="section-title">服务列表</h3>
            <p class="section-hint">左侧切换当前编辑的 MCP 服务。</p>
          </div>
          <n-button type="primary" secondary size="small" @click="handleCreate">新建</n-button>
        </div>

        <div v-if="loading" class="empty-state">
          <n-spin size="small" />
        </div>

        <div v-else-if="items.length === 0" class="empty-state">
          <n-text depth="3">还没有 MCP 服务配置。</n-text>
        </div>

        <div v-else class="server-list">
          <div
            v-for="item in items"
            :key="item.id"
            class="server-item"
            :class="{ 'server-item-active': item.id === selectedId }"
            @click="handleSelect(item.id)"
          >
            <div class="server-main">
              <div class="server-copy">
                <span class="server-name">{{ item.name }}</span>
                <span class="server-meta">{{ readServerMeta(item) }}</span>
              </div>
              <n-switch
                size="small"
                :value="item.enabled"
                :loading="togglingIds.includes(item.id)"
                @click.stop
                @update:value="handleToggleServer(item, $event)"
              />
            </div>
          </div>
        </div>
      </aside>

      <section class="editor">
        <header class="editor-header">
          <div>
            <h3 class="editor-title">{{ selectedId ? '编辑 MCP 服务' : '新建 MCP 服务' }}</h3>
            <p class="editor-hint">保存后会刷新工具列表；服务是否挂载给 UAgent，在左侧列表单独控制。</p>
          </div>
          <n-tag :type="draft.enabled ? 'success' : 'default'">
            {{ draft.enabled ? '启用中' : '未启用' }}
          </n-tag>
        </header>

        <n-form label-placement="top" class="editor-form">
          <section class="form-section">
            <n-grid :cols="2" :x-gap="16">
              <n-form-item-gi span="2" label="MCP Config JSON">
                <n-input
                  v-model:value="draft.configText"
                  type="textarea"
                  :autosize="{ minRows: 12, maxRows: 18 }"
                  :placeholder="sampleConfigText"
                />
              </n-form-item-gi>
            </n-grid>
          </section>

          <section class="tool-section">
            <div class="tool-section-head">
              <div>
                <div class="tool-section-title">工具列表</div>
                <div class="tool-section-copy">
                  {{ discoveredTools.length > 0 ? '可逐个控制工具开关。未勾选时表示不挂载；点“说明”可查看工具描述。' : '保存配置后会检测工具列表。' }}
                </div>
              </div>
              <div v-if="discoveredTools.length > 0" class="tool-actions">
                <n-button size="small" secondary @click="selectAllTools">全选</n-button>
                <n-button size="small" secondary @click="clearAllTools">全不选</n-button>
              </div>
            </div>

            <div v-if="discoveredTools.length === 0" class="empty-state tool-empty-state">
              <n-text depth="3">暂无工具列表。</n-text>
            </div>

            <div v-else class="tool-list">
              <label v-for="tool in discoveredTools" :key="tool.name" class="tool-item">
                <div class="tool-item-main">
                  <span class="tool-item-name">{{ tool.name }}</span>
                </div>
                <div class="tool-item-extra">
                  <n-button
                    v-if="tool.description"
                    size="small"
                    secondary
                    @click.prevent="openToolDescription(tool)"
                  >
                    说明
                  </n-button>
                </div>
                <n-switch
                  :value="selectedToolNames.includes(tool.name)"
                  @update:value="handleToggleTool(tool.name, $event)"
                />
              </label>
            </div>
          </section>

          <n-alert v-if="errorMessage" type="error" :show-icon="false">{{ errorMessage }}</n-alert>
          <n-alert v-if="successMessage" type="success" :show-icon="false">{{ successMessage }}</n-alert>
          <div class="form-actions">
            <n-button type="primary" :loading="saving" @click="handleSave">保存</n-button>
            <n-button v-if="selectedId" type="error" tertiary :loading="deleting" @click="handleDelete">删除</n-button>
          </div>
        </n-form>
      </section>
    </div>

    <n-modal v-model:show="descriptionModalVisible" preset="card" class="tool-description-modal" :bordered="false">
      <template #header>
        <div class="tool-description-title">{{ activeToolDescription?.name || '工具说明' }}</div>
      </template>
      <div class="tool-description-body">{{ activeToolDescription?.description || '暂无说明。' }}</div>
    </n-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  NAlert,
  NButton,
  NForm,
  NFormItemGi,
  NGrid,
  NInput,
  NModal,
  NSpin,
  NSwitch,
  NTag,
  NText,
  useMessage,
} from 'naive-ui'

import {
  createAiMcpServer,
  deleteAiMcpServer,
  fetchAiMcpServers,
  testAiMcpServer,
  updateAiMcpServer,
  type AiMcpServer,
  type AiMcpServerConfig,
} from '../../app/api/ai'
import { getErrorMessage } from '../../app/utils/error'

type McpDraft = {
  enabled: boolean
  configText: string
}

type McpToolItem = {
  name: string
  description: string
}

const message = useMessage()
const items = ref<AiMcpServer[]>([])
const loading = ref(false)
const saving = ref(false)
const deleting = ref(false)
const togglingIds = ref<string[]>([])
const selectedId = ref('')
const errorMessage = ref('')
const successMessage = ref('')
const discoveredTools = ref<McpToolItem[]>([])
const selectedToolNames = ref<string[]>([])
const descriptionModalVisible = ref(false)
const activeToolDescription = ref<McpToolItem | null>(null)
const draft = reactive<McpDraft>(createEmptyDraft())

const enabledCount = computed(() => items.value.filter((item) => item.enabled).length)
const sampleConfigText = [
  JSON.stringify({
    example: {
      url: 'https://mcp.example.com/mcp',
      headers: {
        'x-api-key': 'YOUR_EXAMPLE_API_KEY',
      },
    },
  }, null, 2),
  '',
  JSON.stringify({
    mcpServers: {
      example: {
        command: 'npx',
        args: ['-y', 'mcp-remote', 'https://mcp.example.com/mcp'],
      },
    },
  }, null, 2),
].join('\n')

onMounted(() => {
  void loadItems()
})

async function loadItems() {
  loading.value = true
  errorMessage.value = ''

  try {
    const nextItems = await fetchAiMcpServers()
    items.value = nextItems

    if (selectedId.value) {
      const current = nextItems.find((item) => item.id === selectedId.value)

      if (current) {
        applyItem(current)
        return
      }
    }

    if (nextItems[0]) {
      applyItem(nextItems[0])
      return
    }

    handleCreate()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '加载 MCP 配置失败。')
  } finally {
    loading.value = false
  }
}

function handleCreate() {
  selectedId.value = ''
  successMessage.value = ''
  errorMessage.value = ''
  discoveredTools.value = []
  selectedToolNames.value = []
  Object.assign(draft, createEmptyDraft())
}

function handleSelect(id: string) {
  const current = items.value.find((item) => item.id === id)

  if (!current) {
    return
  }

  applyItem(current)
}

async function handleSave() {
  saving.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const payload = serializeDraft()
    const item = selectedId.value
      ? await updateAiMcpServer(selectedId.value, payload)
      : await createAiMcpServer(payload)

    selectedId.value = item.id
    applyItem(item)
    items.value = upsertMcpServer(items.value, item)
    successMessage.value = 'MCP 配置已保存，正在检测工具。'

    try {
      const detectedItem = await refreshServerTools(item)
      successMessage.value = `MCP 配置已保存，发现 ${detectedItem.discoveredTools.length} 个工具。`
    } catch (error) {
      if (item.enabled) {
        const disabledItem = await updateAiMcpServer(item.id, {
          ...toMcpPayload(item),
          enabled: false,
        })

        items.value = upsertMcpServer(items.value, disabledItem)
        applyItem(disabledItem)
      }

      errorMessage.value = getErrorMessage(error, 'MCP 配置已保存，但工具检测失败。')
    }

  } catch (error) {
    errorMessage.value = getErrorMessage(error, '保存 MCP 配置失败。')
  } finally {
    saving.value = false
  }
}

async function handleToggleServer(item: AiMcpServer, enabled: boolean) {
  if (togglingIds.value.includes(item.id)) {
    return
  }

  togglingIds.value = [...togglingIds.value, item.id]
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const nextItem = await updateAiMcpServer(item.id, {
      ...toMcpPayload(item),
      enabled,
    })

    items.value = upsertMcpServer(items.value, nextItem)

    if (selectedId.value === item.id) {
      applyItem(nextItem)
    }

    if (!enabled) {
      successMessage.value = `${nextItem.name} 已关闭。`
      return
    }

    try {
      const detectedItem = await refreshServerTools(nextItem)
      successMessage.value = `${detectedItem.name} 已开启，发现 ${detectedItem.discoveredTools.length} 个工具。`
    } catch (error) {
      const disabledItem = await updateAiMcpServer(nextItem.id, {
        ...toMcpPayload(nextItem),
        enabled: false,
      })

      items.value = upsertMcpServer(items.value, disabledItem)

      if (selectedId.value === disabledItem.id) {
        applyItem(disabledItem)
      }

      errorMessage.value = getErrorMessage(error, `${nextItem.name} 开启失败，已自动关闭。`)
    }
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '更新 MCP 启用状态失败。')
  } finally {
    togglingIds.value = togglingIds.value.filter((id) => id !== item.id)
  }
}

async function refreshServerTools(item: AiMcpServer) {
  const result = await testAiMcpServer(toMcpPayload(item))
  const nextToolNames = result.tools.map((tool) => tool.name)
  const allowedTools = mergeAllowedTools(item.allowedTools, nextToolNames)
  const updatedItem = await updateAiMcpServer(item.id, {
    ...toMcpPayload(item),
    allowedTools,
    discoveredTools: result.tools,
  })

  items.value = upsertMcpServer(items.value, updatedItem)

  if (selectedId.value === updatedItem.id) {
    applyItem(updatedItem)
  }

  return updatedItem
}

async function handleDelete() {
  if (!selectedId.value) {
    return
  }

  deleting.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    await deleteAiMcpServer(selectedId.value)
    message.success('MCP 配置已删除。')
    selectedId.value = ''
    await loadItems()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '删除 MCP 配置失败。')
  } finally {
    deleting.value = false
  }
}

function applyItem(item: AiMcpServer) {
  selectedId.value = item.id
  successMessage.value = ''
  errorMessage.value = ''
  discoveredTools.value = [...item.discoveredTools]
  selectedToolNames.value = [...item.allowedTools]
  draft.enabled = item.enabled
  draft.configText = item.rawConfigText.trim() || JSON.stringify(item.config, null, 2)
}

function serializeDraft() {
  const parsedConfig = parseConfigInput(draft.configText)

  return {
    name: resolveServerName(parsedConfig),
    description: '',
    enabled: draft.enabled,
    allowedTools: [...selectedToolNames.value],
    discoveredTools: [...discoveredTools.value],
    rawConfigText: draft.configText,
    config: parsedConfig.config,
  }
}

function parseConfigInput(input: string): { serverName: string; config: AiMcpServerConfig } {
  let parsed: unknown

  try {
    parsed = JSON.parse(input)
  } catch {
    throw new Error('MCP Config JSON 解析失败。')
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('MCP Config JSON 必须是对象。')
  }

  const extracted = extractMcpServerConfig(parsed as Record<string, unknown>)
  const record = extracted.config

  if (record.type === 'stdio' || typeof record.command === 'string') {
    return {
      serverName: extracted.serverName,
      config: {
        type: 'stdio',
        command: typeof record.command === 'string' ? record.command : '',
        args: Array.isArray(record.args)
          ? record.args.filter((item): item is string => typeof item === 'string')
          : [],
        env: normalizeHeaders(record.env),
      },
    }
  }

  return {
    serverName: extracted.serverName,
    config: {
      type: record.type === 'sse' ? 'sse' : 'http',
      url: typeof record.url === 'string' ? record.url : (typeof record.serverUrl === 'string' ? record.serverUrl : ''),
      headers: normalizeHeaders(record.headers),
    },
  }
}

function extractMcpServerConfig(input: Record<string, unknown>) {
  const mcpServers = input.mcpServers

  if (typeof mcpServers !== 'object' || mcpServers === null || Array.isArray(mcpServers)) {
    const topLevelEntries = Object.entries(input).filter((entry): entry is [string, Record<string, unknown>] =>
      typeof entry[0] === 'string'
      && typeof entry[1] === 'object'
      && entry[1] !== null
      && !Array.isArray(entry[1]),
    )

    if (topLevelEntries.length === 1 && !looksLikeDirectServerConfig(input)) {
      const [serverName, config] = topLevelEntries[0]!

      return {
        serverName: serverName.trim(),
        config,
      }
    }

    return {
      serverName: '',
      config: input,
    }
  }

  const entries = Object.entries(mcpServers).filter((entry): entry is [string, Record<string, unknown>] =>
    typeof entry[0] === 'string'
    && typeof entry[1] === 'object'
    && entry[1] !== null
    && !Array.isArray(entry[1]),
  )

  if (entries.length !== 1) {
    throw new Error('当前只支持一次粘贴一个 MCP 服务配置。')
  }

  const [serverName, config] = entries[0]!

  return {
    serverName: serverName.trim(),
    config,
  }
}

function looksLikeDirectServerConfig(input: Record<string, unknown>) {
  return (
    typeof input.url === 'string'
    || typeof input.serverUrl === 'string'
    || typeof input.command === 'string'
    || Array.isArray(input.args)
    || input.type === 'http'
    || input.type === 'sse'
    || input.type === 'stdio'
    || input.type === 'streamable-http'
    || input.type === 'streamableHttp'
  )
}

function normalizeHeaders(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(input)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

function readServerMeta(item: AiMcpServer) {
  if (item.config.type === 'stdio') {
    return `STDIO · ${item.config.command}${item.config.args.length ? ` ${item.config.args.join(' ')}` : ''}`
  }

  return `${item.config.type.toUpperCase()} · ${item.config.url}`
}

function handleToggleTool(toolName: string, value: boolean) {
  if (value) {
    if (!selectedToolNames.value.includes(toolName)) {
      selectedToolNames.value = [...selectedToolNames.value, toolName]
    }
    return
  }

  selectedToolNames.value = selectedToolNames.value.filter((item) => item !== toolName)
}

function selectAllTools() {
  selectedToolNames.value = discoveredTools.value.map((tool) => tool.name)
}

function clearAllTools() {
  selectedToolNames.value = []
}

function openToolDescription(tool: McpToolItem) {
  activeToolDescription.value = tool
  descriptionModalVisible.value = true
}

function createEmptyDraft(): McpDraft {
  return {
    enabled: false,
    configText: JSON.stringify({
      type: 'http',
      url: '',
      headers: {},
    }, null, 2),
  }
}

function toMcpPayload(item: AiMcpServer): Omit<AiMcpServer, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: item.name,
    description: item.description,
    enabled: item.enabled,
    allowedTools: [...item.allowedTools],
    discoveredTools: [...item.discoveredTools],
    rawConfigText: item.rawConfigText,
    config: item.config,
  }
}

function mergeAllowedTools(currentAllowedTools: string[], nextToolNames: string[]) {
  if (currentAllowedTools.length === 0) {
    return [...nextToolNames]
  }

  const nextToolNameSet = new Set(nextToolNames)
  const keptTools = currentAllowedTools.filter((toolName) => nextToolNameSet.has(toolName))
  const newTools = nextToolNames.filter((toolName) => !currentAllowedTools.includes(toolName))

  return [...keptTools, ...newTools]
}

function upsertMcpServer(currentItems: AiMcpServer[], item: AiMcpServer) {
  const index = currentItems.findIndex((currentItem) => currentItem.id === item.id)

  if (index < 0) {
    return [item, ...currentItems]
  }

  const nextItems = [...currentItems]
  nextItems[index] = item
  return nextItems
}

function resolveServerName(input: { serverName: string; config: AiMcpServerConfig }) {
  if (input.serverName.trim()) {
    return input.serverName.trim()
  }

  if (input.config.type === 'stdio') {
    const packageName = input.config.args.find((item) =>
      item.startsWith('@') || /^[a-z0-9][a-z0-9-_/]*$/i.test(item),
    )

    if (packageName) {
      return normalizeServerName(packageName)
    }

    return normalizeServerName(input.config.command)
  }

  try {
    const parsed = new URL(input.config.url)
    const pathname = parsed.pathname.split('/').filter(Boolean).at(-1) || parsed.hostname
    return normalizeServerName(pathname || parsed.hostname)
  } catch {
    return 'mcp-server'
  }
}

function normalizeServerName(input: string) {
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return normalized || 'mcp-server'
}
</script>

<style scoped>
.mcp-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.page-copy {
  max-width: 760px;
}

.page-title {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.page-description {
  margin: 10px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.page-stats {
  display: flex;
  gap: 8px;
}

.page-layout {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 24px;
}

.sidebar,
.editor {
  border: 1px solid var(--upan-panel-border);
  border-radius: 28px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--upan-panel-bg) 92%, #ffffff 8%) 0%, var(--upan-panel-bg) 100%);
  box-shadow: var(--upan-panel-shadow);
}

.sidebar {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sidebar-head,
.editor-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.section-title,
.editor-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.section-hint,
.editor-hint {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--upan-soft-text);
}

.server-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.server-item {
  width: 100%;
  border: 1px solid color-mix(in srgb, var(--upan-panel-border) 82%, transparent);
  border-radius: 18px;
  background: color-mix(in srgb, var(--upan-panel-bg) 88%, #ffffff 12%);
  padding: 14px 16px;
  text-align: left;
  transition: border-color 0.2s ease, transform 0.2s ease, background 0.2s ease;
}

.server-item:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--upan-accent) 35%, var(--upan-panel-border));
}

.server-item-active {
  border-color: color-mix(in srgb, var(--upan-accent) 65%, white);
  background: color-mix(in srgb, var(--upan-accent) 9%, var(--upan-panel-bg));
}

.server-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.server-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.server-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.server-meta {
  font-size: 12px;
  color: var(--upan-soft-text);
  line-height: 1.5;
  word-break: break-all;
}

.editor {
  padding: 24px 28px 28px;
}

.editor-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 20px;
}

.form-section {
  padding-top: 4px;
}

.form-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.tool-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0;
}

.tool-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.tool-section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.tool-section-copy {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--upan-soft-text);
}

.tool-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.tool-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tool-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--upan-panel-border) 78%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--upan-panel-bg) 92%, #ffffff 8%);
}

.tool-item-main {
  min-width: 0;
}

.tool-item-extra {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tool-item-name {
  font-size: 13px;
  color: var(--upan-strong-text);
  word-break: break-all;
}

.tool-empty-state {
  min-height: 84px;
}

.tool-description-modal {
  width: min(560px, calc(100vw - 32px));
}

.tool-description-title {
  font-size: 16px;
  font-weight: 600;
}

.tool-description-body {
  font-size: 13px;
  line-height: 1.7;
  color: var(--upan-strong-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.empty-state {
  min-height: 120px;
  border: 1px dashed color-mix(in srgb, var(--upan-panel-border) 80%, transparent);
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
}

@media (max-width: 1024px) {
  .page-layout {
    grid-template-columns: 1fr;
  }

  .page-header,
  .sidebar-head,
  .editor-header {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
