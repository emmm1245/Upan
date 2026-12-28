<!-- 这个文件用于渲染智能伙伴模块的功能开关设置页。 -->
<template>
  <section class="pet-settings-page">
    <div>
      <h2 class="section-title">智能伙伴设置</h2>
    </div>

    <n-card size="small" class="setting-panel" :bordered="false">
      <div class="setting-row">
        <div>
          <h3>准点气泡提醒</h3>
          <p>每小时整点让智能伙伴提示“xx点到了~”，5 秒后自动关闭。</p>
        </div>

        <n-switch v-model:value="petSettingsStore.hourlyReminderEnabled" />
      </div>
    </n-card>

    <n-card size="small" class="setting-panel" :bordered="false">
      <div class="setting-row">
        <div>
          <h3>高频生词气泡</h3>
          <p>不定时让智能伙伴显示高频生词，开启时会立刻显示一次当前词。</p>
        </div>

        <div class="setting-actions">
          <n-select
            v-model:value="petSettingsStore.highFrequencyWordReminderFrequency"
            class="frequency-select"
            size="small"
            :options="highFrequencyWordFrequencyOptions"
          />
          <n-switch v-model:value="petSettingsStore.highFrequencyWordReminderEnabled" />
        </div>
      </div>
    </n-card>

    <n-card size="small" class="setting-panel" :bordered="false">
      <div class="setting-row">
        <div>
          <h3>UAgent 直连</h3>
          <p>开启后，智能伙伴右键菜单会显示 UAgent 的继续上次和新会话入口。</p>
        </div>

        <n-switch v-model:value="petSettingsStore.uagentEnabled" />
      </div>
    </n-card>
  </section>
</template>

<script setup lang="ts">
import { NCard, NSelect, NSwitch } from 'naive-ui'

import { usePetSettingsStore } from '../../modules/pet/settings/pet-settings-store'

const petSettingsStore = usePetSettingsStore()
const highFrequencyWordFrequencyOptions = [
  { label: '低频', value: 'low' },
  { label: '中频', value: 'medium' },
  { label: '高频', value: 'high' },
  { label: '极速', value: 'extreme' },
]
</script>

<style scoped>
.pet-settings-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.setting-panel {
  border-radius: 18px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
}

.setting-row h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.setting-row p {
  margin: 6px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.5;
}

.setting-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.frequency-select {
  width: 92px;
}

@media (max-width: 720px) {
  .setting-row {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
