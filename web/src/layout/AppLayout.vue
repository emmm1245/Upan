<!-- 这个文件负责应用的基础布局骨架。 -->
<template>
  <div class="app-shell">
    <aside class="app-sider">
      <div class="brand-block">
        <div class="brand">Upan</div>
        <n-text depth="3" class="brand-subtitle">智能学习工作台</n-text>
      </div>

      <n-scrollbar class="module-menu-scrollbar" trigger="hover" :size="6">
        <n-menu
          :value="activeModuleKey"
          :options="menuOptions"
          class="module-menu"
          @update:value="handleModuleChange"
        />
      </n-scrollbar>

      <div v-if="currentHighFrequencyWord" class="high-frequency-word">
        <n-text
          class="high-frequency-word-text high-frequency-word-title"
          :title="currentHighFrequencyWord.word"
        >
          {{ currentHighFrequencyWord.word }}
        </n-text>
        <n-text
          depth="3"
          class="high-frequency-word-text high-frequency-word-translate"
          :title="currentHighFrequencyWord.translate"
        >
          {{ currentHighFrequencyWord.translate }}
        </n-text>
      </div>
    </aside>

    <div class="main-layout">
      <header class="app-header" :class="{ 'app-header-no-tabs': currentTabs.length === 0 }">
        <div class="header-top">
          <div class="header-meta">
            <n-text class="header-title">{{ currentModule?.label ?? 'Upan' }}</n-text>
          </div>

          <div class="header-actions">
            <n-button
              secondary
              size="small"
              :loading="uiStore.pendingDesktopAction === 'open-logs-directory'"
              @click="handleOpenLogsDirectory"
            >
              打开日志目录
            </n-button>
            <AppDayNightThemeSwitchLocal
              :value="uiStore.isDarkMode"
              aria-label="切换深色模式"
              @update:value="uiStore.setDarkMode"
            />
          </div>
        </div>

        <n-tabs
          v-if="currentTabs.length > 0"
          type="line"
          animated
          :value="currentTabKey"
          class="module-tabs"
          @update:value="handleTabChange"
        >
          <n-tab-pane
            v-for="tab in currentTabs"
            :key="tab.key"
            :name="tab.key"
            :tab="tab.label"
          />
        </n-tabs>
      </header>

      <main class="app-content" :class="{ 'app-content-fixed': isFixedContentRoute }">
        <div class="content-inner">
          <router-view v-slot="{ Component }">
            <component :is="Component" class="route-view" />
          </router-view>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NButton,
  NMenu,
  NScrollbar,
  NTabPane,
  NTabs,
  NText,
  type MenuOption,
  useMessage,
} from 'naive-ui'

import { getDesktopBridge } from '../app/config/desktop'
import {
  findModuleByPath,
  findTabByKey,
  getDefaultTabKey,
  studyModules,
  type StudyModule,
} from '../app/config/modules'
import { usePomodoroStore } from '../app/store/pomodoro'
import { useGenericModulesStore } from '../app/store/generic-modules'
import { useGlobalSettingsStore } from '../app/store/global-settings'
import { useEnglishHighFrequencyWordStore } from '../app/store/english-high-frequency-word'
import { useUiStore } from '../app/store/ui'
import AppDayNightThemeSwitchLocal from '../components/AppDayNightThemeSwitchLocal.vue'

const route = useRoute()
const router = useRouter()
const uiStore = useUiStore()
const pomodoroStore = usePomodoroStore()
const genericModulesStore = useGenericModulesStore()
const globalSettingsStore = useGlobalSettingsStore()
const highFrequencyWordStore = useEnglishHighFrequencyWordStore()
const message = useMessage()

const routeTabKey = computed(() => (typeof route.query.tab === 'string' ? route.query.tab : null))

watch(
  () => [route.path, routeTabKey.value] as const,
  ([path, tabKey]) => {
    uiStore.syncByRoute(path, tabKey)
  },
  { immediate: true },
)

onMounted(() => {
  highFrequencyWordStore.activate()
  void genericModulesStore.loadModules()
})

onUnmounted(() => {
  highFrequencyWordStore.deactivate()
})

const allModules = computed(() => globalSettingsStore.orderModules([
  ...studyModules,
  ...genericModulesStore.runtimeModules,
]))

const currentModule = computed(() => findRuntimeModuleByPath(route.path) ?? uiStore.activeModule ?? findModuleByPath(route.path))

const currentTabs = computed(() => currentModule.value?.tabs ?? [])

const activeModuleKey = computed(() => currentModule.value?.key)

const currentTabKey = computed(() => {
  const matchedTab = findTabByKey(currentModule.value, uiStore.activeTabKey)

  return matchedTab?.key ?? getDefaultTabKey(currentModule.value)
})

const currentHighFrequencyWord = computed(() => highFrequencyWordStore.currentWord)

const menuOptions = computed<MenuOption[]>(() => allModules.value.filter((module) => globalSettingsStore.isModuleVisible(module.key)).map((module) => ({
  key: module.key,
  label: getModuleMenuLabel(module),
})))

function handleModuleChange(moduleKey: string) {
  const targetModule = allModules.value.find((module) => module.key === moduleKey)

  if (targetModule) {
    const defaultTabKey = getDefaultTabKey(targetModule)

    uiStore.setActiveModule(targetModule.path)
    uiStore.setActiveTab(defaultTabKey)

    if (targetModule.immersive || targetModule.tabs.length === 0) {
      void router.push({
        path: targetModule.path,
      })
      return
    }

    void router.push({
      path: targetModule.path,
      query: { tab: defaultTabKey },
    })
  }
}

function findRuntimeModuleByPath(path: string) {
  return genericModulesStore.findRuntimeModuleByPath(path)
}

function handleTabChange(tabKey: string) {
  uiStore.setActiveTab(tabKey)

  void router.replace({
    path: currentModule.value?.path ?? route.path,
    query: {
      ...route.query,
      tab: tabKey,
    },
  })
}

async function handleOpenLogsDirectory() {
  const desktopBridge = getDesktopBridge()

  uiStore.setPendingDesktopAction('open-logs-directory')

  try {
    const result = await desktopBridge.openLogsDirectory()

    if (!result.ok) {
      throw new Error(result.message || '打开日志目录失败。')
    }
  } catch (error) {
    message.error(error instanceof Error ? error.message : '打开日志目录失败。')
  } finally {
    uiStore.setPendingDesktopAction('')
  }
}

function getModuleMenuLabel(module: StudyModule) {
  if (module.key !== 'pomodoro' || pomodoroStore.status === 'idle') {
    return module.label
  }

  return `${module.label} · ${pomodoroMenuStatus.value}`
}

const pomodoroMenuStatus = computed(() => {
  if (pomodoroStore.status === 'paused') {
    return '暂停'
  }

  return formatMenuDuration(pomodoroStore.remainingMs)
})

const isFixedContentRoute = computed(() => currentModule.value?.key === 'math' && currentTabKey.value === 'solver')

function formatMenuDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
</script>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  width: 100%;
  height: var(--upan-app-viewport-height);
  overflow: hidden;
}

.app-sider {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 22px 10px 12px;
  border-right: 1px solid var(--upan-panel-border);
  background: var(--upan-page-bg);
  box-shadow: 1px 0 0 rgba(17, 17, 17, 0.04);
  overflow: hidden;
}

.main-layout {
  display: flex;
  flex-direction: column;
  height: var(--upan-app-viewport-height);
  min-height: 0;
  background: transparent;
  overflow: hidden;
}

.brand-block {
  margin-bottom: 24px;
  padding: 2px 10px 0;
}

.brand {
  margin-bottom: 4px;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.brand-subtitle {
  display: block;
  font-size: 12px;
}

.app-header {
  z-index: 10;
  flex-shrink: 0;
  padding: 14px 20px 0;
  border-bottom: 1px solid var(--upan-panel-border);
  background: color-mix(in srgb, var(--upan-page-bg) 92%, transparent);
  backdrop-filter: blur(8px);
}

.app-header-no-tabs {
  padding-bottom: 14px;
}

.header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}

.header-meta {
  min-width: 0;
}

.header-title {
  display: block;
  font-size: 20px;
  font-weight: 600;
}

.header-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: fit-content;
  flex-shrink: 0;
}

.module-menu-scrollbar {
  flex: 1;
  min-height: 0;
}

.module-menu {
  padding: 4px 0;
}

.high-frequency-word {
  flex-shrink: 0;
  padding: 10px 11px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 8px;
  background: var(--upan-surface-bg);
}

.high-frequency-word-text {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.high-frequency-word-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
}

.high-frequency-word-translate {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.35;
}

.module-tabs {
  margin-bottom: -1px;
}

.app-content {
  background: transparent;
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px 20px 24px;
}

.app-content-fixed {
  display: flex;
  overflow: hidden;
}

.content-inner {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.app-content-fixed .content-inner {
  height: 100%;
}

.route-view {
  flex: 1;
  min-height: 0;
}

@media (max-width: 768px) {
  .app-shell {
    grid-template-columns: 64px minmax(0, 1fr);
  }

  .app-sider {
    padding: 16px 8px;
  }

  .brand-block {
    display: none;
  }

  .high-frequency-word {
    display: none;
  }

  .app-header {
    padding: 12px 14px 0;
  }

  .header-top {
    flex-direction: column;
    align-items: stretch;
  }

  .header-actions {
    align-self: flex-end;
  }

  .content-inner {
    min-height: auto;
  }
}
</style>
