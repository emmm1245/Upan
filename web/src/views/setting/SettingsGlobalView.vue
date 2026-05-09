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
    </n-card>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NDivider,
  NList,
  NListItem,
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

async function handleExportData() {
  exporting.value = true

  try {
    const result = await getDesktopBridge().exportDataMigration()

    if (!result.ok) {
      if (result.message && result.message !== '已取消导出。') {
        message.warning(result.message)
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

  try {
    const result = await getDesktopBridge().importDataMigration()

    if (!result.ok) {
      if (result.message && result.message !== '已取消导入。') {
        message.warning(result.message)
      }
      importing.value = false
    }
  } catch (error) {
    importing.value = false
    message.error(error instanceof Error ? error.message : '导入迁移包失败。')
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
</style>
