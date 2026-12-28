<!-- 从输入栏切换当前会话或整个项目的工具审批方式。 -->
<template>
  <n-popover v-model:show="open" trigger="click" placement="top-start" :show-arrow="false" :style="{ padding:'6px', borderRadius:'17px' }">
    <template #trigger>
      <button class="approval-trigger" type="button" aria-label="审批方式" :aria-expanded="open" :disabled="busy">
        {{ choices.find(item => item.value === mode)?.title ?? '请求批准' }}
      </button>
    </template>
    <section class="approvals" @keydown.esc="open = false">
      <header>如何批准操作？<span>{{ project ? '整个项目' : '仅此会话' }}</span></header>
      <button v-for="item in choices" :key="item.value" type="button" :aria-pressed="mode === item.value"
        @click="open = false; emit('change', item.value)">
        <span>{{ item.title }}<small>{{ item.description }}</small></span>
        <CheckmarkOutline v-if="mode === item.value" />
      </button>
      <footer>访问外部路径须单独授权，默认仅本轮只读。执行代码和调用外部工具仍需确认。</footer>
    </section>
  </n-popover>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { NPopover } from 'naive-ui'
import { CheckmarkOutline } from '@vicons/ionicons5'

const props = defineProps<{ mode?: string; busy?: boolean; project?: { folder: string } }>()
const emit = defineEmits<{ change: [mode: string] }>()
const open = ref(false)
const choices = computed(() => [
  { value: 'review', title: '请求批准', description: '每次新建或修改文件前询问' },
  { value: 'auto', title: '帮我批准', description: props.project?.folder ? '自动新建文件，覆盖本地文件前询问' : '自动写入应用内工作文件' },
  { value: 'read', title: '只读', description: '禁止写入工作文件、执行代码和外部调用' },
])
</script>

<style scoped>
button { border:0; background:transparent; font:inherit; cursor:pointer; color:inherit; border-radius:12px }
.approval-trigger { color:var(--upan-muted-text); white-space:nowrap; font-size:13px; font-weight:550; padding:5px 8px; flex:none }
button:hover,.approval-trigger[aria-expanded=true] { background:color-mix(in srgb,currentColor 7%,transparent) }
.approvals { width:min(326px,84vw); color:var(--upan-strong-text) }
header,footer,small { font-size:12px; color:var(--upan-muted-text); font-weight:400 }
header,footer { padding:7px 11px }
header,.approvals button { display:flex; align-items:center; justify-content:space-between }
.approvals button { width:100%; text-align:left; padding:8px 11px; font-weight:550 }
small { display:block; margin-top:2px }
svg { width:18px; flex:none }
</style>
