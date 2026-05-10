<!-- 这个文件用于复用书架沉浸式工作区的页面外壳和主体布局。 -->
<template>
  <section class="workspace-page">
    <div v-if="$slots.alert" class="workspace-alert">
      <slot name="alert" />
    </div>

    <header class="workspace-toolbar">
      <slot name="toolbar" />
    </header>

    <main class="workspace-main">
      <slot />
    </main>
  </section>
</template>

<style scoped>
.workspace-page {
  position: relative;
  min-height: var(--upan-app-viewport-height);
  background:
    linear-gradient(180deg, var(--upan-page-bg-gradient-start) 0%, var(--upan-page-bg-gradient-end) 100%);
}

.workspace-alert {
  padding: 24px 24px 0;
}

.workspace-toolbar {
  position: sticky;
  top: 0;
  z-index: 20;
  padding: 18px 24px 14px;
  border-bottom: 1px solid var(--upan-divider);
  backdrop-filter: blur(14px);
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.workspace-main {
  position: relative;
  height: calc(var(--upan-app-viewport-height) - 88px);
}

@media (max-width: 1100px) {
  .workspace-toolbar {
    padding: 16px 16px 12px;
  }
}
</style>
