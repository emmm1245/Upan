<!-- 这个文件是 408 模块的占位页面。 -->
<template>
  <module-placeholder
    :module="cs408Module"
    description="这里先保留为 408 模块的内容区域，后续再逐步填充。"
  />
</template>

<script setup lang="ts">
import ModulePlaceholder from '../shared/ModulePlaceholder.vue'
import { studyModules } from '../../app/config/modules'

const cs408Module = studyModules.find((module) => module.key === 'cs408')!
</script>
