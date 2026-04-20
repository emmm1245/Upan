<!-- 这个文件是政治模块的占位页面。 -->
<template>
  <module-placeholder
    :module="politicsModule"
    description="这里先保留为政治模块的内容区域，后续再逐步填充。"
  />
</template>

<script setup lang="ts">
import ModulePlaceholder from '../shared/ModulePlaceholder.vue'
import { studyModules } from '../../app/config/modules'

const politicsModule = studyModules.find((module) => module.key === 'politics')!
</script>
