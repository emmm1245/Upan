<!-- 这个文件负责应用的基础布局骨架。 -->
<template>
  <n-layout has-sider class="app-shell">
    <n-layout-sider
      bordered
      collapse-mode="width"
      :collapsed-width="64"
      :width="236"
      content-style="padding: 24px 14px;"
      class="app-sider"
    >
      <div class="brand-block">
        <div class="brand">Upan</div>
        <n-text depth="3" class="brand-subtitle">考研智能工作台</n-text>
      </div>

      <n-menu
        :value="activeModuleKey"
        :options="menuOptions"
        class="module-menu"
        @update:value="handleModuleChange"
      />
    </n-layout-sider>

    <n-layout class="main-layout">
      <n-layout-header bordered class="app-header">
        <div class="header-top">
          <div class="header-meta">
            <n-text class="header-title">{{ currentModule?.label ?? 'Upan' }}</n-text>
            <n-text class="header-tab-label">{{ currentTab?.label ?? '总览' }}</n-text>
            <n-text depth="3" class="header-description">
              {{ currentTab?.description ?? '当前先完成结构骨架，模块内容后续逐步补齐。' }}
            </n-text>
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
      </n-layout-header>

      <n-layout-content content-style="padding: 24px;" class="app-content">
        <div class="content-inner">
          <router-view v-slot="{ Component }">
            <component :is="Component" class="route-view" />
          </router-view>
        </div>
      </n-layout-content>
    </n-layout>
  </n-layout>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NButton,
  NLayout,
  NLayoutContent,
  NLayoutHeader,
  NLayoutSider,
  NMenu,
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
} from '../app/config/modules'
import { useUiStore } from '../app/store/ui'
import AppDayNightThemeSwitchLocal from '../components/AppDayNightThemeSwitchLocal.vue'

const route = useRoute()
const router = useRouter()
const uiStore = useUiStore()
const message = useMessage()

const routeTabKey = computed(() => (typeof route.query.tab === 'string' ? route.query.tab : null))

watch(
  () => [route.path, routeTabKey.value] as const,
  ([path, tabKey]) => {
    uiStore.syncByRoute(path, tabKey)
  },
  { immediate: true },
)

const currentModule = computed(() => uiStore.activeModule ?? findModuleByPath(route.path))

const currentTabs = computed(() => currentModule.value?.tabs ?? [])

const activeModuleKey = computed(() => currentModule.value?.key)

const currentTabKey = computed(() => {
  const matchedTab = findTabByKey(currentModule.value, uiStore.activeTabKey)

  return matchedTab?.key ?? getDefaultTabKey(currentModule.value)
})

const currentTab = computed(
  () => uiStore.activeTab ?? findTabByKey(currentModule.value, currentTabKey.value),
)

const menuOptions: MenuOption[] = studyModules.map((module) => ({
  key: module.key,
  label: module.label,
}))

function handleModuleChange(moduleKey: string) {
  const targetModule = studyModules.find((module) => module.key === moduleKey)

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
</script>

<style scoped>
.app-shell {
  min-height: 100vh;
}

.app-sider {
  box-shadow: 1px 0 0 rgba(17, 17, 17, 0.04);
}

.main-layout {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: transparent;
}

.brand-block {
  margin-bottom: 28px;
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
  position: sticky;
  top: 0;
  z-index: 10;
  padding: 18px 24px 0;
  backdrop-filter: blur(8px);
}

.header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
}

.header-meta {
  min-width: 0;
}

.header-title {
  display: block;
  font-size: 20px;
  font-weight: 600;
}

.header-tab-label {
  display: block;
  margin-top: 6px;
  font-size: 13px;
  font-weight: 600;
}

.header-description {
  display: block;
  margin-top: 4px;
  font-size: 13px;
  max-width: 720px;
}

.header-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: fit-content;
  flex-shrink: 0;
}

.module-menu {
  padding: 4px 0;
}

.module-tabs {
  margin-bottom: -1px;
}

.app-content {
  background: transparent;
  flex: 1;
  min-height: 0;
}

.content-inner {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  height: calc(100vh - 122px);
}

.route-view {
  flex: 1;
  min-height: 0;
}

@media (max-width: 768px) {
  .app-header {
    padding: 16px 16px 0;
  }

  .header-top {
    flex-direction: column;
  }

  .header-actions {
    align-self: flex-end;
  }

  .content-inner {
    min-height: auto;
  }
}
</style>
