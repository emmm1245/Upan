<!-- 这个文件用于在智能伙伴总览页中预览当前智能伙伴动画。 -->
<template>
  <div class="pet-preview">
    <PetSprite
      v-if="pet"
      :spritesheet-url="pet.assetUrl"
      :animation-id="animationId"
      :label="pet.displayName"
      :scale="1.15"
    />
    <n-empty v-else description="还没有可预览的智能伙伴。" />
  </div>
</template>

<script setup lang="ts">
import { NEmpty } from 'naive-ui'

import type { PetAssetRecord } from '../../../app/api/pet'
import type { PetAnimationId } from '../core/animation'
import PetSprite from '../window/PetSprite.vue'

defineProps<{
  pet: PetAssetRecord | null
  animationId: PetAnimationId
}>()
</script>

<style scoped>
.pet-preview {
  display: grid;
  min-height: 280px;
  place-items: center;
  border: 1px solid var(--upan-panel-border);
  border-radius: 18px;
  background:
    linear-gradient(180deg, var(--upan-panel-bg), var(--upan-surface-bg));
}
</style>
