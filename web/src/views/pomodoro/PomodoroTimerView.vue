<!-- 这个文件用于渲染番茄钟的专注计时主界面。 -->
<template>
  <section class="pomodoro-page">
    <section class="timer-stage">
      <div class="timer-copy">
        <n-tag size="small" round :type="phaseTagType">
          第 {{ pomodoroStore.currentCycle }} / {{ pomodoroStore.settings.cycles }} 轮 · {{ pomodoroStore.phaseLabel }}
        </n-tag>
        <h2>{{ stageTitle }}</h2>
        <p>{{ stageDescription }}</p>
      </div>

      <div class="time-panel" :class="`time-panel--${pomodoroStore.phase}`">
        <n-progress
          type="circle"
          :percentage="pomodoroStore.progressPercent"
          :show-indicator="false"
          :height="14"
          :stroke-width="8"
          :color="progressColor"
          rail-color="var(--upan-surface-bg)"
        />
        <div class="time-readout">
          <span class="time-value">{{ remainingText }}</span>
          <span class="time-status">{{ pomodoroStore.statusLabel }}</span>
        </div>
      </div>

      <div class="primary-actions">
        <n-button
          v-if="pomodoroStore.status === 'idle'"
          type="primary"
          size="large"
          @click="handleStart"
        >
          开始专注
        </n-button>
        <n-button
          v-else-if="pomodoroStore.status === 'running'"
          secondary
          size="large"
          @click="pomodoroStore.pause"
        >
          暂停
        </n-button>
        <n-button
          v-else
          type="primary"
          size="large"
          @click="handleResume"
        >
          继续
        </n-button>
        <n-button secondary size="large" :disabled="pomodoroStore.status === 'idle'" @click="pomodoroStore.skipCurrentPhase">
          跳过当前阶段
        </n-button>
        <n-button quaternary size="large" @click="pomodoroStore.reset">
          重置
        </n-button>
      </div>
    </section>

    <aside class="side-panel">
      <section class="panel-block">
        <div class="block-heading">
          <h3>当前节奏</h3>
          <span>{{ rhythmSummary }}</span>
        </div>

        <div class="setting-list">
          <label class="setting-row">
            <span>学习时长</span>
            <n-input-number
              :value="pomodoroStore.settings.focusMinutes"
              :min="1"
              :max="180"
              :disabled="pomodoroStore.status !== 'idle'"
              @update:value="updateFocusMinutes"
            />
          </label>
          <label class="setting-row">
            <span>休息时长</span>
            <n-input-number
              :value="pomodoroStore.settings.restMinutes"
              :min="1"
              :max="60"
              :disabled="pomodoroStore.status !== 'idle'"
              @update:value="updateRestMinutes"
            />
          </label>
          <label class="setting-row">
            <span>循环次数</span>
            <n-input-number
              :value="pomodoroStore.settings.cycles"
              :min="1"
              :max="12"
              :disabled="pomodoroStore.status !== 'idle'"
              @update:value="updateCycles"
            />
          </label>
        </div>
      </section>

      <section class="panel-block">
        <div class="block-heading">
          <h3>提醒</h3>
        </div>

        <label class="switch-row">
          <span class="switch-label">提示音</span>
          <n-switch
            :value="pomodoroStore.settings.soundEnabled"
            @update:value="handleSoundToggle"
          />
        </label>
        <label class="switch-row">
          <span class="switch-label">Windows 通知</span>
          <n-switch
            :value="pomodoroStore.settings.notificationEnabled"
            @update:value="handleNotificationToggle"
          />
        </label>
        <label class="switch-row">
          <span class="switch-label">自动进入下一阶段</span>
          <n-switch
            :value="pomodoroStore.settings.autoStartNextPhase"
            @update:value="(value) => pomodoroStore.updateSettings({ autoStartNextPhase: value })"
          />
        </label>
      </section>

      <section class="panel-block">
        <div class="block-heading">
          <h3>今日反馈</h3>
          <span>{{ lastCompletedText }}</span>
        </div>

        <div class="metric-grid">
          <div class="metric-item">
            <span>完成轮数</span>
            <strong>{{ pomodoroStore.records.completedFocusCount }}</strong>
          </div>
          <div class="metric-item">
            <span>连续轮数</span>
            <strong>{{ pomodoroStore.records.streakCount }}</strong>
          </div>
          <div class="metric-item metric-item--wide">
            <span>累计专注</span>
            <strong>{{ pomodoroStore.records.totalFocusMinutes }} 分钟</strong>
          </div>
        </div>
      </section>
    </aside>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NInputNumber, NProgress, NSwitch, NTag, useMessage } from 'naive-ui'

import { getDesktopBridge } from '../../app/config/desktop'
import { usePomodoroStore } from '../../app/store/pomodoro'
import { playPomodoroSound, unlockPomodoroSound } from '../../app/utils/pomodoro-sound'

const pomodoroStore = usePomodoroStore()
const message = useMessage()

const remainingText = computed(() => formatDuration(pomodoroStore.remainingMs))
const rhythmSummary = computed(() =>
  `${pomodoroStore.settings.focusMinutes} 分钟学习 / ${pomodoroStore.settings.restMinutes} 分钟休息 / ${pomodoroStore.settings.cycles} 轮`,
)
const phaseTagType = computed(() => (pomodoroStore.phase === 'focus' ? 'info' : 'success'))
const progressColor = computed(() => (pomodoroStore.phase === 'focus' ? '#3f6f5f' : '#7d8f47'))
const stageTitle = computed(() => {
  if (pomodoroStore.phase === 'rest') {
    return '休息也是节奏的一部分'
  }

  return pomodoroStore.status === 'idle' ? '准备进入一轮专注' : '保持当前节奏'
})
const stageDescription = computed(() => {
  if (pomodoroStore.phase === 'rest') {
    return '离开屏幕，喝水，活动一下眼睛。'
  }

  return pomodoroStore.status === 'idle'
    ? '确认节奏后直接开始，设置会自动保存到本地。'
    : '把注意力交给当前材料，时间到了会提醒你。'
})
const lastCompletedText = computed(() => {
  if (!pomodoroStore.records.lastCompletedAt) {
    return '今天还没有完成记录'
  }

  return `最近完成：${new Date(pomodoroStore.records.lastCompletedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`
})

function updateFocusMinutes(value: number | null) {
  if (typeof value === 'number') {
    pomodoroStore.updateSettings({ focusMinutes: value })
  }
}

function updateRestMinutes(value: number | null) {
  if (typeof value === 'number') {
    pomodoroStore.updateSettings({ restMinutes: value })
  }
}

function updateCycles(value: number | null) {
  if (typeof value === 'number') {
    pomodoroStore.updateSettings({ cycles: value })
  }
}

function handleStart() {
  warmupSound()
  pomodoroStore.start()
}

function handleResume() {
  warmupSound()
  pomodoroStore.resume()
}

async function handleSoundToggle(value: boolean) {
  pomodoroStore.updateSettings({ soundEnabled: value })

  if (!value) {
    return
  }

  await unlockPomodoroSound()
  const played = await playPomodoroSound()

  if (!played) {
    message.warning('当前环境无法播放提示音。')
  }
}

function warmupSound() {
  if (pomodoroStore.settings.soundEnabled) {
    void unlockPomodoroSound()
  }
}

async function handleNotificationToggle(value: boolean) {
  pomodoroStore.updateSettings({ notificationEnabled: value })

  if (!value) {
    return
  }

  const result = await getDesktopBridge().showNotification({
    title: '番茄钟提醒已开启',
    body: '阶段结束时会发送 Windows 通知。',
    silent: true,
  })

  if (!result.ok) {
    message.warning(result.message || '系统通知未显示，请检查 Windows 通知权限。')
  }
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.ceil(milliseconds / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
</script>

<style scoped>
.pomodoro-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 20px;
  min-height: 100%;
}

.timer-stage,
.side-panel {
  min-width: 0;
}

.timer-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 34px;
  padding: 56px 40px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--upan-page-bg) 86%, white), var(--upan-page-bg));
}

.timer-copy {
  max-width: 560px;
  text-align: center;
}

.timer-copy h2 {
  margin: 16px 0 8px;
  font-size: 30px;
  line-height: 1.2;
}

.timer-copy p {
  margin: 0;
  color: var(--upan-muted-text);
  font-size: 15px;
}

.time-panel {
  position: relative;
  display: grid;
  place-items: center;
  width: 320px;
  height: 320px;
}

.time-panel :deep(.n-progress) {
  width: 100%;
  height: 100%;
}

.time-readout {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.time-value {
  font-size: 68px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0;
}

.time-status {
  color: var(--upan-muted-text);
  font-size: 14px;
}

.primary-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
}

.side-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.panel-block {
  padding: 20px;
  border: 1px solid var(--upan-panel-border);
  border-radius: 8px;
  background: var(--upan-panel-bg);
}

.block-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
}

.block-heading h3 {
  margin: 0;
  font-size: 16px;
}

.block-heading span,
.metric-item span {
  color: var(--upan-muted-text);
  font-size: 12px;
}

.setting-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.setting-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  font-size: 14px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 32px;
}

.switch-label {
  min-width: 0;
  line-height: 32px;
}

.switch-row :deep(.n-switch) {
  flex: 0 0 auto;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.metric-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border-radius: 6px;
  background: var(--upan-surface-bg);
}

.metric-item strong {
  font-size: 24px;
  line-height: 1;
}

.metric-item--wide {
  grid-column: 1 / -1;
}
</style>
