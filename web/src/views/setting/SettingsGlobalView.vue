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

      <n-list class="module-list" hoverable clickable>
        <n-list-item
          v-for="module in globalSettingsStore.configurableModules"
          :key="module.key"
        >
          <div class="module-row">
            <span>{{ module.label }}</span>
            <n-switch
              :value="globalSettingsStore.isModuleVisible(module.key)"
              @update:value="(value) => globalSettingsStore.setModuleVisible(module.key, value)"
            />
          </div>
        </n-list-item>
      </n-list>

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
import { onBeforeUnmount, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NDivider,
  NList,
  NListItem,
  NProgress,
  NSwitch,
  useDialog,
  useMessage,
} from 'naive-ui'

import { getDesktopBridge } from '../../app/config/desktop'
import { useGlobalSettingsStore } from '../../app/store/global-settings'

const globalSettingsStore = useGlobalSettingsStore()
const dialog = useDialog()
const message = useMessage()
const exporting = ref(false)
const importing = ref(false)
const migrationProgress = ref({
  visible: false,
  title: '',
  message: '',
  percent: 0,
  processing: false,
  status: 'default' as 'default' | 'success' | 'error',
})
const removeMigrationProgressListener = subscribeMigrationProgress()

onBeforeUnmount(() => {
  removeMigrationProgressListener()
})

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
  margin: 0 -8px -4px;
}

.module-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 34px;
  font-size: 14px;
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
