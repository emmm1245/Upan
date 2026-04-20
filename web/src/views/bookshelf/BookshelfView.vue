<!-- 这个文件负责按当前书架模块路由渲染总览页或阅读页。 -->
<template>
  <component :is="currentView" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

import BookshelfNotesOverviewView from './BookshelfNotesOverviewView.vue'
import BookshelfNotebookView from './BookshelfNotebookView.vue'
import BookshelfOverviewView from './BookshelfOverviewView.vue'
import BookshelfReaderView from './BookshelfReaderView.vue'

const route = useRoute()

const currentView = computed(() => (
  route.path.startsWith('/bookshelf/books/')
    ? BookshelfReaderView
    : route.path.startsWith('/bookshelf/notebooks/')
      ? BookshelfNotebookView
      : route.query.tab === 'notes'
        ? BookshelfNotesOverviewView
        : BookshelfOverviewView
))
</script>
