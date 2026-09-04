<!-- 这个文件是前端应用的根组件。 -->
<template>
  <router-view v-if="isPetWindowRoute" />
  <n-config-provider v-else :theme="naiveTheme" :theme-overrides="themeOverrides">
    <n-dialog-provider>
      <n-message-provider>
        <n-global-style />
        <div class="app-root-shell" :class="{ 'app-root-shell--desktop': isDesktop }">
          <DesktopTitleBar v-if="isDesktop" />
          <div class="app-root-body">
            <transition name="app-shell-switch" mode="out-in">
              <router-view v-if="isImmersiveRoute" key="immersive-route" />
              <app-layout v-else key="standard-layout" />
            </transition>
          </div>
          <BookshelfReaderDock />
          <CalendarReminderRuntime />
          <EnglishMaimemoSyncRuntime />
          <PomodoroRuntime />
          <PetRuntime />
        </div>
      </n-message-provider>
    </n-dialog-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NConfigProvider,
  darkTheme,
  NDialogProvider,
  NGlobalStyle,
  NMessageProvider,
  type GlobalThemeOverrides,
} from 'naive-ui'

import { useBookshelfReaderDockStore } from './app/store/bookshelf-reader-dock'
import BookshelfReaderDock from './components/bookshelf/BookshelfReaderDock.vue'
import CalendarReminderRuntime from './components/calendar/CalendarReminderRuntime.vue'
import DesktopTitleBar from './components/desktop/DesktopTitleBar.vue'
import EnglishMaimemoSyncRuntime from './components/english/EnglishMaimemoSyncRuntime.vue'
import PomodoroRuntime from './components/pomodoro/PomodoroRuntime.vue'
import PetRuntime from './modules/pet/runtime/PetRuntime.vue'
import { useUiStore } from './app/store/ui'
import AppLayout from './layout/AppLayout.vue'

const route = useRoute()
const router = useRouter()
const uiStore = useUiStore()
const dockStore = useBookshelfReaderDockStore()
const isDesktop = computed(() => typeof window !== 'undefined' && window.upanDesktop?.isDesktop === true)
const isPetWindowRoute = computed(() => route.path.startsWith('/pet-window'))
const isImmersiveRoute = computed(() => (
  route.path.startsWith('/bookshelf/books/')
  || route.path.startsWith('/bookshelf/notebooks/')
  || route.path.startsWith('/uagent')
))

const naiveTheme = computed(() => (uiStore.isDarkMode ? darkTheme : null))

const lightThemeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#111111',
    primaryColorHover: '#2a2a2a',
    primaryColorPressed: '#000000',
    borderColor: '#d9d9d4',
    cardColor: '#ffffff',
    bodyColor: '#f7f7f5',
    textColorBase: '#111111',
  },
  Layout: {
    color: '#f7f7f5',
    siderColor: '#ffffff',
    headerColor: 'rgba(255, 255, 255, 0.92)',
  },
  Menu: {
    itemColorActive: '#111111',
    itemTextColorActive: '#ffffff',
    itemTextColorActiveHover: '#ffffff',
    itemTextColorActiveCollapsed: '#ffffff',
    itemColorActiveHover: '#111111',
    itemColorHover: '#f1f1ee',
    itemTextColorHover: '#111111',
  },
  Tabs: {
    tabTextColorActiveLine: '#111111',
    barColor: '#111111',
  },
  Switch: {
    railColor: '#e5e5e5',
    railColorActive: '#111111',
    buttonColor: '#ffffff',
  },
  Radio: {
    buttonColorActive: '#111111',
    buttonTextColorActive: '#ffffff',
    buttonBorderColorActive: '#111111',
    buttonBoxShadowHover: 'inset 0 0 0 1px #111111',
  },
}

const darkThemeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#e8e4da',
    primaryColorHover: '#f5f0e6',
    primaryColorPressed: '#d8d2c5',
    primaryColorSuppl: '#c7c0b1',
    bodyColor: '#141414',
    cardColor: '#1c1c1c',
    modalColor: '#1c1c1c',
    popoverColor: '#1c1c1c',
    borderColor: '#2c2c2c',
    dividerColor: '#2c2c2c',
    textColorBase: '#f3efe6',
  },
  Layout: {
    color: '#141414',
    siderColor: '#181818',
    headerColor: 'rgba(24, 24, 24, 0.9)',
  },
  Menu: {
    itemColorHover: '#232323',
    itemTextColorHover: '#f3efe6',
    itemColorActive: '#f1ece2',
    itemColorActiveHover: '#f1ece2',
    itemTextColorActive: '#111111',
    itemTextColorActiveHover: '#111111',
    itemTextColorActiveCollapsed: '#111111',
  },
  Tabs: {
    tabTextColorActiveLine: '#f3efe6',
    barColor: '#f1ece2',
  },
  Switch: {
    railColor: '#4a4a4a',
    railColorActive: '#f5f5f5',
    buttonColor: '#ffffff',
  },
}

const themeOverrides = computed(() =>
  uiStore.isDarkMode ? darkThemeOverrides : lightThemeOverrides,
)

watchEffect(() => {
  if (typeof document === 'undefined') {
    return
  }

  document.documentElement.dataset.theme = uiStore.isDarkMode ? 'dark' : 'light'
  document.documentElement.dataset.desktop = isDesktop.value ? 'true' : 'false'
  document.documentElement.dataset.petWindow = isPetWindowRoute.value ? 'true' : 'false'

  if (!isPetWindowRoute.value) {
    void window.upanDesktop?.setTitleBarTheme({ isDarkMode: uiStore.isDarkMode })
  }
})

const removeAfterEachHook = router.afterEach((to, from) => {
  dockStore.captureRouteTransition(to, from)
})

onBeforeUnmount(() => {
  removeAfterEachHook()
})
</script>

<style scoped>
.app-root-shell {
  width: 100%;
  height: 100vh;
  min-height: 0;
  overflow: hidden;
}

.app-root-shell--desktop {
  --upan-app-viewport-height: calc(100vh - var(--upan-desktop-titlebar-height));
  display: flex;
  flex-direction: column;
}

.app-root-body {
  min-height: 0;
}

.app-root-shell--desktop .app-root-body {
  flex: 1;
}

.app-shell-switch-enter-active,
.app-shell-switch-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.app-shell-switch-enter-from,
.app-shell-switch-leave-to {
  opacity: 0;
  transform: translateX(18px) scale(0.992);
}
</style>
