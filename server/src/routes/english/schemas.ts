// 这个文件用于集中定义英语路由模块共享的响应 schema。
export const dictionaryWordSchema = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    translate: { type: 'string' },
  },
  required: ['word', 'translate'],
} as const

export const dictionaryLookupMetaSchema = {
  type: 'object',
  properties: {
    source: {
      type: 'string',
      enum: ['local', 'ai-dictionary', 'ai', 'none'],
    },
    aiTried: { type: 'boolean' },
    isValidWord: {
      anyOf: [{ type: 'boolean' }, { type: 'null' }],
    },
  },
  required: ['source', 'aiTried', 'isValidWord'],
} as const

export const englishWordSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    word: { type: 'string' },
    translate: { type: 'string' },
    createdAt: { type: 'string' },
  },
  required: ['id', 'word', 'translate', 'createdAt'],
} as const

export const englishWordCreateResultSchema = {
  type: 'object',
  properties: {
    item: englishWordSchema,
  },
  required: ['item'],
} as const

export const englishHighFrequencyWordSchema = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    translate: { type: 'string' },
    count: { type: 'number' },
  },
  required: ['word', 'translate', 'count'],
} as const

export const englishAiDictionaryCheckResultSchema = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: ['inserted', 'invalid', 'error', 'skipped'],
    },
    errorMessage: { type: 'string' },
    aiMessage: { type: 'string' },
  },
  required: ['status', 'errorMessage'],
} as const

export const englishArticleSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    topic: { type: 'string' },
    englishContent: { type: 'string' },
    chineseContent: { type: 'string' },
    wordCount: { type: 'number' },
    selectedWords: {
      type: 'array',
      items: { type: 'string' },
    },
    selectedDates: {
      type: 'array',
      items: { type: 'string' },
    },
    createdAt: { type: 'string' },
  },
  required: [
    'id',
    'topic',
    'englishContent',
    'chineseContent',
    'wordCount',
    'selectedWords',
    'selectedDates',
    'createdAt',
  ],
} as const

export const englishReviewSessionItemSchema = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    translate: { type: 'string' },
    isNew: { type: 'boolean' },
    level: {
      anyOf: [{ type: 'number' }, { type: 'null' }],
    },
    nextReviewAt: { type: 'string' },
  },
  required: ['word', 'translate', 'isNew', 'level', 'nextReviewAt'],
} as const

export const englishReviewSchema = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    translate: { type: 'string' },
    level: { type: 'number' },
    intervalDays: { type: 'number' },
    nextReviewAt: { type: 'string' },
    lastReviewedAt: { type: 'string' },
    reviewCount: { type: 'number' },
    createdAt: { type: 'string' },
  },
  required: [
    'word',
    'translate',
    'level',
    'intervalDays',
    'nextReviewAt',
    'lastReviewedAt',
    'reviewCount',
    'createdAt',
  ],
} as const

export const englishDictationItemSchema = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    translate: { type: 'string' },
  },
  required: ['word', 'translate'],
} as const

export const errorSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
  required: ['message'],
} as const
