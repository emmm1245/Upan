<!-- 这个文件用于渲染用户自定义通用模块标签管理页。 -->
<template>
  <section class="tag-page">
    <section class="tag-grid">
      <article class="panel create-panel">
        <div class="panel-header">
          <h3 class="panel-title">新增标签</h3>
          <span class="panel-tip">尽量短一点，后面筛选更好用</span>
        </div>

        <div class="field-group">
          <label class="field-label" for="new-generic-tag-name">标签名称</label>
          <n-input
            id="new-generic-tag-name"
            v-model:value="draftName"
            placeholder="例如：算法、数据结构、网络协议"
            :disabled="creating"
            @keyup.enter="handleCreate"
          />
        </div>

        <div class="action-row">
          <n-button secondary :disabled="creating || !draftName.trim()" @click="draftName = ''">清空</n-button>
          <n-button type="primary" :loading="creating" @click="handleCreate">新增标签</n-button>
        </div>
      </article>

      <article class="panel list-panel">
        <div class="panel-header panel-header-wrap">
          <div>
            <h3 class="panel-title">标签列表</h3>
            <p class="panel-description">支持搜索，并直接删除当前模块标签。</p>
          </div>
          <n-input v-model:value="keyword" clearable placeholder="搜索标签" class="search-input" />
        </div>

        <n-alert v-if="errorMessage" type="error" :show-icon="false">
          {{ errorMessage }}
        </n-alert>

        <div v-if="loading" class="loading-state">
          <n-spin size="small" />
        </div>

        <n-empty v-else-if="tagItems.length === 0" description="当前没有符合条件的标签。" />

        <n-data-table
          v-else
          :columns="columns"
          :data="tagItems"
          :bordered="false"
          :single-line="false"
          :pagination="false"
          :row-key="(row: GenericTagRecord) => row.id"
        />
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NAlert, NButton, NDataTable, NEmpty, NInput, NPopconfirm, NSpin, NTag, type DataTableColumns, useMessage } from 'naive-ui'

import {
  createGenericTag,
  deleteGenericTag,
  fetchGenericTags,
  type GenericTagRecord,
} from '../../app/api/generic-modules'
import { formatDateOnly } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'

const route = useRoute()
const message = useMessage()
const moduleId = computed(() => String(route.params.moduleId ?? ''))
const draftName = ref('')
const keyword = ref('')
const loading = ref(false)
const creating = ref(false)
const errorMessage = ref('')
const allTags = ref<GenericTagRecord[]>([])
const deletingIds = ref<string[]>([])

const tagItems = computed(() => {
  const trimmedKeyword = keyword.value.trim().toLowerCase()

  return trimmedKeyword
    ? allTags.value.filter((tag) => tag.name.toLowerCase().includes(trimmedKeyword))
    : allTags.value
})

const columns: DataTableColumns<GenericTagRecord> = [
  {
    title: '标签名',
    key: 'name',
  },
  {
    title: '类型',
    key: 'type',
    render: () => h(NTag, { size: 'small', round: true }, { default: () => '自定义' }),
  },
  {
    title: '创建时间',
    key: 'createdAt',
    render: (row) => formatDateOnly(row.createdAt),
  },
  {
    title: '操作',
    key: 'actions',
    width: 110,
    render: (row) => h(
      NPopconfirm,
      {
        onPositiveClick: () => handleDelete(row),
      },
      {
        trigger: () => h(
          NButton,
          {
            tertiary: true,
            type: 'error',
            disabled: deletingIds.value.includes(row.id),
          },
          { default: () => '删除' },
        ),
        default: () => `删除“${row.name}”后，已有内容上的这个标签也会被移除。确认继续？`,
      },
    ),
  },
]

watch(moduleId, () => {
  void loadTags()
}, { immediate: true })

async function loadTags() {
  if (!moduleId.value) {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    allTags.value = await fetchGenericTags(moduleId.value)
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取标签失败。')
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  const name = draftName.value.trim()

  if (!name || !moduleId.value) {
    message.warning('标签名称不能为空。')
    return
  }

  creating.value = true

  try {
    await createGenericTag(moduleId.value, { name })
    draftName.value = ''
    message.success('标签已新增。')
    await loadTags()
  } catch (error) {
    message.error(getErrorMessage(error, '新增标签失败。'))
  } finally {
    creating.value = false
  }
}

async function handleDelete(tag: GenericTagRecord) {
  deletingIds.value = [...deletingIds.value, tag.id]

  try {
    await deleteGenericTag(moduleId.value, tag.id)
    message.success(`已删除标签：${tag.name}`)
    await loadTags()
  } catch (error) {
    message.error(getErrorMessage(error, '删除标签失败。'))
  } finally {
    deletingIds.value = deletingIds.value.filter((id) => id !== tag.id)
  }
}
</script>

<style scoped>
.tag-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.tag-grid {
  display: grid;
  grid-template-columns: minmax(320px, 360px) minmax(0, 1fr);
  gap: 18px;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.panel-header-wrap {
  align-items: flex-start;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.panel-tip,
.panel-description {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--upan-soft-text);
  line-height: 1.6;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.search-input {
  width: 240px;
}

.action-row {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}

@media (max-width: 1080px) {
  .tag-grid {
    grid-template-columns: 1fr;
  }
}
</style>
