<!-- 这个文件用于渲染宠物总览页并处理导入、激活和预览。 -->
<template>
  <section class="pet-page">
    <div class="page-toolbar">
      <div>
        <h2 class="section-title">宠物总览</h2>
        <p class="section-copy">导入宠物的资源包，或把宠物文件夹复制到资源目录后刷新列表。</p>
      </div>

      <div class="toolbar-actions">
        <n-button secondary @click="handleOpenPetWindow">
          打开桌面宠物
        </n-button>
        <n-button secondary @click="handleHidePetWindow">
          隐藏桌面宠物
        </n-button>
        <n-button secondary @click="handleClosePetWindow">
          关闭桌面宠物
        </n-button>
        <n-button secondary @click="handleRefresh">
          刷新目录
        </n-button>
        <n-button type="primary" secondary :loading="petStore.importing" @click="startImportFlow">
          导入 zip
        </n-button>
      </div>
    </div>

    <n-alert v-if="errorMessage" type="error" :show-icon="false">
      {{ errorMessage }}
    </n-alert>

    <input
      ref="fileInputRef"
      type="file"
      accept=".zip,application/zip"
      class="hidden-file-input"
      @change="handleFileChange"
    >

    <n-card size="small" class="directory-panel" :bordered="false">
      <span>宠物资源目录</span>
      <code>{{ petStore.assetsRootPath || '读取中...' }}</code>
      <n-button size="small" tertiary @click="handleOpenPetAssetsDirectory">打开目录</n-button>
      <n-button size="small" tertiary @click="handleRefresh">重新扫描</n-button>
    </n-card>

    <div v-if="petStore.loading" class="loading-state">
      <n-spin size="small" />
    </div>

    <div v-else class="pet-workspace">
      <PetPreview class="active-pet-preview" :pet="petStore.activePet" :animation-id="previewAnimation" />

      <div class="pet-side">
        <n-card size="small" class="state-panel" :bordered="false">
          <template #header>状态预览</template>
          <div class="state-grid">
            <n-button
              v-for="option in animationOptions"
              :key="option.value"
              class="state-button"
              :type="previewAnimation === option.value ? 'primary' : 'default'"
              :secondary="previewAnimation === option.value"
              @click="previewAnimation = option.value"
            >
              {{ option.label }}
            </n-button>
          </div>
        </n-card>

        <n-card size="small" class="asset-panel" :bordered="false">
          <template #header>已识别宠物</template>

          <n-empty v-if="petStore.items.length === 0" description="还没有宠物资源。" />

          <div v-else class="pet-list">
            <article v-for="pet in petStore.items" :key="pet.id" class="pet-row">
              <div>
                <strong>{{ pet.displayName }}</strong>
                <span>{{ pet.description || pet.id }}</span>
              </div>

              <div class="pet-row-actions">
                <n-tag v-if="pet.id === petStore.activePetId" size="small" type="success">当前</n-tag>
                <n-button
                  v-else
                  size="tiny"
                  tertiary
                  @click="handleActivate(pet.id)"
                >
                  启用
                </n-button>
                <n-button size="tiny" quaternary @click="handleDelete(pet.id)">删除</n-button>
              </div>
            </article>
          </div>
        </n-card>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NSpin,
  NTag,
  useMessage,
} from 'naive-ui'

import { getErrorMessage } from '../../app/utils/error'
import { usePetStore } from '../../app/store/pet'
import { PET_ANIMATION_OPTIONS, type PetAnimationId } from '../../modules/pet/core/animation'
import PetPreview from '../../modules/pet/components/PetPreview.vue'

const petStore = usePetStore()
const message = useMessage()
const fileInputRef = ref<HTMLInputElement | null>(null)
const errorMessage = ref('')
const previewAnimation = ref<PetAnimationId>('idle')
const animationOptions = PET_ANIMATION_OPTIONS

onMounted(() => {
  void handleRefresh()
})

function startImportFlow() {
  if (petStore.importing) {
    return
  }

  fileInputRef.value?.click()
}

async function handleRefresh() {
  errorMessage.value = ''

  try {
    await petStore.refresh()
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '读取宠物资源失败。')
  }
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null

  if (!file) {
    return
  }

  errorMessage.value = ''

  try {
    await petStore.importZip(file)
    message.success('宠物已导入。')
  } catch (error) {
    errorMessage.value = getErrorMessage(error, '导入宠物失败。')
  } finally {
    input.value = ''
  }
}

async function handleActivate(id: string) {
  try {
    await petStore.activate(id)
    message.success('当前宠物已更新。')
  } catch (error) {
    message.error(getErrorMessage(error, '启用宠物失败。'))
  }
}

async function handleDelete(id: string) {
  try {
    await petStore.remove(id)
    message.success('宠物已删除。')
  } catch (error) {
    message.error(getErrorMessage(error, '删除宠物失败。'))
  }
}

async function handleOpenPetWindow() {
  if (!window.upanDesktop?.openPetWindow) {
    message.info('桌面宠物窗口只在 Electron 环境可用。')
    return
  }

  const result = await window.upanDesktop.openPetWindow()

  if (!result.ok) {
    message.error(result.message || '打开桌面宠物失败。')
  }
}

async function handleHidePetWindow() {
  if (!window.upanDesktop?.hidePetWindow) {
    message.info('桌面宠物窗口只在 Electron 环境可用。')
    return
  }

  await window.upanDesktop.hidePetWindow()
}

async function handleClosePetWindow() {
  if (!window.upanDesktop?.closePetWindow) {
    message.info('桌面宠物窗口只在 Electron 环境可用。')
    return
  }

  await window.upanDesktop.closePetWindow()
}

async function handleOpenPetAssetsDirectory() {
  if (!window.upanDesktop?.openPetAssetsDirectory) {
    message.info('桌面端可直接打开宠物资源目录。')
    return
  }

  const result = await window.upanDesktop.openPetAssetsDirectory()

  if (!result.ok) {
    message.error(result.message || '打开宠物资源目录失败。')
  }
}
</script>

<style scoped>
.pet-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

.section-copy {
  margin: 8px 0 0;
  color: var(--upan-muted-text);
  line-height: 1.6;
}

.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: flex-end;
}

.hidden-file-input {
  display: none;
}

.directory-panel {
  border-radius: 14px;
  background: var(--upan-panel-bg);
}

.directory-panel :deep(.n-card__content) {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: 12px;
  align-items: center;
}

.directory-panel span {
  color: var(--upan-muted-text);
  font-size: 12px;
}

.directory-panel code {
  min-width: 0;
  overflow: hidden;
  color: var(--upan-strong-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.loading-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
}

.pet-workspace {
  display: grid;
  grid-template-columns: minmax(320px, 0.9fr) minmax(360px, 1.1fr);
  gap: 18px;
  align-items: start;
}

.active-pet-preview {
  position: sticky;
  top: 16px;
  height: 420px;
}

.pet-side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

.state-panel,
.asset-panel {
  border-radius: 18px;
  background: var(--upan-panel-bg);
  box-shadow: var(--upan-panel-shadow);
}

.state-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.state-button {
  width: 100%;
  min-width: 0;
}

.pet-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--upan-surface-border);
  border-radius: 12px;
  background: var(--upan-surface-bg);
}

.pet-row strong,
.pet-row span {
  display: block;
}

.pet-row span {
  margin-top: 4px;
  color: var(--upan-muted-text);
  font-size: 12px;
  line-height: 1.4;
}

.pet-row-actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: center;
}

@media (max-width: 960px) {
  .page-toolbar,
  .pet-workspace,
  .directory-panel :deep(.n-card__content) {
    grid-template-columns: 1fr;
  }

  .page-toolbar {
    flex-direction: column;
  }
}
</style>
