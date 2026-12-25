<!-- 在本地完成单选测验、方案选择和简短表单，确认发送后才继续对话。 -->
<template>
  <form v-if="card.name === 'show_form'" autocomplete="off" @submit.prevent="submitForm">
    <label v-for="(field, i) in card.data.fields" :key="i">
      {{ field.label }}
      <select v-if="field.type === 'select'" v-model="values[i]" required>
        <option disabled value="">请选择</option>
        <option v-for="(option, j) in field.options" :key="j" :value="option">{{ option }}</option>
      </select>
      <input v-else v-model="values[i]" :type="field.type" required maxlength="500" step="any">
    </label>
    <footer>
      <small>内容将发送至当前对话，请勿填写密码或密钥。</small>
      <button class="action" type="submit" :disabled="busy || !complete">发送表单</button>
    </footer>
  </form>
  <template v-else-if="card.name === 'show_options'">
    <div class="choices">
      <button v-for="(option, i) in card.data.options" :key="i" type="button"
        :aria-pressed="selected === option" @click="selected = option">
        {{ selected === option ? '✓ ' : '' }}{{ option }}
      </button>
    </div>
    <footer>
      <small>选择后发送至当前对话</small>
      <button class="action" type="button" :disabled="busy || !selected"
        @click="emit('reply', card.data.title + ' — 我选择了「' + selected + '」')">
        发送选择
      </button>
    </footer>
  </template>
  <template v-else>
    <fieldset v-for="(q, i) in card.data.questions" :key="i">
      <legend>{{ i + 1 }}. {{ q.question }}</legend>
      <div class="choices">
        <button v-for="(option, j) in q.options" :key="j" type="button"
          :aria-pressed="answers[i] === j + 1" :disabled="graded"
          @click="answers[i] = j + 1">
          <b>{{ String.fromCharCode(65 + j) }}</b> {{ option }}
          <span v-if="answers[i] === j + 1"> · 已选</span>
        </button>
      </div>
      <div v-if="graded" class="feedback">
        <b>{{ answers[i] === q.answer ? '答对了' : '答错了，正确答案为 ' + String.fromCharCode(64 + q.answer) }}</b>
        <div>{{ q.explanation }}</div>
      </div>
    </fieldset>
    <footer v-if="!graded">
      <small>已答 {{ answers.filter(Boolean).length }} / {{ card.data.questions.length }}</small>
      <button class="action" type="button" :disabled="!card.data.questions.every((_, i) => answers[i])"
        @click="graded = true">核对答案</button>
    </footer>
    <footer v-else>
      <b role="status">答对 {{ score }} / {{ card.data.questions.length }}</b>
      <button type="button" @click="answers = []; graded = false">再练一次</button>
      <button type="button" class="action" :disabled="busy" @click="submitQuiz">发送作答并请 AI 讲解</button>
    </footer>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Card } from './registry'

type Activity = Extract<Card, { name: 'show_form' | 'show_options' | 'show_quiz' }>
const props = defineProps<{ card: Activity; busy: boolean }>()
const emit = defineEmits<{ reply: [text: string] }>()
const selected = ref('')
const values = ref<Array<string | number>>(props.card.name === 'show_form' ? props.card.data.fields.map(() => '') : [])
const complete = computed(() => values.value.every((value) => String(value).trim()))
const answers = ref<number[]>([])
const graded = ref(false)
const score = computed(() => props.card.name === 'show_quiz'
  ? props.card.data.questions.filter((q, i) => answers.value[i] === q.answer).length
  : 0)

function submitForm() {
  if (props.card.name !== 'show_form' || !complete.value) return
  const { title, fields } = props.card.data
  emit('reply', [title, ...fields.map((field, i) => field.label + '：' + values.value[i])].join('\n'))
}

function submitQuiz() {
  if (props.card.name !== 'show_quiz') return
  const { title, questions } = props.card.data
  const responses = questions.map((q, i) => (i + 1) + '. ' + q.question + ' — 我选了「' + q.options[answers.value[i]! - 1] + '」')
  emit('reply', ['请讲解我的作答，重点分析错题。', title, ...responses].join('\n'))
}
</script>

<style scoped>
.choices, form, label { display: grid; gap: 8px; }
.choices button { text-align: left; white-space: pre-wrap; }
.choices b { margin-right: 8px; }
.choices button:disabled { opacity: 1; }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
fieldset + fieldset { margin-top: 20px; }
legend { font-weight: 600; margin-bottom: 8px; padding: 0; }
.feedback { margin-top: 10px; }
label { gap: 4px; }
input, select { width: 100%; }
</style>
