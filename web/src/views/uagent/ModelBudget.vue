<!-- 显示实际上下文用量，按模型能力提供思考预算与设置入口。 -->
<template>
  <n-popover v-if="context" trigger="manual" :show="hover || focused" placement="top" :show-arrow="false" :style="{ borderRadius:'16px' }">
    <template #trigger>
      <button type="button" class="meter" aria-label="上下文用量" @mouseenter="hover = true" @mouseleave="hover = false"
        @focus="focused = true" @blur="focused = false" @keydown.esc="focused = hover = false">
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3">
          <circle cx="10" cy="10" r="7" opacity=".2" />
          <circle cx="10" cy="10" r="7" pathLength="100" :stroke-dasharray="(context.usedPercent ?? 0) + ' 100'" transform="rotate(-90 10 10)" />
        </svg>
      </button>
    </template>
    <div class="usage">上下文窗口
      <b v-if="context.usedPercent != null">{{ context.usedPercent }}% 已用（剩余 {{ 100 - context.usedPercent }}%）</b>
      <b v-else>暂无用量记录</b>
      <span>已用 {{ context.usedTokensText }} 标记，共 {{ context.windowTokensText }}</span>
    </div>
  </n-popover>
  <n-popover v-model:show="open" trigger="click" :disabled="!levels.length" placement="top-end"
    :show-arrow="false" :style="{ padding:'12px', borderRadius:'20px' }">
    <template #trigger>
      <button type="button" class="model" :title="model" :aria-label="levels.length ? '思考预算与模型' : '模型设置'"
        @click="!levels.length && emit('settings')">
        <span>{{ model || '选择模型' }}</span><b v-if="levels.length">{{ levels[index] }}</b>
      </button>
    </template>
    <div class="budget" :class="{ maximum }" @keydown.esc="open = false">
      <button type="button" class="reset" title="恢复默认预算" @click="select(defaultIndex)"><RefreshOutline /></button>
      <strong :key="index" aria-live="polite">{{ levels[index] }}</strong>
      <button type="button" class="model-link" title="模型设置" @click="open = false; emit('settings')">
        <span>{{ model }}</span><ChevronForwardOutline />
      </button>
      <small v-if="maximum">高思考预算可能消耗更多额度</small>
      <div class="controls">
        <div class="track" :style="{ '--position': index / Math.max(levels.length - 1, 1) }">
          <div class="ticks"><i v-for="level in levels" :key="level" /></div>
          <div class="fill" /><div class="thumb" />
          <input type="range" aria-label="思考预算" :aria-valuetext="levels[index]" min="0" :max="levels.length - 1" step="1"
            :value="index" @input="select(Number(($event.target as HTMLInputElement).value))">
        </div>
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { NPopover } from 'naive-ui'
import { ChevronForwardOutline, RefreshOutline } from '@vicons/ionicons5'
import { useUAgentStore } from '../../app/store/uagent'

defineProps<{ context?: { usedPercent: number | null; usedTokensText: string; windowTokensText: string } | null }>()
const emit = defineEmits<{ settings: [] }>()
const store = useUAgentStore()
const open = ref(false)
const hover = ref(false)
const focused = ref(false)
const model = computed(() => store.runtime?.model ?? store.currentDetail?.session.model ?? '')
const control = computed(() => store.runtime?.reasoningControl)
const labels = { minimal: '不思考', low: '低', medium: '中', high: '高', max: '最高' }
const efforts = computed(() => control.value?.efforts ?? [])
const toggle = computed(() => control.value?.mode === 'toggle')
const levels = computed(() => toggle.value || (control.value?.mode === 'effort' && efforts.value.length === 2 && efforts.value[0] === 'minimal')
  ? ['关闭', '思考'] : efforts.value.map(item => labels[item]))
const defaultIndex = computed(() => toggle.value ? Number(!!control.value?.defaultEnabled)
  : Math.max(0, efforts.value.indexOf(control.value?.defaultEffort ?? 'medium')))
const index = computed(() => {
  const current = store.composerReasoning
  if (toggle.value) return Number(current.enabled ?? !!control.value?.defaultEnabled)
  const position = current.effort ? efforts.value.indexOf(current.effort) : -1
  return position < 0 ? defaultIndex.value : position
})
const maximum = computed(() => levels.value.length > 1 && index.value === levels.value.length - 1)
function select(position: number) {
  if (toggle.value) store.setComposerReasoning({ enabled: position === 1 })
  else if (efforts.value[position]) store.setComposerReasoning({ effort: efforts.value[position] })
}
</script>

<style scoped>
button { display:flex; align-items:center; justify-content:center; border:0; color:inherit; font:inherit; background:none; cursor:pointer; border-radius:12px }
button:hover { background:color-mix(in srgb,currentColor 6%,transparent) }
.model,.meter { padding:5px; font-size:13px; color:var(--upan-strong-text); gap:5px; white-space:nowrap }
.model b,.meter,.model-link,.reset,.usage,.budget small { color:var(--upan-muted-text) }
.model span,.model-link span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.model span { max-width:clamp(70px,21vw,202px); font-weight:500 }
.model b { font-weight:550 }
.usage,.budget { display:grid; justify-items:center; gap:3px; font-size:13px }
.usage b,.usage span { color:var(--upan-strong-text) }
.budget { width:min(286px,82vw); position:relative; --accent:#228dfd; --track:color-mix(in srgb,currentColor 13%,transparent) }
.budget.maximum { --accent:#a465ff }
.budget strong { color:var(--accent); font-size:17px; line-height:1.3; animation:level-in .18s ease-out }
@keyframes level-in { from { opacity:.55; transform:translateY(3px) } }
.model-link { max-width:87%; font-size:14px; padding:2px 7px }
.model-link svg { width:13px; flex:none }
.reset { position:absolute; top:0; right:0; width:28px; height:28px }
.reset svg { width:17px }
.budget small { font-size:13px }
.controls { width:100%; margin-top:11px }
.track { --x:calc((100% - 32px) * var(--position)); --slide:190ms cubic-bezier(.22,.8,.27,1); height:32px; border-radius:18px; position:relative; background:var(--track) }
.fill { position:absolute; inset:0 auto 0 0; width:calc(var(--x) + 16px); border-radius:18px 0 0 18px; background:#0089fb; overflow:hidden; transition:width var(--slide) }
.fill::before,.fill::after { content:""; position:absolute; inset:0 }
.fill::before { background:linear-gradient(105deg,#325cf8,#a7acff,#8d49fc,#b46afb,#6250f4); background-size:200% 100%; opacity:0; transition:opacity .22s }
.maximum .fill::before { opacity:1; animation:glow 3s ease-in-out infinite alternate }
.fill::after { right:-85px; background:radial-gradient(circle at 5px 6px,#fffc 1px,transparent 1.6px) 0 0/43px 23px,radial-gradient(circle at 19px 17px,#fffc 1.2px,transparent 1.8px) 0 0/83px 31px,radial-gradient(circle at 30px 11px,#fff8 .9px,transparent 1.5px) 0 0/37px 17px; animation:drift 4s linear infinite alternate }
@keyframes drift { 0% { transform:translateX(-74px); opacity:.48 } 52% { opacity:1 } 100% { transform:translateX(0); opacity:.7 } }
@keyframes glow { to { background-position:100% 50% } }
.ticks { position:absolute; inset:0 13.5px; display:flex; justify-content:space-between; align-items:center }
.ticks i { width:5px; height:5px; border-radius:50%; background:currentColor; opacity:.24 }
.thumb { position:absolute; top:-1px; left:var(--x); width:34px; height:34px; margin-left:-1px; border-radius:50%; background:white; box-shadow:0 1px 5px #0003; transition:left var(--slide),transform .16s }
.track:active .thumb { transform:scale(1.08) }
.track:active .fill,.track:active .thumb { transition-duration:95ms }
input { appearance:none; position:absolute; inset:0; width:100%; height:100%; margin:0; cursor:pointer; opacity:0 }
input::-webkit-slider-thumb { appearance:none; width:32px; height:32px }
.track:has(input:focus-visible) { outline:2px solid var(--accent); outline-offset:3px }
@media(prefers-reduced-motion:reduce) { .budget strong,.fill,.thumb,.fill::after,.fill::before,.maximum .fill::before { animation:none; transition:none } }
@media(max-width:500px) { .model span { max-width:19vw } .model,.meter { padding:3px } }
</style>
