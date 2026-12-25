<!-- 这个文件用于在开发环境管理 AI 调试记录和打开应用日志目录。 -->
<template>
  <section class="developer-settings">
    <n-card title="AI 调试" :bordered="false">
      <div class="setting-row">
        <div>
          <strong>记录模型调用</strong>
          <p>通过 AI SDK DevTools 保存请求和回复。记录过大时可能导致卡顿，建议仅在排查问题时开启。</p>
        </div>
        <n-switch
          aria-label="记录模型调用"
          :value="state?.enabled ?? false"
          :disabled="busy || !state || state.pending"
          @update:value="updateRecords"
        />
      </div>
      <n-divider />
      <div v-if="state" class="setting-row">
        <div>
          <strong>调试记录</strong>
          <p>{{ state.bytes ? (state.bytes / 1024 / 1024).toFixed(2) + ' MB' : '暂无记录' }}</p>
          <p v-if="state.pending">已关闭记录。请完全退出并重新启动开发版以完成清理。</p>
        </div>
        <n-popconfirm
          positive-text="确认清理"
          negative-text="取消"
          @positive-click="updateRecords('clear')"
        >
          <template #trigger>
            <n-button secondary type="error" :disabled="busy || state.pending || !state.bytes">
              清理调试记录
            </n-button>
          </template>
          {{ state.used ? '将关闭记录，并在下次启动开发版时清理。' : '将关闭记录并立即清理。' }}
          此操作无法撤销，不影响聊天历史和应用日志。
        </n-popconfirm>
      </div>
    </n-card>
    <n-card title="应用日志" :bordered="false">
      <n-button secondary :loading="opening" @click="openLogs">打开日志目录</n-button>
    </n-card>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NCard, NDivider, NPopconfirm, NSwitch, useMessage } from 'naive-ui'
import { getDesktopBridge } from '../../app/config/desktop'

const desktop = getDesktopBridge()
const message = useMessage()
const state = ref<Awaited<ReturnType<typeof desktop.aiDevTools>>>()
const busy = ref(false)
const opening = ref(false)

async function updateRecords(action: 'read' | 'clear' | boolean) {
  busy.value = true
  try {
    state.value = await desktop.aiDevTools(action)
    if (action === 'clear') {
      message.success(state.value.pending ? '将在下次启动开发版时清理' : '已清理调试记录')
    }
  } catch (error) {
    message.error(error instanceof Error ? error.message : '操作调试记录失败。')
  } finally {
    busy.value = false
  }
}

async function openLogs() {
  opening.value = true
  try {
    const result = await desktop.openLogsDirectory()
    if (!result.ok) throw new Error(result.message || '打开日志目录失败。')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '打开日志目录失败。')
  } finally {
    opening.value = false
  }
}

void updateRecords('read')
</script>

<style scoped>
.developer-settings {
  max-width: 760px;
  display: grid;
  gap: 16px;
  align-content: start;
}

.n-card {
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: var(--upan-panel-bg);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

p {
  margin: 6px 0 0;
  color: var(--upan-text-muted);
  font-size: 13px;
}
</style>
