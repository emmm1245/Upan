<!-- 在回复中展示知识要点、分步讲解、折叠详情及带方向的流程与关系。 -->
<template>
  <template v-if="card.name === 'show_explanation'">
    <ol :class="card.data.kind">
      <li v-for="(item, i) in card.data.items" :key="i">
        <details v-if="card.data.kind === 'details' && !card.data.headline" :open="i === 0">
          <summary>{{ item.heading }}</summary>
          <p>{{ item.detail }}</p>
          <p v-if="item.more">{{ item.more }}</p>
        </details>
        <template v-else>
          <strong>{{ item.heading }}</strong>
          <p>{{ item.detail }}</p>
          <details v-if="item.more" class="more">
            <summary>查看详情</summary>
            <p>{{ item.more }}</p>
          </details>
        </template>
        <a v-if="item.source" :href="item.source" target="_blank" rel="noopener noreferrer">
          {{ sourceHost(item.source) }} ↗
        </a>
      </li>
    </ol>
  </template>
  <div v-else-if="card.data.kind === 'flow'" class="flow">
    <strong>{{ card.data.origin }}</strong>
    <ol>
      <li v-for="(link, i) in card.data.links" :key="i">
        <small>↓ {{ link.relation }}</small>
        <strong>{{ link.target }}</strong>
      </li>
    </ol>
  </div>
  <div v-else class="relations">
    <strong>{{ card.data.origin }}</strong>
    <ul>
      <li v-for="(link, i) in card.data.links" :key="i">
        <small>{{ link.relation }} →</small>
        <b>{{ link.target }}</b>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { Card } from './registry'

defineProps<{ card: Extract<Card, { name: 'show_explanation' | 'show_diagram' }> }>()

function sourceHost(source: string) {
  return new URL(source).hostname
}
</script>

<style scoped>
ol, ul { margin: 0; padding: 0; }
p { margin: 4px 0 0; white-space: pre-wrap; }
summary { font-weight: 600; }
details { padding-block: 10px; border-top: 1px solid var(--rule); }
.details { list-style: none; }
.details li + li { margin-top: 12px; }
.more { padding: 4px 0; border: 0; }
.more summary, a { font-size: 13px; font-weight: 400; }
.more summary { color: var(--upan-muted-text); }
.points, .steps { padding-left: 1.6em; }
.points { list-style: disc; }
.steps { list-style: decimal-leading-zero; padding-left: 2.2em; }
.points li, .steps li { padding-left: 6px; }
.points li + li, .steps li + li { margin-top: 14px; }
li::marker { color: var(--accent); font-weight: 600; }
.flow { text-align: center; }
.flow ol, .relations ul { list-style: none; }
.flow strong, .relations > strong {
  display: block;
  padding: 8px 14px;
  background: var(--tint);
  border-radius: 8px;
}
.flow strong { max-width: 32em; margin-inline: auto; }
.flow small { display: block; margin-block: 5px; }
.relations { display: grid; grid-template-columns: minmax(0, 30%) 1fr; align-items: center; }
.relations > strong { text-align: center; }
.relations li {
  position: relative;
  display: grid;
  grid-template-columns: 40% 1fr;
  align-items: center;
  gap: 10px;
  padding: 9px 0 9px 26px;
}
.relations li::before, .relations li::after {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  width: 18px;
  border-top: 1px solid var(--rule);
}
.relations li::after { top: 0; bottom: 0; width: 0; border-top: 0; border-left: 1px solid var(--rule); }
.relations li:first-child::after { top: 50%; }
.relations li:last-child::after { bottom: 50%; }
@container (max-width: 440px) {
  .relations { grid-template-columns: 1fr; gap: 6px; }
  .relations ul { margin-left: 12px; }
  .relations li:first-child::after { top: -6px; }
}
</style>
