<!-- 展示文件修改区间和前后文，供审批与历史恢复共用。 -->
<template>
  <div class="changes">
    <small>从第 {{ diff.start + 1 }} 行开始 · {{ diff.before.length }} 行原文 / {{ diff.after.length }} 行新内容</small>
    <pre v-if="diff.before.length" class="removed">{{ diff.before.map(line => '− ' + line).join('\n') }}</pre>
    <pre v-if="diff.after.length" class="added">{{ diff.after.map(line => '+ ' + line).join('\n') }}</pre>
    <p v-else-if="!diff.before.length">两个版本内容相同</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ before: string; after: string }>()
const diff = computed(() => {
  const a = props.before.split('\n')
  const b = props.after.split('\n')
  let start = 0
  let end = 0
  const min = Math.min(a.length, b.length)
  while (start < min && a[start] === b[start]) start++
  while (start + end < min && a[a.length - end - 1] === b[b.length - end - 1]) end++
  return { start, before: a.slice(start, a.length - end), after: b.slice(start, b.length - end) }
})
</script>
<style scoped>
.changes { max-height:45vh; overflow:auto; margin:12px 0 }
small { color:var(--upan-muted-text) }
pre { margin:5px 0; padding:10px; border-radius:8px; white-space:pre-wrap; overflow-wrap:anywhere; font:13px/1.55 monospace }
.added { background:#259a6325; border-left:3px solid #259a63 }
.removed { background:#ce545420; border-left:3px solid #ce5454 }
</style>
