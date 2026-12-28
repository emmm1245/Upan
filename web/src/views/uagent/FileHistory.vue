<!-- 对比工作文本的旧版和当前内容，确认后按当前版本号恢复。 -->
<template>
  <button class="history" title="版本历史" @click="show()">历史</button>
  <n-modal v-if="data" :show="true" preset="card" :title="'版本历史 · ' + path" style="width:min(680px,94vw)" @update:show="data = undefined">
    <template v-if="data.versions.length">
      <n-select :value="data.version" :options="data.versions.map(v => ({ value:v.id, label:formatDateTime(v.time) + ' 修改前 · ' + v.size + ' B' }))" @update:value="show" />
      <p>恢复预览 · 红色将移除，绿色将写入</p>
      <FileChanges :before="data.current" :after="data.previous" />
      <n-button type="primary" :disabled="data.current === data.previous || restoring" @click="restore">恢复此版本</n-button>
    </template>
    <p v-else>还没有修改记录。覆盖文本前会自动保存旧版。</p>
  </n-modal>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NModal, NSelect, useDialog, useMessage } from 'naive-ui'
import { apiClient } from '../../app/api/client'
import { getErrorMessage } from '../../app/utils/error'
import { formatDateTime } from '../../app/utils/date'
import FileChanges from './FileChanges.vue'

const props = defineProps<{ scope:string; path:string }>()
const emit = defineEmits<{ restored: [] }>()
const data = ref<{ versions: { id:number; time:string; size:number }[]; version:number; previous:string; current:string; revision:string }>()
const dialog = useDialog()
const message = useMessage()
const restoring = ref(false)
const url = '/uagent/files/' + props.scope
let request = 0
async function show(version?: number) {
  const id = ++request
  try {
    const result = await apiClient.get(url + '/versions', { params: { path:props.path, version } })
    if (id === request) data.value = result.data
  } catch (error) { message.error(getErrorMessage(error, '无法读取历史版本')) }
}
function restore() {
  if (!data.value) return
  const { version, revision } = data.value
  dialog.warning({
    title: '恢复文件', content: '将覆盖「' + props.path + '」。当前内容也会保留在历史中。',
    positiveText: '确认恢复', negativeText: '取消',
    onPositiveClick: async () => {
      restoring.value = true
      try {
        await apiClient.post(url + '/restore', { path:props.path, version, revision })
        data.value = undefined
        message.success('已恢复文件')
        emit('restored')
      } catch (error) { message.error(getErrorMessage(error, '恢复失败，请重新查看版本')) }
      finally { restoring.value = false }
    },
  })
}
</script>
<style scoped>
.history { border:0; background:none; color:var(--upan-muted-text); cursor:pointer; white-space:nowrap; font-size:12px }
.history:hover { color:var(--upan-strong-text) }
</style>
