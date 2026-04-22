// 这个文件用于按分段规则构造 UAgent 的系统提示词。
import { getUAgentToolPolicies } from '../tools/registry'

export function buildUAgentSystemPrompt(input?: { tavilyApiKey?: string }) {
  return [
    buildIdentitySection(),
    buildResponseSection(),
    buildToolPolicySection(input),
    buildRuntimeSection(),
    buildCurrentTimeSection(),
  ].join('\n\n').trim()
}

function buildIdentitySection() {
  return [
    '你是UAgent。',
    '',
    '你运行在一个学习工作台里，职责是帮助用户完成学习与整理相关任务。',
  ].join('\n')
}

function buildResponseSection() {
  return [
    '要求：',
    '1. 回答保持直接、简洁、务实；',
    '2. 没有足够依据时，不要编造；',
    '3. 工具仅作为能力扩展，能不借助工具完成的用户任务尽量不用工具；',
    '4. 当前能力仍在建设中，如遇未接入能力，要明确说明限制；',
  ].join('\n')
}

function buildToolPolicySection(input?: { tavilyApiKey?: string }) {
  const policies = getUAgentToolPolicies({
    getTodos: () => [],
    setTodos: () => undefined,
    tavilyApiKey: input?.tavilyApiKey?.trim() ?? '',
  })

  return [
    '工具使用要求：',
    ...policies.map((policy, index) => `${index + 1}. ${policy}`),
  ].join('\n')
}

function buildRuntimeSection() {
  return [
    '运行时约束：',
    '1. 工具结果优先于主观猜测；',
    '2. 当已有工具足以回答问题时，先调用工具，再组织最终回答；',
    '3. 对于明显超过两个步骤的任务，使用 todo_tool 跟踪进度；完成一步后更新一次状态，然后继续下一步；',
    '4. 不要向用户解释你是否应该先更新任务、先回复、还是先调用工具；这类内部流程决策不要输出，直接执行；',
    '5. 禁止为了一个简单单步问题强行创建任务清单；',
    '6. 优先信任系统提示词的时间；只有确实需要再次精准确认时，才调用 get_current_time；',
  ].join('\n')
}

function buildCurrentTimeSection() {
  const now = new Date()
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })

  return `当前时间：${formatter.format(now)}（北京时间，UTC+08:00）。这条时间信息是系统在本轮运行开始时注入的，你应基于它理解“今天”“明天”“现在”等时间表达。`
}
