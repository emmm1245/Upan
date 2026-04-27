<!-- 这个文件用于渲染 AI 管理里的其他 API 绑定页。 -->
<template>
  <section class="api-bindings-page">
    <div v-if="loading" class="empty-state">
      <n-spin size="small" />
    </div>

    <div v-else class="binding-list">
      <section v-for="item in items" :key="item.key" class="panel binding-card">
        <header class="panel-header">
          <div>
            <div class="binding-title">{{ item.name }}</div>
            <n-text depth="3">{{ item.description }}</n-text>
          </div>
          <span class="state-pill" :class="{ 'state-pill-active': item.apiKey }">
            {{ item.apiKey ? '已配置' : '未配置' }}
          </span>
        </header>

        <div class="binding-body">
          <label class="config-row">
            <span class="config-label">API Key</span>
            <n-input
              v-model:value="drafts[item.key]"
              type="password"
              show-password-on="click"
              placeholder="请输入当前服务的密钥"
            />
          </label>

          <n-alert v-if="statusMap[item.key]?.type === 'error'" type="error" :show-icon="false" class="status-alert">
            {{ statusMap[item.key]?.message }}
          </n-alert>

          <n-alert
            v-if="statusMap[item.key]?.type === 'success'"
            type="success"
            :show-icon="false"
            class="status-alert"
          >
            {{ statusMap[item.key]?.message }}
          </n-alert>

          <div class="form-actions">
            <n-button type="primary" :loading="savingKey === item.key" @click="handleSave(item.key)">保存</n-button>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { NAlert, NButton, NInput, NSpin, NText } from 'naive-ui'

import { fetchAiApiBindings, saveAiApiBinding, type AiApiBinding } from '../../app/api/ai'
import { getErrorMessage } from '../../app/utils/error'

const items = ref<AiApiBinding[]>([])
const loading = ref(false)
const savingKey = ref('')
const drafts = reactive<Record<string, string>>({})
const statusMap = reactive<Record<string, { type: 'success' | 'error'; message: string } | undefined>>({})

onMounted(() => {
  void loadItems()
})

async function loadItems() {
  loading.value = true

  try {
    const nextItems = await fetchAiApiBindings()
    items.value = nextItems

    for (const item of nextItems) {
      drafts[item.key] = item.apiKey
      statusMap[item.key] = undefined
    }
  } finally {
    loading.value = false
  }
}

async function handleSave(bindingKey: string) {
  savingKey.value = bindingKey
  statusMap[bindingKey] = undefined

  try {
    const item = await saveAiApiBinding(bindingKey, {
      apiKey: drafts[bindingKey] ?? '',
    })

    const index = items.value.findIndex((current) => current.key === bindingKey)

    if (index >= 0) {
      items.value[index] = item
    }

    drafts[bindingKey] = item.apiKey
    statusMap[bindingKey] = {
      type: 'success',
      message: 'API 绑定已保存。',
    }
  } catch (error) {
    statusMap[bindingKey] = {
      type: 'error',
      message: getErrorMessage(error, '保存 API 绑定失败。'),
    }
  } finally {
    savingKey.value = ''
  }
}
</script>

<style scoped>
.api-bindings-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  --bindings-subtle-bg: color-mix(in srgb, var(--upan-panel-bg) 74%, transparent);
  --bindings-hairline: color-mix(in srgb, var(--upan-panel-border) 62%, transparent);
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: 24px;
}

.binding-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.panel {
  border: 1px solid var(--bindings-hairline);
  border-radius: 18px;
  background: var(--bindings-subtle-bg);
  box-shadow: var(--upan-panel-shadow);
}

.binding-card {
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 0;
}

.binding-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.binding-body {
  padding: 14px 18px 18px;
}

.config-row {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  gap: 16px;
  align-items: center;
  min-height: 52px;
  border-radius: 14px;
  padding: 8px 12px;
  background: color-mix(in srgb, var(--upan-surface-bg) 48%, transparent);
}

.config-label {
  color: var(--upan-muted-text);
  font-size: 13px;
  font-weight: 600;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

.status-alert {
  margin-top: 8px;
}

.state-pill {
  min-height: 24px;
  border-radius: 999px;
  padding: 3px 9px;
  display: inline-flex;
  align-items: center;
  background: color-mix(in srgb, var(--upan-surface-bg) 72%, transparent);
  color: var(--upan-muted-text);
  font-size: 12px;
  font-weight: 600;
}

.state-pill-active {
  background: color-mix(in srgb, var(--upan-accent) 14%, transparent);
  color: color-mix(in srgb, var(--upan-accent) 82%, var(--upan-strong-text));
}

@media (max-width: 768px) {
  .page-toolbar,
  .panel-header,
  .form-actions,
  .config-row {
    flex-direction: column;
    align-items: stretch;
  }

  .config-row {
    display: flex;
    gap: 8px;
  }
}
</style>
