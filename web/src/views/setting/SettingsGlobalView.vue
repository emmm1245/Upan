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
    </n-card>
  </section>
</template>

<script setup lang="ts">
import {
  NCard,
  NList,
  NListItem,
  NSwitch,
} from 'naive-ui'

import { useGlobalSettingsStore } from '../../app/store/global-settings'

const globalSettingsStore = useGlobalSettingsStore()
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
</style>
