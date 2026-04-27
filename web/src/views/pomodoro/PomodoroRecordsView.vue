<!-- 这个文件用于展示番茄钟的轻量记录和本地设置摘要。 -->
<template>
  <section class="pomodoro-records-page">
    <section class="record-panel summary-panel">
      <div>
        <n-tag size="small" round>今日</n-tag>
        <h2>专注记录</h2>
        <p>这里只保留轻量反馈，帮助你知道今天是否进入过稳定节奏。</p>
      </div>

      <div class="summary-grid">
        <div class="summary-item">
          <span>完成轮数</span>
          <strong>{{ pomodoroStore.records.completedFocusCount }}</strong>
        </div>
        <div class="summary-item">
          <span>当前连续轮数</span>
          <strong>{{ pomodoroStore.records.streakCount }}</strong>
        </div>
        <div class="summary-item summary-item--wide">
          <span>累计专注</span>
          <strong>{{ pomodoroStore.records.totalFocusMinutes }} 分钟</strong>
        </div>
        <div class="summary-item summary-item--wide">
          <span>最近一次专注</span>
          <strong>{{ lastCompletedText }}</strong>
        </div>
      </div>
    </section>

    <section class="record-panel">
      <div class="section-heading">
        <h3>当前节奏</h3>
      </div>

      <div class="rhythm-list">
        <div>
          <span>学习</span>
          <strong>{{ pomodoroStore.settings.focusMinutes }} 分钟</strong>
        </div>
        <div>
          <span>休息</span>
          <strong>{{ pomodoroStore.settings.restMinutes }} 分钟</strong>
        </div>
        <div>
          <span>循环</span>
          <strong>{{ pomodoroStore.settings.cycles }} 轮</strong>
        </div>
      </div>
    </section>

    <section class="record-panel">
      <div class="section-heading">
        <h3>记录管理</h3>
        <span>只影响今天的轻量反馈</span>
      </div>

      <n-popconfirm
        positive-text="重置今日记录"
        negative-text="保留记录"
        @positive-click="pomodoroStore.resetTodayRecords"
      >
        <template #trigger>
          <n-button secondary>重置今日记录</n-button>
        </template>
        今天的完成轮数和连续轮数会清零。
      </n-popconfirm>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NPopconfirm, NTag } from 'naive-ui'

import { usePomodoroStore } from '../../app/store/pomodoro'

const pomodoroStore = usePomodoroStore()

const lastCompletedText = computed(() => {
  if (!pomodoroStore.records.lastCompletedAt) {
    return '暂无记录'
  }

  return new Date(pomodoroStore.records.lastCompletedAt).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
})
</script>

<style scoped>
.pomodoro-records-page {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 0.8fr);
  gap: 18px;
}

.record-panel {
  min-width: 0;
  padding: 22px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: var(--upan-panel-bg);
}

.summary-panel {
  grid-row: span 2;
}

.summary-panel h2 {
  margin: 14px 0 8px;
  font-size: 28px;
}

.summary-panel p,
.section-heading span,
.summary-item span,
.rhythm-list span {
  color: var(--upan-muted-text);
}

.summary-panel p {
  margin: 0 0 24px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.summary-item,
.rhythm-list div {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border-radius: 6px;
  background: var(--upan-surface-bg);
}

.summary-item--wide {
  grid-column: 1 / -1;
}

.summary-item strong {
  font-size: 30px;
  line-height: 1.1;
}

.summary-item--wide strong {
  font-size: 22px;
}

.section-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
}

.section-heading h3 {
  margin: 0;
  font-size: 16px;
}

.rhythm-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.rhythm-list strong {
  font-size: 18px;
}
</style>
