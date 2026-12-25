<!-- 展示生词、日程和已授权笔记的查询快照，跳转到对应工作区。 -->
<template>
  <template v-if="card.name === 'get_english_words'">
    <dl class="metrics">
      <div><dt>{{ card.data.groups ? '所选日期收录' : '累计收录' }}</dt><dd>{{ card.data.summary.totalWords }} 词</dd></div>
      <div><dt>有记录的日期</dt><dd>{{ card.data.summary.totalDates }} 天</dd></div>
    </dl>
    <template v-if="groups.length">
      <ResultChart :chart="{ title: '按记录日期统计', kind: 'bar', unit: '词', points }" />
      <details v-for="group in groups" :key="group.date">
        <summary>{{ group.date }} · {{ group.count }} 词</summary>
        {{ group.words.join(' · ') }}
      </details>
    </template>
    <small v-else-if="!card.data.summary.totalWords">还没有生词记录。</small>
    <footer>
      <RouterLink to="/english?tab=words">查看生词记录</RouterLink>
      <RouterLink to="/english?tab=review">去背诵</RouterLink>
    </footer>
  </template>
  <template v-else-if="card.name === 'search_calendar_events'">
    <small>
      {{ card.data.from }}{{ card.data.from === card.data.to ? '' : ' 至 ' + card.data.to }}
      {{ card.data.keyword ? ' · ' + card.data.keyword : '' }}
      · 共 {{ card.data.total }} 项{{ card.data.total > card.data.items.length ? '，仅展示前 30 项' : '' }}
    </small>
    <ol v-if="card.data.items.length" class="events" tabindex="0">
      <li v-for="(item, i) in card.data.items" :key="i">
        <div>
          <small v-if="card.data.from !== card.data.to">{{ item.occurrenceDate }}<br></small>
          <b>{{ item.isAllDay ? '全天' : item.startTime + (item.endTime ? ' – ' + item.endTime : '') }}</b>
        </div>
        <div>
          {{ item.title }} <small v-if="item.completed">已完成</small>
          <div v-if="item.note"><small>{{ item.note }}</small></div>
        </div>
      </li>
    </ol>
    <p v-else>没有匹配的日程。</p>
    <footer><RouterLink to="/calendar">打开日历</RouterLink></footer>
  </template>
  <template v-else>
    <b>{{ card.data.notebookName }} / {{ card.data.relativePath }}</b>
    <div v-if="card.data.returnedLineCount">
      <small>第 {{ card.data.startLine }} – {{ card.data.startLine + card.data.returnedLineCount - 1 }} 行</small>
      <div class="excerpt" tabindex="0">{{ card.data.content }}</div>
    </div>
    <p v-else>此范围内没有正文。</p>
    <footer>
      <RouterLink :to="{ path: '/bookshelf/notebooks/' + encodeURIComponent(card.data.notebookId), query: { tab: 'notes', note: card.data.noteId } }">
        打开原笔记
      </RouterLink>
    </footer>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { BusinessCard } from './registry'
import ResultChart from './ResultChart.vue'

const props = defineProps<{ card: BusinessCard }>()
const groups = computed(() => props.card.name === 'get_english_words' ? props.card.data.groups ?? [] : [])
const points = computed(() => groups.value.map((g) => ({ label: g.date, value: g.count })).reverse())
</script>

<style scoped>
details { padding: 6px 0; border-top: 1px solid var(--rule); }
.excerpt, ol { max-height: 21rem; overflow: auto; }
.excerpt { white-space: pre-wrap; margin-top: 8px; }
</style>
