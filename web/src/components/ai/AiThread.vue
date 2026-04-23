<!-- 这个文件用于承载标准聊天线程容器，并提供稳定的消息滚动视口。 -->
<template>
  <section class="ai-conversation">
    <div
      v-if="!empty"
      ref="scrollRef"
      class="ai-conversation-scroll"
      @scroll="handleScroll"
    >
      <div class="ai-conversation-stack">
        <slot></slot>
      </div>
    </div>

    <div v-else class="ai-conversation-empty">
      <slot name="empty">
        <div class="ai-conversation-empty-copy">
          <strong class="ai-conversation-empty-title">开始一段对话</strong>
          <p class="ai-conversation-empty-text">{{ emptyText }}</p>
        </div>
      </slot>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'

withDefaults(defineProps<{
  empty?: boolean
  emptyText?: string
}>(), {
  empty: false,
  emptyText: '直接输入题目、思路卡点，或在支持多模态模型时上传题目截图。',
})
const emit = defineEmits<{
  nearBottomChange: [value: boolean]
}>()

const scrollRef = ref<HTMLElement | null>(null)
const isNearBottom = ref(true)

function computeIsNearBottom() {
  const element = scrollRef.value

  if (!element) {
    return true
  }

  const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight
  return distanceToBottom <= 48
}

function syncScrollState() {
  const nextValue = computeIsNearBottom()

  if (nextValue === isNearBottom.value) {
    return
  }

  isNearBottom.value = nextValue
  emit('nearBottomChange', nextValue)
}

function scrollToBottom(behavior: ScrollBehavior = 'smooth') {
  const element = scrollRef.value

  if (!element) {
    return
  }

  element.scrollTo({
    top: element.scrollHeight,
    behavior,
  })

  emit('nearBottomChange', true)
  isNearBottom.value = true
}

function handleScroll() {
  syncScrollState()
}

defineExpose({
  isNearBottom,
  scrollToBottom,
  syncScrollState,
})
</script>

<style scoped>
.ai-conversation {
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  height: 100%;
  padding: 18px;
  border: 1px solid var(--upan-ai-conversation-border);
  border-radius: 28px;
  background: var(--upan-ai-conversation-bg);
  box-shadow: var(--upan-ai-conversation-shadow);
  overflow: hidden;
}

.ai-conversation-scroll {
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  padding-right: 8px;
}

.ai-conversation-scroll::-webkit-scrollbar {
  width: 8px;
}

.ai-conversation-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--upan-ai-scroll-thumb);
}

.ai-conversation-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.ai-conversation-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: max(100%, fit-content);
}

.ai-conversation-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  height: 100%;
  text-align: center;
}

.ai-conversation-empty-copy {
  max-width: 520px;
  padding: 0;
}

.ai-conversation-empty-title {
  display: block;
  color: var(--upan-ai-empty-title);
  font-size: 18px;
  font-weight: 700;
}

.ai-conversation-empty-text {
  margin: 10px 0 0;
  color: var(--upan-soft-text);
  line-height: 1.8;
}
</style>
