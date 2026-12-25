<!-- 用本地 SVG 和 CSS 绘制单序列图表，保留原始数值与文字标签。 -->
<template>
  <figure :aria-label="chart.title">
    <div v-if="chart.kind === 'pie'" class="distribution">
      <div class="pie" aria-hidden="true" :style="{ background: gradient }"></div>
      <ol>
        <li v-for="(point, i) in chart.points" :key="i">
          <i :style="{ background: color(i) }"></i>
          <span>{{ point.label }}</span>
          <b>{{ point.value }}{{ chart.unit }} · {{ (point.value / total * 100).toFixed(1) }}%</b>
        </li>
      </ol>
    </div>
    <div v-else class="scroll" tabindex="0">
      <div class="series" :style="{ minWidth: chart.points.length * 68 + 'px' }">
        <div class="plot" aria-hidden="true">
          <div class="axis" :style="{ bottom: baseline + '%' }"></div>
          <svg v-if="chart.kind === 'line'" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline :points="line" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
          </svg>
          <div v-for="(point, i) in chart.points" :key="i" class="column">
            <div v-if="chart.kind === 'bar'" class="bar" :style="{
              bottom: Math.min(baseline, position(point.value)) + '%',
              height: Math.abs(position(point.value) - baseline) + '%',
            }"></div>
            <div v-else class="dot" :style="{ bottom: position(point.value) + '%' }"></div>
          </div>
        </div>
        <div class="labels">
          <div v-for="(point, i) in chart.points" :key="i">
            <b>{{ point.value }}{{ chart.unit }}</b>
            <small>{{ point.label }}</small>
          </div>
        </div>
      </div>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Payload } from './registry'

const props = defineProps<{ chart: Payload<'show_chart'> }>()
const values = computed(() => props.chart.points.map((p) => p.value))
const low = computed(() => Math.min(0, ...values.value))
const high = computed(() => Math.max(0, ...values.value))
const baseline = computed(() => position(0))
const line = computed(() => values.value.map((value, i) =>
  [(i + 0.5) * 100 / values.value.length, 100 - position(value)].join(','),
).join(' '))
const total = computed(() => values.value.reduce((sum, value) => sum + value, 0))
const gradient = computed(() => {
  let start = 0
  const stops = values.value.map((value, i) => {
    const end = start + value / total.value * 100
    const stop = color(i) + ' ' + start + '% ' + end + '%'
    start = end
    return stop
  })
  return 'conic-gradient(' + stops.join(', ') + ')'
})

function position(value: number) {
  return (value - low.value) / (high.value - low.value || 1) * 100
}

function color(index: number) {
  return 'hsl(' + ((163 + index * 137.5) % 360) + ' 45% 48%)'
}
</script>

<style scoped>
figure { margin: 16px 0; }
.scroll { overflow-x: auto; padding: 5px 0; }
.plot, .labels { display: flex; position: relative; }
.plot { height: 130px; color: var(--accent); }
.axis, svg { position: absolute; width: 100%; }
.axis { border-top: 1px solid var(--upan-muted-text); }
svg { height: 100%; }
.column, .labels > div { flex: 1; min-width: 0; text-align: center; position: relative; }
.labels { margin-top: 12px; }
.labels small { display: block; padding-inline: 3px; }
.bar, .dot { position: absolute; left: 50%; background: currentColor; }
.bar { width: min(50%, 38px); transform: translateX(-50%); border-radius: 3px; }
.dot { width: 8px; height: 8px; transform: translate(-50%, 50%); border-radius: 50%; }
.distribution { display: flex; align-items: center; flex-wrap: wrap; gap: 20px; }
.pie { width: min(160px, 100%); aspect-ratio: 1; border-radius: 50%; margin-inline: auto; }
ol { flex: 1 1 240px; min-width: 0; padding: 0; margin: 0; max-height: 260px; overflow: auto; }
li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 5px 0; }
i { width: 10px; height: 10px; border-radius: 50%; }
b { margin-left: auto; }
</style>
