<!-- 这个文件用于展示全局设置项。 -->
<template>
  <section class="global-settings-page">
    <n-card class="settings-panel" :bordered="false">
      <div class="panel-header">
        <div>
          <h2>模块显示</h2>
          <p>关闭后会从左侧导航隐藏。</p>
        </div>
      </div>

      <VueDraggable
        v-model="moduleDisplayEntries"
        tag="div"
        class="module-list"
        draggable=".module-list-item"
        handle=".module-drag-icon"
        ghost-class="module-list-item-ghost"
        chosen-class="module-list-item-chosen"
        drag-class="module-list-item-dragging"
        :animation="160"
        :force-fallback="true"
        :fallback-on-body="true"
        :fallback-tolerance="4"
        :scroll="true"
        :bubble-scroll="true"
        :scroll-sensitivity="48"
        :scroll-speed="12"
      >
        <div
          v-for="module in moduleDisplayEntries"
          :key="module.key"
          class="module-list-item"
          :class="{ 'generic-module-row': module.kind === 'generic' }"
          :data-module-key="module.key"
        >
          <div class="module-title">
            <n-icon class="module-drag-icon" :component="Menu" />
            <template v-if="module.kind === 'generic' && editingGenericModuleId === module.id">
              <n-input
                v-model:value="editingGenericModuleName"
                size="small"
                class="module-rename-input"
                :disabled="renamingGenericModuleId === module.id"
                @keyup.enter="handleConfirmRenameGenericModule(module.record)"
                @keyup.esc="handleCancelRenameGenericModule"
              />
              <n-button
                quaternary
                size="small"
                class="module-inline-action"
                :disabled="renamingGenericModuleId === module.id"
                @click="handleCancelRenameGenericModule"
              >
                ×
              </n-button>
              <n-button
                quaternary
                size="small"
                type="primary"
                class="module-inline-action"
                :loading="renamingGenericModuleId === module.id"
                :disabled="!editingGenericModuleName.trim()"
                @click="handleConfirmRenameGenericModule(module.record)"
              >
                √
              </n-button>
            </template>
            <span v-else>{{ module.label }}</span>
          </div>
          <div class="module-actions">
            <n-button
              v-if="module.kind === 'generic' && editingGenericModuleId !== module.id"
              tertiary
              :disabled="Boolean(editingGenericModuleId)"
              @click="handleStartRenameGenericModule(module.record)"
            >
              重命名
            </n-button>
            <n-button
              v-if="module.kind === 'generic'"
              tertiary
              type="error"
              :loading="deletingGenericModuleId === module.id"
              :disabled="editingGenericModuleId === module.id"
              @click="handleDeleteGenericModule(module.record)"
            >
              删除
            </n-button>
            <n-switch
              :value="globalSettingsStore.isModuleVisible(module.key)"
              :disabled="!module.canToggle"
              @update:value="(value) => globalSettingsStore.setModuleVisible(module.key, value)"
            />
          </div>
        </div>
      </VueDraggable>

      <n-divider />

      <div class="panel-header">
        <div>
          <h2>窗口行为</h2>
          <p>控制桌面窗口右上角关闭按钮的默认动作。</p>
        </div>
      </div>

      <div class="preference-list">
        <div class="preference-list-item">
          <div class="preference-title">
            <span>点击关闭按钮时隐藏到托盘菜单</span>
            <small>关闭后，点击右上角 × 会直接退出应用。</small>
          </div>
          <n-switch
            :value="globalSettingsStore.settings.closeToMinimize"
            @update:value="globalSettingsStore.setCloseToMinimize"
          />
        </div>
      </div>

      <n-divider />

      <div class="panel-header">
        <div>
          <h2>通用模块</h2>
          <p>输入模块名称后，会在左侧导航生成一个可删除的 DIY 模块。</p>
        </div>
      </div>

      <div class="generic-module-create">
        <n-input
          v-model:value="draftGenericModuleName"
          placeholder="例如：408、政治、专业课"
          :disabled="creatingGenericModule"
          @keyup.enter="handleCreateGenericModule"
        />
        <n-button
          type="primary"
          :loading="creatingGenericModule"
          :disabled="!draftGenericModuleName.trim()"
          @click="handleCreateGenericModule"
        >
          新增模块
        </n-button>
      </div>

      <n-divider />

      <div class="panel-header">
        <div>
          <h2>迁移数据</h2>
          <p>导出或导入所有学习数据、文件、笔记和本地偏好。</p>
        </div>
      </div>

      <n-alert type="warning" :bordered="false" class="migration-alert">
        导入会直接覆盖当前设备上的 Upan 数据，完成后应用会自动重启。
      </n-alert>

      <div class="migration-actions">
        <n-button
          secondary
          :loading="exporting"
          :disabled="importing"
          @click="handleExportData"
        >
          导出迁移包
        </n-button>
        <n-button
          type="primary"
          ghost
          :loading="importing"
          :disabled="exporting"
          @click="handleImportData"
        >
          导入迁移包
        </n-button>
      </div>

      <div v-if="migrationProgress.visible" class="migration-progress">
        <div class="migration-progress-copy">
          <span>{{ migrationProgress.title }}</span>
          <span>{{ migrationProgress.message }}</span>
        </div>
        <n-progress
          type="line"
          :percentage="migrationProgress.percent"
          :processing="migrationProgress.processing"
          :status="migrationProgress.status"
        />
      </div>
    </n-card>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NDivider,
  NIcon,
  NInput,
  NProgress,
  NSwitch,
  useDialog,
  useMessage,
} from 'naive-ui'
import { Menu } from '@vicons/ionicons5'
import { VueDraggable } from 'vue-draggable-plus'

import { getDesktopBridge } from '../../app/config/desktop'
import { type GenericModuleRecord } from '../../app/api/generic-modules'
import { useGenericModulesStore } from '../../app/store/generic-modules'
import { useGlobalSettingsStore } from '../../app/store/global-settings'

const globalSettingsStore = useGlobalSettingsStore()
const genericModulesStore = useGenericModulesStore()
const dialog = useDialog()
const message = useMessage()
const exporting = ref(false)
const importing = ref(false)
const draftGenericModuleName = ref('')
const creatingGenericModule = ref(false)
const deletingGenericModuleId = ref('')
const renamingGenericModuleId = ref('')
const editingGenericModuleId = ref('')
const editingGenericModuleName = ref('')
const migrationProgress = ref({
  visible: false,
  title: '',
  message: '',
  percent: 0,
  processing: false,
  status: 'default' as 'default' | 'success' | 'error',
})
const removeMigrationProgressListener = subscribeMigrationProgress()

type ModuleDisplayEntry =
  | {
      key: string
      label: string
      kind: 'builtin'
      canToggle: boolean
    }
  | {
      key: string
      label: string
      kind: 'generic'
      id: string
      record: GenericModuleRecord
      canToggle: true
    }

const moduleDisplayEntries = computed<ModuleDisplayEntry[]>({
  get: () => globalSettingsStore.orderModules(createModuleDisplayEntries()),
  set: (entries) => {
    globalSettingsStore.setModuleOrder(entries.map((module) => module.key))
  },
})

onBeforeUnmount(() => {
  removeMigrationProgressListener()
})

void genericModulesStore.loadModules()

async function handleCreateGenericModule() {
  const name = draftGenericModuleName.value.trim()

  if (!name) {
    message.warning('模块名称不能为空。')
    return
  }

  creatingGenericModule.value = true

  try {
    await genericModulesStore.createModule(name)
    draftGenericModuleName.value = ''
    message.success('通用模块已新增。')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '新增通用模块失败。')
  } finally {
    creatingGenericModule.value = false
  }
}

function handleStartRenameGenericModule(module: GenericModuleRecord) {
  editingGenericModuleId.value = module.id
  editingGenericModuleName.value = module.name
}

function handleCancelRenameGenericModule() {
  editingGenericModuleId.value = ''
  editingGenericModuleName.value = ''
}

async function handleConfirmRenameGenericModule(module: GenericModuleRecord) {
  const name = editingGenericModuleName.value.trim()

  if (!name) {
    message.warning('模块名称不能为空。')
    return
  }

  if (name === module.name) {
    handleCancelRenameGenericModule()
    return
  }

  renamingGenericModuleId.value = module.id

  try {
    await genericModulesStore.renameModule(module.id, name)
    handleCancelRenameGenericModule()
    message.success('通用模块已重命名。')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '重命名通用模块失败。')
  } finally {
    renamingGenericModuleId.value = ''
  }
}

function handleDeleteGenericModule(module: GenericModuleRecord) {
  dialog.warning({
    title: '确认删除通用模块',
    content: `删除“${module.name}”会同时删除该模块下的错题、知识点、标签和 AI 标签推荐绑定。确认继续？`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: () => {
      void deleteGenericModule(module)
    },
  })
}

async function deleteGenericModule(module: GenericModuleRecord) {
  deletingGenericModuleId.value = module.id

  try {
    await genericModulesStore.deleteModule(module.id)
    message.success(`已删除通用模块：${module.name}`)
  } catch (error) {
    message.error(error instanceof Error ? error.message : '删除通用模块失败。')
  } finally {
    deletingGenericModuleId.value = ''
  }
}

function createModuleDisplayEntries(): ModuleDisplayEntry[] {
  return [
    ...globalSettingsStore.configurableModules.map((module) => ({
      key: module.key,
      label: module.label,
      kind: 'builtin' as const,
      canToggle: module.key !== 'setting',
    })),
    ...genericModulesStore.modules.map((module) => ({
      key: `generic:${module.id}`,
      label: module.name,
      kind: 'generic' as const,
      id: module.id,
      record: module,
      canToggle: true as const,
    })),
  ]
}

async function handleExportData() {
  exporting.value = true
  showMigrationProgress('正在导出迁移包', '请选择迁移包保存位置。')

  try {
    const result = await getDesktopBridge().exportDataMigration()

    if (!result.ok) {
      if (result.message && result.message !== '已取消导出。') {
        message.warning(result.message)
      }
      if (result.message === '已取消导出。') {
        resetMigrationProgress()
      }
      return
    }

    message.success(`迁移包已导出：${result.filePath}`)
  } catch (error) {
    message.error(error instanceof Error ? error.message : '导出迁移包失败。')
  } finally {
    exporting.value = false
  }
}

function handleImportData() {
  dialog.warning({
    title: '确认导入迁移包',
    content: '导入会覆盖当前设备上的所有 Upan 数据，不会保留原数据。导入完成后应用会自动重启。',
    positiveText: '覆盖并导入',
    negativeText: '取消',
    onPositiveClick: () => {
      void importData()
    },
  })
}

async function importData() {
  importing.value = true
  showMigrationProgress('正在导入迁移包', '请选择要导入的迁移包。')

  try {
    const result = await getDesktopBridge().importDataMigration()

    if (!result.ok) {
      if (result.message && result.message !== '已取消导入。') {
        message.warning(result.message)
      }
      if (result.message === '已取消导入。') {
        resetMigrationProgress()
      }
      importing.value = false
    }
  } catch (error) {
    importing.value = false
    message.error(error instanceof Error ? error.message : '导入迁移包失败。')
  }
}

function showMigrationProgress(title: string, progressMessage: string) {
  migrationProgress.value = {
    visible: true,
    title,
    message: progressMessage,
    percent: 5,
    processing: true,
    status: 'default',
  }
}

function resetMigrationProgress() {
  migrationProgress.value = {
    visible: false,
    title: '',
    message: '',
    percent: 0,
    processing: false,
    status: 'default',
  }
}

function subscribeMigrationProgress() {
  try {
    return getDesktopBridge().onDataMigrationProgress((payload) => {
      migrationProgress.value = {
        visible: true,
        title: payload.operation === 'export' ? '正在导出迁移包' : '正在导入迁移包',
        message: payload.message,
        percent: payload.percent,
        processing: payload.phase !== 'done' && payload.phase !== 'error',
        status: payload.phase === 'error' ? 'error' : payload.phase === 'done' ? 'success' : 'default',
      }
    })
  } catch {
    return () => {}
  }
}
</script>

<style scoped>
.global-settings-page {
  max-width: 760px;
}

.settings-panel {
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: var(--upan-panel-bg);
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.panel-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
}

.panel-header p {
  margin: 6px 0 0;
  color: var(--upan-text-muted);
  font-size: 13px;
}

.module-list {
  display: flex;
  flex-direction: column;
  margin: 0 -8px -4px;
}

.module-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 46px;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 14px;
  transition: background-color 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease;
  user-select: none;
}

.module-list-item:hover {
  background: var(--upan-surface-bg-hover);
}

.preference-list {
  display: flex;
  flex-direction: column;
  margin: 0 -8px -4px;
}

.preference-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 54px;
  padding: 8px 12px;
  border-radius: 6px;
}

.preference-list-item:hover {
  background: var(--upan-surface-bg-hover);
}

.preference-title {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
}

.preference-title small {
  color: var(--upan-text-muted);
  font-size: 12px;
}

.module-list-item-chosen {
  background: color-mix(in srgb, var(--upan-surface-bg) 92%, var(--upan-strong-text) 8%);
}

.module-list-item-ghost {
  opacity: 0.42;
  background: var(--upan-surface-bg-hover);
}

.module-list-item-dragging {
  position: relative;
  z-index: 2;
  opacity: 0.88;
  background: color-mix(in srgb, var(--upan-surface-bg) 88%, var(--upan-strong-text) 12%);
  box-shadow: 0 8px 22px rgba(17, 17, 17, 0.12);
}

.module-title {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 8px;
  flex: 1;
}

.module-drag-icon {
  flex-shrink: 0;
  color: var(--upan-muted-text);
  font-size: 17px;
  cursor: grab;
}

.module-drag-icon:active {
  cursor: grabbing;
}

.module-title span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-rename-input {
  max-width: 220px;
}

.module-inline-action {
  flex-shrink: 0;
  width: 28px;
  padding: 0;
  font-size: 16px;
}

.generic-module-create {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  margin-bottom: 12px;
}

.generic-module-row {
  min-height: 48px;
}

.module-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.migration-alert {
  margin-bottom: 14px;
}

.migration-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.migration-progress {
  margin-top: 16px;
}

.migration-progress-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--upan-text-muted);
  font-size: 13px;
}

.migration-progress-copy span:first-child {
  color: var(--upan-text);
  font-weight: 600;
}
</style>
