<!-- 这个文件用于渲染 Electron 桌面端的自绘顶部标题栏。 -->
<template>
  <header class="desktop-titlebar">
    <div class="desktop-titlebar-drag">
      <span class="desktop-titlebar-name">Upan</span>
    </div>

    <div class="desktop-titlebar-overlay-space" aria-hidden="true"></div>
  </header>
</template>

<style scoped>
.desktop-titlebar {
  position: relative;
  z-index: 100;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 138px;
  height: var(--upan-desktop-titlebar-height);
  min-height: var(--upan-desktop-titlebar-height);
  color: var(--upan-page-text);
  border-bottom: 1px solid color-mix(in srgb, var(--upan-panel-border) 76%, transparent);
  background: color-mix(in srgb, var(--upan-page-bg) 96%, transparent);
  user-select: none;
}

.desktop-titlebar-drag {
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  padding: 0 14px;
  app-region: drag;
  -webkit-app-region: drag;
}

.desktop-titlebar-name {
  font-size: 13px;
  font-weight: 650;
  line-height: 1;
  color: var(--upan-strong-text);
  letter-spacing: 0;
}

.desktop-titlebar-overlay-space {
  app-region: no-drag;
  -webkit-app-region: no-drag;
}

html[data-theme='dark'] .desktop-titlebar {
  background: color-mix(in srgb, var(--upan-page-bg) 97%, transparent);
}
</style>
