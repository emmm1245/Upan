<!-- 这个文件用于渲染数学错题录入页的静态表单和预览布局。 -->
<template>
  <section class="math-record-page">
    <section class="record-grid">
      <article class="panel form-panel">
        <div class="panel-header">
          <h3 class="panel-title">录入内容</h3>
          <n-switch v-model:value="useAiTags">
            <template #checked>AI 自动打标签</template>
            <template #unchecked>手动选择标签</template>
          </n-switch>
        </div>

        <n-form label-placement="top" class="record-form">
          <n-form-item label="题目正文">
            <n-input
              id="mistake-content"
              v-model:value="draftContent"
              type="textarea"
              :autosize="{ minRows: 8, maxRows: 16 }"
              placeholder="输入错题正文，支持 markdown 和 latex。"
            />
          </n-form-item>

          <n-form-item label="答案（可选）">
            <n-input
              id="mistake-answer"
              v-model:value="draftAnswer"
              type="textarea"
              :autosize="{ minRows: 6, maxRows: 12 }"
              placeholder="可选填写答案或解析，支持 markdown 和 latex。"
            />
          </n-form-item>

          <n-form-item label="易错">
            <n-input
              id="mistake-pitfall"
              v-model:value="draftPitfall"
              type="textarea"
              :autosize="{ minRows: 4, maxRows: 8 }"
              placeholder="可选填写这道题最容易踩的点。"
            />
          </n-form-item>

          <n-form-item label="记录时间">
            <n-date-picker
              v-model:value="draftRecordedAt"
              type="datetime"
              clearable
              :disabled="submitting"
            />
          </n-form-item>

          <n-form-item>
            <template #label>
              <div class="field-header">
                <span>标签</span>
                <span class="field-tip">最多 3 个</span>
              </div>
            </template>
            <n-checkbox-group :value="selectedTags" @update:value="handleSelectedTagsUpdate">
              <div class="tag-check-list">
                <n-checkbox
                  v-for="tag in tagOptions"
                  :key="tag.id"
                  :value="tag.id"
                  :disabled="loadingTags || submitting"
                >
                  {{ tag.name }}
                </n-checkbox>
              </div>
            </n-checkbox-group>
          </n-form-item>
        </n-form>

        <n-space justify="end" :size="12" class="action-row">
          <n-button secondary @click="handleReset">清空</n-button>
          <n-button type="primary" :loading="submitting" @click="handleSubmit">导入错题</n-button>
        </n-space>
      </article>

      <article class="panel preview-panel">
        <div class="panel-header">
          <h3 class="panel-title">实时预览</h3>
          <n-tag size="small" round>{{ useAiTags ? 'AI 打标签已开启' : '手动标签模式' }}</n-tag>
        </div>

        <section class="preview-block">
          <header class="preview-title">题目</header>
          <div class="preview-body">
            <app-markdown-renderer
              :content="draftContent"
              empty-text="这里会显示题目正文预览。"
            />
          </div>
        </section>

        <section class="preview-block">
          <header class="preview-title">答案</header>
          <div class="preview-body">
            <app-markdown-renderer
              :content="draftAnswer"
              empty-text="未填写答案时，这里会显示占位。"
            />
          </div>
        </section>

        <section class="preview-block">
          <header class="preview-title">易错</header>
          <div class="preview-body">
            <app-markdown-renderer
              :content="draftPitfall"
              empty-text="如果你填写了易错点，会在这里渲染。"
            />
          </div>
        </section>

        <section class="preview-block">
          <header class="preview-title">已选标签</header>
          <div class="selected-tags">
            <n-tag v-for="tag in selectedTagRecords" :key="tag.id" size="small" round>{{ tag.name }}</n-tag>
            <span v-if="selectedTags.length === 0" class="preview-placeholder">还没有选择标签。</span>
          </div>
        </section>

        <section class="preview-block">
          <header class="preview-title">记录时间</header>
          <div class="preview-body preview-text">
            {{ formatDisplayDateTime(draftRecordedAt) }}
          </div>
        </section>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NButton, NCheckbox, NCheckboxGroup, NDatePicker, NForm, NFormItem, NInput, NSpace, NSwitch, NTag, useMessage } from 'naive-ui'
import AppMarkdownRenderer from '../../components/AppMarkdownRenderer.vue'
import { createMathMistake, fetchMathTags, type MathTagRecord } from '../../app/api/math'
import { formatDisplayDateTime, toIsoDateTime } from '../../app/utils/date'
import { getErrorMessage } from '../../app/utils/error'
import { readBooleanPreference, writeStorageValue } from '../../app/utils/storage'

const AI_TAGS_STORAGE_KEY = 'upan.math.mistake.use-ai-tags'
const message = useMessage()
const tagOptions = ref<MathTagRecord[]>([])
const loadingTags = ref(false)
const submitting = ref(false)

const draftContent = ref('')
const draftAnswer = ref('')
const draftPitfall = ref('')
const draftRecordedAt = ref<number | null>(Date.now())
const selectedTags = ref<string[]>([])
const useAiTags = ref(readBooleanPreference(AI_TAGS_STORAGE_KEY, false))

const selectedTagRecords = computed(() => {
  const selected = new Set(selectedTags.value)

  return tagOptions.value.filter((tag) => selected.has(tag.id))
})

onMounted(() => {
  void loadTags()
})

watch(useAiTags, (value) => {
  writeStorageValue(AI_TAGS_STORAGE_KEY, String(value))
})

async function loadTags() {
  loadingTags.value = true

  try {
    const items = await fetchMathTags()
    tagOptions.value = items
    selectedTags.value = selectedTags.value.filter((tagId) => items.some((item) => item.id === tagId))
  } catch (error) {
    message.error(getErrorMessage(error, '读取数学标签失败。'))
  } finally {
    loadingTags.value = false
  }
}

function handleSelectedTagsUpdate(value: Array<string | number>) {
  if (value.length > 3) {
    message.warning('一个题目最多只能选择 3 个标签。')
    return
  }

  selectedTags.value = value.filter((item): item is string => typeof item === 'string')
}

async function handleSubmit() {
  submitting.value = true

  try {
    await createMathMistake({
      contentMd: draftContent.value,
      answerMd: draftAnswer.value,
      pitfallMd: draftPitfall.value,
      recordedAt: toIsoDateTime(draftRecordedAt.value),
      tagIds: selectedTags.value,
      useAiTags: useAiTags.value,
    })
    message.success('错题已导入。')
    handleReset()
  } catch (error) {
    message.error(getErrorMessage(error, '导入错题失败。'))
  } finally {
    submitting.value = false
  }
}

function handleReset() {
  draftContent.value = ''
  draftAnswer.value = ''
  draftPitfall.value = ''
  draftRecordedAt.value = Date.now()
  selectedTags.value = []
  useAiTags.value = readBooleanPreference(AI_TAGS_STORAGE_KEY, false)
}

</script>

<style scoped>
.math-record-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.record-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 18px;
}

.panel {
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.form-panel,
.preview-panel {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.preview-panel {
  gap: 0;
}

.panel-header,
.field-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.record-form :deep(.n-form-item-label) {
  font-weight: 600;
}

.field-tip {
  font-size: 12px;
  color: var(--upan-soft-text);
}

.tag-check-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 14px;
}

.action-row {
  width: 100%;
}

.preview-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 0;
}

.preview-block + .preview-block {
  border-top: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.preview-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--upan-strong-text);
}

.preview-body,
.selected-tags {
  min-height: 88px;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
}

.preview-text {
  display: flex;
  align-items: center;
  color: var(--upan-muted-text);
}

.selected-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;
}

.preview-placeholder {
  color: var(--upan-soft-text);
  line-height: 1.7;
}

@media (max-width: 1080px) {
  .record-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 960px) {
  .panel {
    padding: 20px;
  }

  .action-row {
    justify-content: flex-start;
    flex-wrap: wrap;
  }
}
</style>
