<!-- 这个文件用于渲染支持右键菜单和拖放的笔记目录树。 -->
<template>
  <div class="tree-root" @contextmenu.prevent="emitRootContextMenu($event)">
    <div
      v-for="item in items"
      :key="item.id"
      class="tree-node"
    >
      <div
        class="tree-row"
        :class="{
          'tree-row--selected': item.id === selectedId,
          'tree-row--folder': item.type === 'folder',
          'tree-row--drag-over': dragOverTargetId === item.id,
        }"
        :style="{ paddingLeft: `${depth * 18 + 8}px` }"
        draggable="true"
        @click="emit('select', item.id)"
        @contextmenu.prevent.stop="emit('contextmenu-node', { event: $event, node: item })"
        @dragstart="emit('dragstart', item)"
        @dragend="emit('dragend')"
        @dragover.prevent="handleDragOver(item)"
        @dragleave="emit('dragleave', item.id)"
        @drop.prevent="emit('drop', item)"
      >
        <button
          v-if="item.type === 'folder'"
          type="button"
          class="switcher"
          @click.stop="emit('toggle', item.id)"
        >
          {{ expandedIds.includes(item.id) ? '▾' : '▸' }}
        </button>
        <span v-else class="switcher switcher--empty"></span>

        <span class="node-icon">{{ item.type === 'folder' ? 'DIR' : 'MD' }}</span>
        <span class="node-label">{{ formatNodeLabel(item.name, item.type) }}</span>
      </div>

      <BookshelfNotebookTree
        v-if="item.type === 'folder' && expandedIds.includes(item.id) && item.children.length"
        :items="item.children"
        :selected-id="selectedId"
        :expanded-ids="expandedIds"
        :depth="depth + 1"
        :drag-over-target-id="dragOverTargetId"
        @select="handleForwardSelect"
        @toggle="handleForwardToggle"
        @contextmenu-node="handleForwardNodeContextMenu"
        @contextmenu-root="handleForwardRootContextMenu"
        @dragstart="handleForwardDragStart"
        @dragend="handleForwardDragEnd"
        @dragover-node="handleForwardDragOver"
        @dragleave="handleForwardDragLeave"
        @drop="handleForwardDrop"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { BookshelfNoteNodeRecord } from '../../app/api/bookshelf'

defineOptions({
  name: 'BookshelfNotebookTree',
})

const props = withDefaults(defineProps<{
  items: BookshelfNoteNodeRecord[]
  selectedId: string
  expandedIds: string[]
  depth?: number
  dragOverTargetId?: string
}>(), {
  depth: 0,
  dragOverTargetId: '',
})

const emit = defineEmits<{
  select: [nodeId: string]
  toggle: [nodeId: string]
  'contextmenu-node': [payload: { event: MouseEvent; node: BookshelfNoteNodeRecord }]
  'contextmenu-root': [event: MouseEvent]
  dragstart: [node: BookshelfNoteNodeRecord]
  dragend: []
  'dragover-node': [node: BookshelfNoteNodeRecord]
  dragleave: [nodeId: string]
  drop: [node: BookshelfNoteNodeRecord]
}>()

function emitRootContextMenu(event: MouseEvent) {
  emit('contextmenu-root', event)
}

function handleDragOver(node: BookshelfNoteNodeRecord) {
  emit('dragover-node', node)
}

function handleForwardSelect(nodeId: string) {
  emit('select', nodeId)
}

function handleForwardToggle(nodeId: string) {
  emit('toggle', nodeId)
}

function handleForwardNodeContextMenu(payload: { event: MouseEvent; node: BookshelfNoteNodeRecord }) {
  emit('contextmenu-node', payload)
}

function handleForwardRootContextMenu(event: MouseEvent) {
  emit('contextmenu-root', event)
}

function handleForwardDragStart(node: BookshelfNoteNodeRecord) {
  emit('dragstart', node)
}

function handleForwardDragEnd() {
  emit('dragend')
}

function handleForwardDragOver(node: BookshelfNoteNodeRecord) {
  emit('dragover-node', node)
}

function handleForwardDragLeave(nodeId: string) {
  emit('dragleave', nodeId)
}

function handleForwardDrop(node: BookshelfNoteNodeRecord) {
  emit('drop', node)
}

function formatNodeLabel(name: string, type: BookshelfNoteNodeRecord['type']) {
  if (type !== 'note') {
    return name
  }

  return name.replace(/\.md$/i, '')
}
</script>

<style scoped>
.tree-root {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 6px 10px;
  border-radius: 10px;
  cursor: pointer;
  user-select: none;
}

.tree-row:hover {
  background: var(--upan-surface-bg-hover);
}

.tree-row--selected {
  background: rgba(17, 17, 17, 0.08);
}

html[data-theme='dark'] .tree-row--selected {
  background: rgba(255, 255, 255, 0.08);
}

.tree-row--drag-over {
  outline: 1px dashed var(--upan-strong-text);
}

.switcher {
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--upan-muted-text);
  cursor: pointer;
}

.switcher--empty {
  display: inline-block;
}

.node-icon {
  width: 26px;
  text-align: center;
  font-size: 11px;
  color: var(--upan-muted-text);
}

.node-label {
  min-width: 0;
  color: var(--upan-strong-text);
  word-break: break-all;
}
</style>
