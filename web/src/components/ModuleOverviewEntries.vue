<!-- 这个文件用于复用学习模块总览页的入口卡片网格。 -->
<template>
  <div class="entry-grid" :class="`entry-grid--${columns}`">
    <article v-for="entry in entries" :key="entry.title" class="entry-card">
      <div class="entry-copy">
        <h3 class="entry-title">{{ entry.title }}</h3>
        <p class="entry-description">{{ entry.description }}</p>
      </div>

      <div class="entry-meta">
        <div class="meta-row">
          <span class="meta-label">总数</span>
          <strong class="meta-value">{{ entry.count }}</strong>
        </div>
        <div class="meta-row">
          <span class="meta-label">最近更新</span>
          <span class="meta-value meta-value--muted">{{ entry.updatedAt }}</span>
        </div>
      </div>

      <n-button type="primary" secondary @click="$emit('enter', entry.path)">
        进入{{ entry.title }}
      </n-button>
    </article>
  </div>
</template>

<script setup lang="ts">
import { NButton } from 'naive-ui'

export type ModuleOverviewEntry = {
  title: string
  description: string
  count: string
  updatedAt: string
  path: string
}

withDefaults(defineProps<{
  entries: ModuleOverviewEntry[]
  columns?: 2 | 3
}>(), {
  columns: 3,
})

defineEmits<{
  enter: [path: string]
}>()
</script>

<style scoped>
.entry-grid {
  display: grid;
  gap: 18px;
}

.entry-grid--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.entry-grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.entry-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 20px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.entry-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.entry-description {
  margin: 12px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.7;
}

.entry-meta {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 2px;
}

.meta-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--upan-divider) 72%, transparent);
}

.meta-row:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.meta-label {
  font-size: 12px;
  color: var(--upan-soft-text);
  white-space: nowrap;
}

.meta-value {
  font-size: 16px;
  font-weight: 600;
  color: var(--upan-strong-text);
  text-align: right;
}

.meta-value--muted {
  font-size: 13px;
  font-weight: 500;
  color: var(--upan-muted-text);
}

@media (max-width: 960px) {
  .entry-grid--3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .entry-grid--2,
  .entry-grid--3 {
    grid-template-columns: 1fr;
  }
}
</style>
