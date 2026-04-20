<!-- 这个文件用于渲染全局 PDF 阅读停靠条，并支持快速返回阅读页。 -->
<template>
  <transition name="reader-dock-fade">
    <aside v-if="isVisible" class="reader-dock" @click="handleResume">
      <div class="reader-dock-tab">
        <span class="tab-tip">书签</span>
      </div>

      <div class="reader-dock-panel">
        <span class="reader-dock-label">继续阅读</span>
        <strong class="reader-dock-title">{{ displayBookName }}</strong>
      </div>
    </aside>
  </transition>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useBookshelfReaderDockStore } from '../../app/store/bookshelf-reader-dock'

const route = useRoute()
const router = useRouter()
const dockStore = useBookshelfReaderDockStore()

const isVisible = computed(() => (
  dockStore.docked
  && dockStore.hasActiveSession
  && !route.path.startsWith('/bookshelf/books/')
))
const displayBookName = computed(() => (dockStore.session?.bookName ?? '').slice(0, 4))

function handleResume() {
  if (!dockStore.session?.bookId) {
    return
  }

  dockStore.resumeReader()
  void router.push(`/bookshelf/books/${dockStore.session.bookId}?tab=overview`)
}
</script>

<style scoped>
.reader-dock {
  position: fixed;
  top: 50%;
  right: 0;
  z-index: 35;
  display: flex;
  align-items: center;
  width: 30px;
  height: 92px;
  overflow: hidden;
  border: 1px solid var(--upan-panel-border);
  border-right: 0;
  border-radius: 16px 0 0 16px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
  transform: translateY(-50%);
  cursor: pointer;
  user-select: none;
  color: var(--upan-strong-text);
  transition: width 0.18s ease, transform 0.18s ease;
}

.reader-dock:hover {
  width: 122px;
  transform: translateY(-50%) translateX(-2px);
}

.reader-dock-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 100%;
  flex: 0 0 30px;
  background: color-mix(in srgb, var(--upan-panel-bg) 82%, var(--upan-page-bg));
}

.tab-tip {
  color: var(--upan-muted-text);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.08em;
  writing-mode: vertical-rl;
  text-orientation: mixed;
}

.reader-dock-panel {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 0 14px 0 10px;
  opacity: 0;
  transition:
    opacity 0.14s ease,
    transform 0.18s ease;
  transform: translateX(6px);
}

.reader-dock-label {
  color: var(--upan-soft-text);
  font-size: 10px;
  line-height: 1;
  white-space: nowrap;
}

.reader-dock-title {
  color: var(--upan-strong-text);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;
}

.reader-dock:hover .reader-dock-panel {
  opacity: 1;
  transform: translateX(0);
}

.reader-dock-fade-enter-active,
.reader-dock-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.reader-dock-fade-enter-from,
.reader-dock-fade-leave-to {
  opacity: 0;
  transform: translate(18px, -50%);
}
</style>
