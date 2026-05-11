// 这个文件集中定义主模块和每个模块下的标签页配置。
export type ModuleTab = {
  key: string
  label: string
  description: string
}

export type StudyModule = {
  key: string
  label: string
  path: string
  tabs: ModuleTab[]
  immersive?: boolean
}

export const studyModules: StudyModule[] = [
  {
    key: 'english',
    label: '英语',
    path: '/english',
    tabs: [
      { key: 'overview', label: '总览', description: '查看英语模块的两个资源入口。' },
      { key: 'query', label: '单词查询', description: '查询本地考研英汉词典，并把结果快捷加入生词记录。' },
      { key: 'review', label: '单词背诵', description: '按每日新词量抽取新词和到期复习词，用卡片完成背诵反馈。' },
      { key: 'dictation', label: '生词默写', description: '按日期选择生词，依据中文释义默写英文拼写。' },
      { key: 'words', label: '生词记录', description: '记录生词，按日期展示，点击词条直接删除。' },
      { key: 'article', label: 'AI文章生成', description: '按日期选择生词，生成考研风文章。' },
    ],
  },
  {
    key: 'math',
    label: '数学',
    path: '/math',
    tabs: [
      { key: 'overview', label: '总览', description: '查看错题本和知识点两个入口，并进入对应列表。' },
      { key: 'mistakes', label: '错题录入', description: '录入错题正文、解析和标签，并实时预览内容。' },
      { key: 'points', label: '知识点录入', description: '录入易遗忘知识点，支持标签管理和内容预览。' },
      { key: 'batch', label: '批量录入', description: '拖入 md 或 txt 文件，先解析预览，再按块批量导入知识点或错题。' },
      { key: 'practice', label: '题目生成', description: '按标签抽取本地错题或让 AI 生成练习题。' },
      { key: 'sensitivity', label: '敏感度测试', description: '围绕知识点生成联想型简短问答卡片，训练看到条件就能立刻想到结论、方法或变形方向。' },
      { key: 'solver', label: '解题助手', description: '以教学型、多轮对话的方式讲解考研数学题，支持按模型能力上传图片。' },
    ],
  },
  {
    key: 'cs408',
    label: '408',
    path: '/cs408',
    tabs: [
      { key: 'temp1', label: '占位', description: '占位' },
      { key: 'temp2', label: '占位', description: '占位' },
      { key: 'temp3', label: '占位', description: '占位' },
    ],
  },
  {
    key: 'politics',
    label: '政治',
    path: '/politics',
    tabs: [
      { key: 'temp1', label: '占位', description: '占位' },
      { key: 'temp2', label: '占位', description: '占位' },
      { key: 'temp3', label: '占位', description: '占位' },
    ],
  },
  {
    key: 'bookshelf',
    label: '书架',
    path: '/bookshelf',
    tabs: [
      { key: 'overview', label: '总览', description: '导入 PDF 教辅资料并进入阅读页面。' },
      { key: 'notes', label: '笔记', description: '管理多个 Markdown 笔记本，并进入独立笔记工作区。' },
    ],
  },
  {
    key: 'pomodoro',
    label: '番茄钟',
    path: '/pomodoro',
    tabs: [
      { key: 'timer', label: '专注计时', description: '设置学习和休息节奏，开始一轮安静可靠的专注。' },
      { key: 'records', label: '记录设置', description: '查看今日完成和当前节奏，管理轻量本地记录。' },
    ],
  },
  {
    key: 'pet',
    label: '宠物',
    path: '/pet',
    tabs: [
      { key: 'overview', label: '总览', description: '导入、扫描和预览本地宠物资源。' },
      { key: 'settings', label: '设置', description: '管理宠物功能开关。' },
    ],
  },
  {
    key: 'uagent',
    label: 'UAgent',
    path: '/uagent',
    tabs: [],
    immersive: true,
  },
  {
    key: 'setting',
    label: '设置',
    path: '/settings',
    tabs: [
      { key: 'templates', label: 'AI模板', description: '管理 AI 模板的地址、密钥、模型和流式配置。' },
      { key: 'features', label: 'AI功能绑定', description: '为项目里的 AI 功能选择模板和具体模型。' },
      { key: 'mcp', label: 'MCP配置', description: '管理 UAgent 默认挂载的 MCP 服务配置。' },
      { key: 'api-bindings', label: '其他API绑定', description: '集中管理第三方 API 密钥。' },
      { key: 'global', label: '全局设置', description: '调整应用级显示偏好。' },
    ],
  },
  {
    key: 'about',
    label: '关于',
    path: '/about',
    tabs: [],
  },
]

export const defaultModulePath = studyModules[0].path

export function findModuleByPath(path: string) {
  return studyModules.find((module) => path.startsWith(module.path))
}

export function findTabByKey(module: StudyModule | undefined, tabKey: string | null) {
  if (!module || !tabKey) {
    return undefined
  }

  return module.tabs.find((tab) => tab.key === tabKey)
}

export function getDefaultTabKey(module: StudyModule | undefined) {
  return module?.tabs[0]?.key ?? ''
}
