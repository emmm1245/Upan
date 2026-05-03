// 这个文件用于维护后端侧的 AI 功能定义列表。
export type AiFeatureDefinition = {
  key: string
  name: string
  description: string
}

export const aiFeatureDefinitions: AiFeatureDefinition[] = [
  // {
  //   key: 'demo.explain',
  //   name: '解释性示例',
  //   description: '用于演示一个通用的解释类 AI 功能绑定，不指向任何具体学科或业务。',
  // },
  {
    key: 'uagent.main',
    name: 'UAgent 主工作台',
    description: '用于驱动 UAgent 沉浸式工作台的主 Agent，对话、工具调用与后续运行流程都统一走这条绑定。',
  },
  {
    key: 'math.tag-suggest',
    name: '数学标签推荐',
    description: '用于根据数学错题或知识点内容，从现有标签中推荐最多三个合适标签。',
  },
  {
    key: 'math.problem-generate',
    name: '数学题目生成',
    description: '用于根据数学知识点或历史错题生成一题可解的变体题，并给出答案解析。',
  },
  {
    key: 'math.problem-solver',
    name: '数学解题助手',
    description: '用于在考研数学语境下进行教学型、多轮对话式解题讲解，并按需要支持图片提问。',
  },
  {
    key: 'math.point-sensitivity-generate',
    name: '数学知识点敏感度测试',
    description: '用于读取数学知识点并逐条生成联想型简短问答卡片，训练看到条件就能立刻想到结论、方法或变形方向的敏感度。',
  },
  {
    key: 'bookshelf.pdf-reader-assistant',
    name: 'PDF 阅读助手',
    description: '用于基于当前 PDF 阅读位置附近的 MinerU 解析内容进行临时问答。',
  },
  {
    key: 'english.article-generate',
    name: '英语文章生成',
    description: '用于根据选定日期的生词生成考研风格英文文章和整篇中文翻译。',
  },
  {
    key: 'english.review-example',
    name: '英语背诵例句',
    description: '用于为当前背诵单词生成一条两行的极简中英例句。',
  },
  {
    key: 'english.word-lookup',
    name: '英语 AI 查词',
    description: '用于在本地词典未命中时判断输入是否为有效英文单词，并返回简洁中文释义。',
  },
]

export function findAiFeatureDefinition(featureKey: string) {
  return aiFeatureDefinitions.find((item) => item.key === featureKey)
}
