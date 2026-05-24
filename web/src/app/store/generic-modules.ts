// 这个文件用于管理用户自定义通用模块及其运行时模块配置。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  createGenericModule,
  deleteGenericModule,
  fetchGenericModules,
  type GenericModuleRecord,
  updateGenericModule,
} from '../api/generic-modules'
import { type StudyModule } from '../config/modules'

const genericTabs = [
  { key: 'overview', label: '总览', description: '查看错题本、知识点和标签管理入口。' },
  { key: 'mistakes', label: '错题录入', description: '录入题目正文、答案和标签，并实时预览内容。' },
  { key: 'points', label: '知识点录入', description: '录入知识点正文、标签和记录时间。' },
  { key: 'batch', label: '批量录入', description: '批量解析并导入知识点或错题。' },
  { key: 'sensitivity', label: '敏感度测试', description: '围绕知识点生成联想型简短问答卡片，训练看到线索就能立刻想到相关概念、规则或判断依据。' },
]

export const useGenericModulesStore = defineStore('generic-modules', () => {
  const modules = ref<GenericModuleRecord[]>([])
  const loading = ref(false)
  const loaded = ref(false)

  const runtimeModules = computed<StudyModule[]>(() => modules.value.map(toStudyModule))

  async function loadModules() {
    loading.value = true

    try {
      modules.value = await fetchGenericModules()
      loaded.value = true
    } finally {
      loading.value = false
    }
  }

  async function createModule(name: string) {
    const item = await createGenericModule({ name })
    modules.value = [...modules.value, item]

    return item
  }

  async function deleteModule(moduleId: string) {
    await deleteGenericModule(moduleId)
    modules.value = modules.value.filter((module) => module.id !== moduleId)
  }

  async function renameModule(moduleId: string, name: string) {
    const item = await updateGenericModule(moduleId, { name })
    modules.value = modules.value.map((module) => (module.id === moduleId ? item : module))

    return item
  }

  function findModuleById(moduleId: string) {
    return modules.value.find((module) => module.id === moduleId)
  }

  function findRuntimeModuleByPath(path: string) {
    return runtimeModules.value.find((module) => path.startsWith(module.path))
  }

  return {
    modules,
    runtimeModules,
    loading,
    loaded,
    loadModules,
    createModule,
    deleteModule,
    renameModule,
    findModuleById,
    findRuntimeModuleByPath,
  }
})

function toStudyModule(module: GenericModuleRecord): StudyModule {
  return {
    key: `generic:${module.id}`,
    label: module.name,
    path: `/generic/${module.id}`,
    tabs: genericTabs,
  }
}
