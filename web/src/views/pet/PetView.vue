<!-- 这个文件负责渲染智能伙伴模块当前页面。 -->
<template>
  <KeepAlive>
    <component :is="currentView" />
  </KeepAlive>
</template>

<script setup lang="ts">
import { computed, KeepAlive } from 'vue'
import { useRoute } from 'vue-router'

import { studyModules } from '../../app/config/modules'
import PetOverviewView from './PetOverviewView.vue'
import PetSettingsView from './PetSettingsView.vue'

const route = useRoute()
const petModule = studyModules.find((module) => module.key === 'pet')!

const currentView = computed(() => {
  const tabKey = typeof route.query.tab === 'string' ? route.query.tab : petModule.tabs[0]?.key

  if (tabKey === 'settings') {
    return PetSettingsView
  }

  return PetOverviewView
})
</script>
