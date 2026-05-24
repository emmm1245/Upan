// 这个文件负责定义前端模块路由。
import { createRouter, createWebHistory } from 'vue-router'

import { defaultModulePath, findModuleByPath, getDefaultTabKey } from '../config/modules'
import BookshelfView from '../../views/bookshelf/BookshelfView.vue'
import CalendarView from '../../views/calendar/CalendarView.vue'
import EnglishView from '../../views/english/EnglishView.vue'
import GenericModuleView from '../../views/generic/GenericModuleView.vue'
import MathView from '../../views/math/MathView.vue'
import PetView from '../../views/pet/PetView.vue'
import PetWindowApp from '../../modules/pet/window/PetWindowApp.vue'
import PomodoroView from '../../views/pomodoro/PomodoroView.vue'
import UAgentWorkbenchView from '../../views/uagent/UAgentWorkbenchView.vue'
import SettingsView from '../../views/setting/SettingsView.vue'
import AboutView from '../../views/about/AboutView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: defaultModulePath },
    { path: '/english', component: EnglishView },
    { path: '/english/notebook', component: EnglishView },
    { path: '/english/articles', component: EnglishView },
    { path: '/english/articles/:articleId', component: EnglishView },
    {
      path: '/english/article-preview',
      redirect: () => ({
        path: '/english',
        query: { tab: 'article' },
      }),
    },
    { path: '/math', component: MathView },
    { path: '/math/mistakes-book', component: MathView },
    { path: '/math/points-book', component: MathView },
    { path: '/math/tags-manage', component: MathView },
    { path: '/bookshelf', component: BookshelfView },
    { path: '/bookshelf/books/:bookId', component: BookshelfView },
    { path: '/bookshelf/notebooks/:notebookId', component: BookshelfView },
    { path: '/pomodoro', component: PomodoroView },
    { path: '/calendar', component: CalendarView },
    { path: '/pet', component: PetView },
    { path: '/pet-window', component: PetWindowApp },
    { path: '/generic/:moduleId', component: GenericModuleView },
    { path: '/generic/:moduleId/mistakes-book', component: GenericModuleView },
    { path: '/generic/:moduleId/points-book', component: GenericModuleView },
    { path: '/generic/:moduleId/tags-manage', component: GenericModuleView },
    { path: '/uagent', component: UAgentWorkbenchView },
    { path: '/settings', component: SettingsView },
    { path: '/about', component: AboutView },
  ],
})

router.beforeEach((to) => {
  const currentModule = findModuleByPath(to.path)

  if (to.path.startsWith('/generic/')) {
    const tabKey = typeof to.query.tab === 'string' ? to.query.tab : null
    const hasMatchedTab = ['overview', 'mistakes', 'points', 'batch', 'sensitivity'].includes(tabKey ?? '')

    if (to.path.includes('/mistakes-book') || to.path.includes('/points-book') || to.path.includes('/tags-manage') || hasMatchedTab) {
      return true
    }

    return {
      path: to.path,
      query: {
        ...to.query,
        tab: 'overview',
      },
      replace: true,
    }
  }

  if (!currentModule) {
    return true
  }

  if (currentModule.immersive || currentModule.tabs.length === 0) {
    return true
  }

  const tabKey = typeof to.query.tab === 'string' ? to.query.tab : null
  const hasMatchedTab = currentModule.tabs.some((tab) => tab.key === tabKey)

  if (hasMatchedTab) {
    return true
  }

  const defaultTabKey = currentModule.key === 'bookshelf' && to.path.startsWith('/bookshelf/notebooks/')
    ? 'notes'
    : getDefaultTabKey(currentModule)

  return {
    path: to.path,
    query: {
      ...to.query,
      tab: defaultTabKey,
    },
    replace: true,
  }
})

export default router
