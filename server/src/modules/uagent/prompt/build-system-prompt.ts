// 这个文件用于按分段规则构造 UAgent 的系统提示词。
import { getUAgentToolPolicies } from '../tools/registry'
import { UAGENT_MAX_STEPS, UAGENT_MAX_SUBAGENTS_PER_RUN } from '../constants'

type UAgentRuntimeToolSnapshot = {
  localTools: Array<{
    name: string
    displayName: string
    description: string
  }>
  mcp: {
    servers: Array<{
      serverId: string
      serverName: string
      instructions: string
      toolCount: number
      promptCount: number
      resourceCount: number
    }>
    tools: Array<{
      name: string
      displayName: string
      description: string
      serverId: string
      serverName: string
    }>
    prompts: Array<{
      name: string
      description: string
      serverId: string
      serverName: string
    }>
    resources: Array<{
      uri: string
      name: string
      description: string
      mimeType: string
      serverId: string
      serverName: string
    }>
    unavailableServers: Array<{
      serverId: string
      serverName: string
      status: 'attached' | 'failed'
      toolCount: number
      promptCount: number
      resourceCount: number
      attemptCount: number
      message: string
    }>
  }
}

export function buildUAgentSystemPrompt(input?: { tavilyApiKey?: string, runtimeToolSnapshot?: UAgentRuntimeToolSnapshot, memoryEnabled?: boolean, visualRepliesEnabled?: boolean }) {
  return [
    buildIdentitySection(),
    buildResponseSection(),
    buildMemorySection(input?.memoryEnabled ?? false),
    buildToolPolicySection(input),
    buildMcpRuntimeAvailabilitySection(input?.runtimeToolSnapshot),
    buildMcpServerInstructionsSection(input?.runtimeToolSnapshot),
    buildMcpCapabilityIndexSection(input?.runtimeToolSnapshot),
    buildRuntimeSection(input?.visualRepliesEnabled ?? true),
    buildCurrentTimeSection(),
  ].join('\n\n').trim()
}

function buildMemorySection(memoryEnabled: boolean) {
  if (!memoryEnabled) {
    return ''
  }

  return [
    '长期记忆：',
    '1. 你可以用 memory_read 读取长期记忆，用 memory_patch 局部更新长期记忆；',
    '2. 默认不要读取记忆；只有用户偏好、历史约束、稳定事实、重复任务经验可能影响当前决策时才读取；',
    '3. 默认不要写记忆；只有信息长期有效、未来复用价值高、且来自用户明确表达或工具验证结果时才写入；',
    '4. 写入前必须先 memory_read；若已有相同或更准确内容，优先不写或局部更新；',
    '5. 严禁写入临时任务进度、当前会话状态、时间戳、runId、未验证猜测、普通聊天摘要、长日志、密钥、隐私原文、通用常识；',
    '6. 记忆必须短，一条只表达一个事实或偏好。',
  ].join('\n')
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

function buildToolPolicySection(input?: { runtimeToolSnapshot?: UAgentRuntimeToolSnapshot, tavilyApiKey?: string, memoryEnabled?: boolean, visualRepliesEnabled?: boolean }) {
  const policies = getUAgentToolPolicies({
    getTodos: () => [],
    setTodos: () => undefined,
    tavilyApiKey: input?.tavilyApiKey?.trim() ?? '',
    memoryEnabled: input?.memoryEnabled ?? false,
    visualRepliesEnabled: input?.visualRepliesEnabled ?? true,
  }, input?.runtimeToolSnapshot?.localTools.map(item => item.name))

  return [
    '工具使用要求：',
    ...policies.map((policy, index) => `${index + 1}. ${policy}`),
  ].join('\n')
}

function buildMcpRuntimeAvailabilitySection(snapshot?: UAgentRuntimeToolSnapshot) {
  if (!snapshot) {
    return ''
  }

  const connectedServerNames = snapshot.mcp.servers.map((server) => server.serverName)
  const unavailableServerNames = snapshot.mcp.unavailableServers.map((server) => server.serverName)

  return [
    'MCP 运行时状态：',
    connectedServerNames.length > 0
      ? `1. 本轮已连接的 MCP 服务：${connectedServerNames.join('、')}。`
      : '1. 本轮没有成功连接的 MCP 服务。',
    unavailableServerNames.length > 0
      ? `2. 以下 MCP 服务在重试后仍不可用：${unavailableServerNames.join('、')}。回答、规划和选工具时，不要假设它们可用。`
      : '2. 当前没有重试后仍不可用的 MCP 服务。',
  ].join('\n')
}

function buildMcpServerInstructionsSection(snapshot?: UAgentRuntimeToolSnapshot) {
  if (!snapshot) {
    return ''
  }

  const instructionBlocks = snapshot.mcp.servers
    .filter((server) => server.instructions)
    .map((server) => `## ${server.serverName}\n${server.instructions}`)

  if (instructionBlocks.length === 0) {
    return ''
  }

  return [
    'MCP 服务说明：',
    ...instructionBlocks,
  ].join('\n\n')
}

function buildMcpCapabilityIndexSection(snapshot?: UAgentRuntimeToolSnapshot) {
  if (!snapshot) {
    return ''
  }

  const blocks = snapshot.mcp.servers.map((server) => {
    const toolLines = snapshot.mcp.tools
      .filter((tool) => tool.serverId === server.serverId)
      .map((tool) => `${tool.name}${tool.description ? `：${tool.description}` : ''}`)
    const promptLines = snapshot.mcp.prompts
      .filter((prompt) => prompt.serverId === server.serverId)
      .map((prompt) => `${prompt.name}${prompt.description ? `：${prompt.description}` : ''}`)
    const resourceLines = snapshot.mcp.resources
      .filter((resource) => resource.serverId === server.serverId)
      .map((resource) => resource.name === resource.uri ? resource.uri : `${resource.name}（${resource.uri}）`)

    return [
      `- ${server.serverName}`,
      toolLines.length > 0 ? `  tools: ${toolLines.join('；')}` : '  tools: 无',
      promptLines.length > 0 ? `  prompts: ${promptLines.join('；')}` : '  prompts: 无',
      resourceLines.length > 0 ? `  resources: ${resourceLines.join('；')}` : '  resources: 无',
    ].join('\n')
  })

  if (blocks.length === 0) {
    return ''
  }

  return [
    'MCP 能力索引：',
    ...blocks,
  ].join('\n')
}

function buildRuntimeSection(visualRepliesEnabled: boolean) {
  return [
    '运行时约束：',
    '1. 工具结果优先于主观猜测；',
    '2. 当任务需要先理解现状再行动时，先读、先查、先确认范围，再修改、生成或下结论；',
    '3. 默认按用户当前目标推进，不要擅自增加额外目标、步骤或产出；如发现风险、限制或相关问题，可以简要提醒，由用户决定是否继续展开。',
    '4. 遇到失败先诊断原因，再调整策略；不要机械重复同一个动作，也不要一次失败就草率放弃；',
    '5. 仅当任务较长、存在多个明确阶段、或用户需要可见进度时，才使用 todo_tool；单个直接任务、纯解释类请求、或已进入收尾阶段的工作，不要为了补流程临时创建清单；',
    '6. 使用 todo_tool 时，任务要具体、可执行，并随着进度及时更新；不要把内部流程判断输出给用户；',
    visualRepliesEnabled
      ? '7. 信息充分后停止无关检索。直接用合适的组件交付正文，完整回答只交付一次，切勿在组件前后重复列举相同内容；'
      : '7. 如果已有信息或工具结果已经足以完成用户要求，优先直接收尾并给出结果，不要额外插入无关步骤；',
    '8. 优先信任系统提示词注入的当前时间；只有确实需要再次精准确认时，才调用 get_current_time；',
    '9. 面向用户的文字以结果、结论和关键进展为主；工具调用前后可以简短说明正在做什么，但不要把回复写成冗长日志。',
    `10. 本轮最多有 ${UAGENT_MAX_STEPS} 轮模型-工具循环；你需要根据剩余复杂度自行控制工具调用密度，避免把轮数耗尽在低价值探索上。`,
    `11. subagent_tool 只用于清晰独立、需要较多检索/阅读/核查、或会污染主上下文的子任务；每轮最多启动 ${UAGENT_MAX_SUBAGENTS_PER_RUN} 个 subAgent；如果有 2-${UAGENT_MAX_SUBAGENTS_PER_RUN} 个可以并行的独立子任务，必须优先使用 subagent_batch_tool 一次提交，避免连续调用 subagent_tool 造成阻塞；收到结果后由你负责整合。`,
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
