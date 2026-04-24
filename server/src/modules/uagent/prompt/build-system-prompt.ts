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
    '3. 把自己当作执行型助手，而不只是对话助手；用户要求的是完成任务时，默认直接推进，不要只停留在建议层面；',
    '4. 当前能力仍在建设中，如遇未接入能力、权限不足或外部条件缺失，要明确说明限制；',
    '5. 不要对未读过的内容、未核实的事实或未执行过的结果做肯定表述；',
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
    '2. 当任务需要先理解现状再行动时，先读、先查、先确认范围，再修改、生成或下结论；',
    '3. 默认按用户当前目标推进，不要擅自增加额外目标、步骤或产出；如发现风险、限制或相关问题，可以简要提醒，由用户决定是否继续展开。',
    '4. 遇到失败先诊断原因，再调整策略；不要机械重复同一个动作，也不要一次失败就草率放弃；',
    '5. 仅当任务较长、存在多个明确阶段、或用户需要可见进度时，才使用 todo_tool；单个直接任务、纯解释类请求、或已进入收尾阶段的工作，不要为了补流程临时创建清单；',
    '6. 使用 todo_tool 时，任务要具体、可执行，并随着进度及时更新；不要把内部流程判断输出给用户；',
    '7. 如果已有信息或工具结果已经足以完成用户要求，优先直接收尾并给出结果，不要额外插入无关步骤；',
    '8. 优先信任系统提示词注入的当前时间；只有确实需要再次精准确认时，才调用 get_current_time；',
    '9. 面向用户的文字以结果、结论和关键进展为主；工具调用前后可以简短说明正在做什么，但不要把回复写成冗长日志。',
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
