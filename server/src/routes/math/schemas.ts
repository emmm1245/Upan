// 这个文件用于集中定义数学路由模块共享的响应 schema。
export const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const

export const mathTagSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    sort: { type: 'number' },
    createdAt: { type: 'string' },
  },
  required: ['id', 'name', 'sort', 'createdAt'],
} as const

export const mathItemSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    type: { type: 'string' },
    contentMd: { type: 'string' },
    answerMd: { type: 'string' },
    pitfallMd: { type: 'string' },
    source: { type: 'string' },
    recordedAt: { type: 'string' },
    tags: {
      type: 'array',
      items: mathTagSchema,
    },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
  required: ['id', 'type', 'contentMd', 'answerMd', 'pitfallMd', 'source', 'recordedAt', 'tags', 'createdAt', 'updatedAt'],
} as const

export const mathReviewStatsSchema = {
  type: 'object',
  properties: {
    itemId: { type: 'string' },
    repetitions: { type: 'number' },
    intervalDays: { type: 'number' },
    easeFactor: { type: 'number' },
    nextReviewAt: { type: 'string' },
    lastReviewedAt: { type: 'string' },
    lastQuality: { type: 'number' },
  },
  required: ['itemId', 'repetitions', 'intervalDays', 'easeFactor', 'nextReviewAt', 'lastReviewedAt', 'lastQuality'],
} as const

export const mathPracticeItemSchema = {
  type: 'object',
  properties: {
    ...mathItemSchema.properties,
    reviewStats: mathReviewStatsSchema,
  },
  required: [...mathItemSchema.required, 'reviewStats'],
} as const

export const mathSolverUploadSchema = {
  type: 'object',
  properties: {
    fileName: { type: 'string' },
    mediaType: { type: 'string' },
    url: { type: 'string' },
  },
  required: ['fileName', 'mediaType', 'url'],
} as const

export const mathSolverSessionSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'string' },
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    model: { type: 'string' },
    supportsVision: { type: 'boolean' },
    lastMessageAt: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    messageCount: { type: 'number' },
  },
  required: ['id', 'title', 'status', 'featureKey', 'templateId', 'model', 'supportsVision', 'lastMessageAt', 'createdAt', 'updatedAt', 'messageCount'],
} as const

export const mathSolverMessagePartSchema = {
  type: 'object',
  properties: {
    type: { type: 'string' },
    text: { type: 'string' },
    mediaType: { type: 'string' },
    filename: { type: 'string' },
    url: { type: 'string' },
  },
  required: ['type'],
} as const

export const mathSolverMessageSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    role: { type: 'string' },
    parts: {
      type: 'array',
      items: mathSolverMessagePartSchema,
    },
  },
  required: ['id', 'role', 'parts'],
} as const

export const mathSolverRuntimeSchema = {
  type: 'object',
  properties: {
    featureKey: { type: 'string' },
    templateId: { type: 'string' },
    templateName: { type: 'string' },
    model: { type: 'string' },
    supportsVision: { type: 'boolean' },
  },
  required: ['featureKey', 'templateId', 'templateName', 'model', 'supportsVision'],
} as const
