<!-- 这个文件负责按当前英语模块路由和标签渲染对应页面。 -->
<template>
  <KeepAlive>
    <component :is="currentView" />
  </KeepAlive>
</template>

<script setup lang="ts">
import { computed, KeepAlive } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import EnglishArticleCollectionView from './EnglishArticleCollectionView.vue'
import EnglishArticleDetailView from './EnglishArticleDetailView.vue'
import EnglishArticleGenerateView from './EnglishArticleGenerateView.vue'
import EnglishDictationView from './EnglishDictationView.vue'
import EnglishNotebookView from './EnglishNotebookView.vue'
import EnglishOverviewView from './EnglishOverviewView.vue'
import EnglishWordLookupView from './EnglishWordLookupView.vue'
import EnglishWordReviewView from './EnglishWordReviewView.vue'
import EnglishWordRecordView from './EnglishWordRecordView.vue'

const route = useRoute()
const englishModule = studyModules.find((module) => module.key === 'english')!

const currentView = computed(() => {
  if (route.path === '/english/notebook') {
    return EnglishNotebookView
  }

  if (route.path === '/english/articles') {
    return EnglishArticleCollectionView
  }

  if (route.path.startsWith('/english/articles/')) {
    return EnglishArticleDetailView
  }

  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : englishModule.tabs[0]?.key

  if (tabKey === 'query') {
    return EnglishWordLookupView
  }

  if (tabKey === 'review') {
    return EnglishWordReviewView
  }

  if (tabKey === 'dictation') {
    return EnglishDictationView
  }

  if (tabKey === 'words') {
    return EnglishWordRecordView
  }

  if (tabKey === 'article') {
    return EnglishArticleGenerateView
  }

  return EnglishOverviewView
})
</script>
