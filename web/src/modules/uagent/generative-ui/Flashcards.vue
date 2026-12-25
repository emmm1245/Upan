<!-- 让用户在当前回复内翻面并逐张复习记忆卡。 -->
<template>
  <button class="face" type="button" :aria-pressed="back" @click="back = !back">
    <small>{{ back ? '背面' : '正面' }}{{ pending ? '' : ' · 点击翻面' }}</small>
    <span aria-live="polite">{{ back ? cards[index]?.back : cards[index]?.front }}</span>
  </button>
  <footer>
    <button type="button" :disabled="index === 0" @click="move(-1)">上一张</button>
    <small>{{ index + 1 }} / {{ cards.length }}</small>
    <button type="button" :disabled="index === cards.length - 1" @click="move(1)">下一张</button>
  </footer>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { Payload } from './registry'

defineProps<{ cards: Payload<'show_flashcards'>['cards']; pending: boolean }>()
const index = ref(0)
const back = ref(false)

function move(delta: number) {
  index.value += delta
  back.value = false
}
</script>

<style scoped>
.face {
  display: grid;
  width: 100%;
  min-height: 170px;
  grid-template-rows: auto 1fr;
  align-items: center;
  white-space: pre-wrap;
}
.face span { padding: 18px 0; font-size: 20px; }
</style>
