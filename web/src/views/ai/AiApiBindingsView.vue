<!-- 这个文件用于渲染 AI 管理里的其他 API 绑定页。 -->
<template>
  <section class="api-bindings-page">
    <div class="page-toolbar">
      <div class="toolbar-copy">
        <h2 class="section-title">其他 API 绑定</h2>
        <p class="section-description">
          这里集中放第三方能力的密钥配置。当前先接入 Tavily，后续新增其他 API 也统一走这里。
        </p>
      </div>
    </div>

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
          <n-tag size="small" :type="item.apiKey ? 'success' : 'default'">
            {{ item.apiKey ? '已配置' : '未配置' }}
          </n-tag>
        </header>

        <div class="binding-body">
          <n-form label-placement="top">
            <n-form-item label="API Key">
              <n-input
                v-model:value="drafts[item.key]"
                type="password"
                show-password-on="click"
                placeholder="请输入当前服务的密钥"
              />
            </n-form-item>
          </n-form>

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
import { NAlert, NButton, NForm, NFormItem, NInput, NSpin, NTag, NText } from 'naive-ui'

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
  gap: 20px;
}

.page-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.toolbar-copy {
  max-width: 720px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.section-description {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.6;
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
  gap: 16px;
}

.panel {
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.binding-card {
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 22px 0;
}

.binding-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.binding-body {
  padding: 18px 22px 22px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

.status-alert {
  margin-top: 8px;
}

@media (max-width: 768px) {
  .page-toolbar,
  .panel-header,
  .form-actions {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
