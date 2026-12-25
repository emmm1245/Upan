<!-- 渲染 UAgent 的结构化正文、业务快照和交互卡片。 -->
<template>
  <section v-for="{ id, label, card, pending } in cards" :key="id" class="agent-result" :aria-busy="pending"
    :class="{ 'answer-body': card.name === 'show_explanation' && card.data.headline }">
    <header v-if="card.name === 'show_explanation' && card.data.headline" class="answer-head">
      <strong>{{ card.data.headline }}</strong>
      <small v-if="card.data.title">{{ card.data.title }}</small>
    </header>
    <header v-else-if="!pending || ('title' in card.data && card.data.title)">
      <strong>{{ 'title' in card.data ? card.data.title : label }}</strong>
      <small v-if="'title' in card.data">AI · {{ label }}</small>
    </header>
    <BusinessResult
      v-if="card.name === 'get_english_words' || card.name === 'search_calendar_events' || card.name === 'read_bookshelf_note_lines'"
      :card="card"
    />
    <LearningGuide v-else-if="card.name === 'show_explanation' || card.name === 'show_diagram'" :card="card" />
    <ResultChart v-else-if="card.name === 'show_chart'" :chart="card.data" />
    <dl v-else-if="card.name === 'show_metrics'" class="metrics">
      <div v-for="(item, i) in card.data.items" :key="i">
        <dt>{{ item.label }}</dt>
        <dd>{{ item.value }}</dd>
      </div>
    </dl>
    <ol v-else-if="card.name === 'show_timeline'" class="events">
      <li v-for="(event, i) in card.data.events" :key="i">
        <b>{{ event.when }}</b><span>{{ event.detail }}</span>
      </li>
    </ol>
    <div v-else-if="card.name === 'show_comparison'" class="comparison" tabindex="0">
      <table>
        <thead>
          <tr><th>维度</th><th v-for="(column, i) in card.data.columns" :key="i" scope="col">{{ column }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in card.data.rows" :key="i">
            <th scope="row">{{ row.label }}</th>
            <td v-for="(value, j) in row.values" :key="j">{{ value }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <fieldset v-else class="activity" :disabled="pending">
      <Flashcards v-if="card.name === 'show_flashcards'" :cards="card.data.cards" :pending="pending" />
      <ResponseActivity v-else :key="pending ? 'preview' : 'ready'" :card="card" :busy="busy" @reply="emit('reply', $event)" />
    </fieldset>
    <small v-if="pending" class="progress" role="status">正在生成…</small>
  </section>
  <small v-if="streaming && !cards.length && message.parts.some(isPresentationPart)" class="progress" role="status">
    正在整理内容…
  </small>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { UIMessage } from 'ai'
import { isPresentationPart, readCards } from './registry'
import BusinessResult from './BusinessResult.vue'
import LearningGuide from './LearningGuide.vue'
import ResultChart from './ResultChart.vue'
import Flashcards from './Flashcards.vue'
import ResponseActivity from './ResponseActivity.vue'

const props = defineProps<{ message: UIMessage; busy: boolean; streaming: boolean }>()
const emit = defineEmits<{ reply: [text: string] }>()
const cards = computed(() => readCards(props.message, props.streaming))
</script>

<style scoped>
.activity { border: 0; margin: 0; padding: 0; min-width: 0; }
.progress { display: block; margin-top: 10px; color: var(--upan-muted-text); }
.agent-result {
  --rule: color-mix(in srgb, var(--upan-strong-text) 14%, transparent);
  --accent: var(--upan-state-success);
  --tint: color-mix(in srgb, var(--accent) 9%, transparent);
  margin-block: 16px 4px;
  padding: clamp(12px, 2vw, 20px);
  border: 1px solid var(--rule);
  border-radius: 14px;
  background: var(--upan-panel-bg);
  color: var(--upan-strong-text);
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
}

header, .agent-result :deep(footer) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
}
header { margin-bottom: 14px; font-size: 16px; }
.answer-body {
  padding: 0;
  background: transparent;
  border: 0;
  font-size: 16px;
}
.answer-head { display: grid; gap: 12px; font-size: 18px; }
.answer-head small { padding-top: 12px; border-top: 1px solid var(--rule); }
.agent-result :deep(footer) { margin-top: 14px; }
.agent-result :deep(small), .agent-result :deep(dt) { font-size: 13px; color: var(--upan-muted-text); }
.agent-result :deep(a) { color: var(--accent); text-underline-offset: 3px; }
.agent-result :deep(button), .agent-result :deep(input), .agent-result :deep(select) {
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  min-height: 36px;
  padding: 6px 12px;
  font: inherit;
  color: inherit;
  background: var(--upan-surface-bg);
  border: 1px solid var(--rule);
  border-radius: 8px;
}
.agent-result :deep(button), .agent-result :deep(summary) { cursor: pointer; }
.agent-result :deep(button:disabled) { cursor: default; opacity: .55; }
.agent-result :deep(button:enabled:hover), .agent-result :deep(button[aria-pressed="true"]),
.agent-result :deep(.action) {
  border-color: var(--accent);
  background: var(--tint);
}
.agent-result :deep(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }

.agent-result :deep(.metrics) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(130px, 100%), 1fr));
  gap: 14px;
  margin: 0;
}
.agent-result :deep(dd) { margin: 2px 0 0; font-size: 21px; font-weight: 600; }
.agent-result :deep(.events) { padding: 0; margin: 0; list-style: none; }
.agent-result :deep(.events li) {
  display: grid;
  grid-template-columns: 30% 1fr;
  gap: 4px 16px;
  padding: 10px 0;
  border-top: 1px solid var(--rule);
}
@container (max-width: 390px) {
  .agent-result :deep(.events li) { grid-template-columns: 1fr; }
}
.comparison { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 9px 10px; min-width: 8em; vertical-align: top; border-bottom: 1px solid var(--rule); }
th:first-child { min-width: 5em; }
thead { background: var(--tint); }
</style>
