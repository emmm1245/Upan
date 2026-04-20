// 这个文件用于集中推断模型能力与上下文窗口等元数据。
import type { AiTemplateModelInput } from './validation'
import { normalizeBaseModelId, resolveKnownModelTokenPreset } from './model-token-presets'

export type ResolvedAiModelCapabilities = {
  supportsStructuredOutputs: boolean
  supportsVision: boolean
  supportsReasoning: boolean
  supportsToolCalling: boolean
  supportsEmbedding: boolean
  supportsRerank: boolean
  contextWindowTokens: number
  maxOutputTokens: number
}

const DEFAULT_CONTEXT_WINDOW_TOKENS = 128_000
const DEFAULT_MAX_OUTPUT_TOKENS = 16_384

const VISION_ALLOWED_MODELS = [
  'llava',
  'moondream',
  'minicpm',
  'gemini-1\\.5',
  'gemini-2\\.0',
  'gemini-2\\.5',
  'claude-3',
  'claude-haiku-4',
  'claude-sonnet-4',
  'claude-opus-4',
  'vision',
  'gemini-3(?:\\.\\d)?-(?:flash|pro)(?:-preview)?',
  'gemini-(?:flash|pro|flash-lite)-latest',
  'gemini-exp',
  'gpt-4o',
  'gpt-4\\.1',
  'gpt-4\\.5',
  'gpt-4(?:-[\\w-]+)',
  'gpt-5',
  'chatgpt-4o(?:-[\\w-]+)?',
  'o1',
  'o3',
  'o4',
  'qwen-vl',
  'qwen2-vl',
  'qwen2\\.5-vl',
  'qwen3-vl',
  'qwen3\\.[5-9]',
  'qwen2\\.5-omni',
  'qwen3-omni(?:-[\\w-]+)?',
  'qvq',
  'glm-4v',
  'glm-4(?:\\.\\d+)?v(?:-[\\w-]+)?',
  'glm-5v-turbo',
  'grok-vision-beta',
  'grok-4',
  'pixtral',
  'llama-4',
  'kimi-k2\\.5',
  'kimi-latest',
  'kimi-thinking-preview',
  'kimi-vl-a3b-thinking(?:-[\\w-]+)?',
  'deepseek-vl',
  'doubao-seed-1[.-][68]',
  'doubao-seed-2[.-]0(?:-[\\w-]+)?',
  'doubao-seed-code(?:-[\\w-]+)?',
  'step-1o',
  'step-1v',
  'qwen-omni(?:-[\\w-]+)?',
  'mimo-v2-omni',
  'internvl2',
  'gemma-?[34](?:[-.\\w]+)?',
  'gemma3(?:[-:\\w]+)?',
  'mistral-large-(?:2512|latest)',
  'mistral-medium-(?:2508|latest)',
  'mistral-small-(?:2506|latest)',
  'llama-guard-4(?:-[\\w-]+)?',
] as const

const VISION_EXCLUDED_MODELS = [
  'gpt-4-\\d+-preview',
  'gpt-4-turbo-preview',
  'gpt-4-32k',
  'gpt-4-\\d+',
  'o1-mini',
  'o3-mini',
  'o1-preview',
] as const

const FUNCTION_CALLING_ALLOWED_MODELS = [
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-4',
  'gpt-4\\.5',
  'gpt-oss(?:-[\\w-]+)?',
  'gpt-5',
  'o[34]',
  'o1(?:-[\\w-]+)?',
  'claude',
  'qwen',
  'qwen3',
  'hunyuan',
  'gemini(?:-[\\w.]+)?',
  'glm-4(?:-[\\w-]+)?',
  'glm-4\\.5(?:-[\\w-]+)?',
  'glm-4\\.7(?:-[\\w-]+)?',
  'glm-5(?:-[\\w-]+)?',
  'learnlm(?:-[\\w-]+)?',
  'deepseek',
  'gemma-?4(?:[-.\\w]+)?',
  'grok-3(?:-[\\w-]+)?',
  'grok-4(?:-[\\w-]+)?',
  'doubao-seed-1[.-][68]',
  'doubao-seed-2[.-]0(?:-[\\w-]+)?',
  'doubao-seed-code(?:-[\\w-]+)?',
  'kimi-k2',
  'ling-\\w+(?:-[\\w-]+)?',
  'ring-\\w+(?:-[\\w-]+)?',
  'minimax-m2',
  'minimax-m2(?:\\.\\d+)?(?:-[\\w-]+)?',
  'mimo-v2-flash',
  'mimo-v2-pro',
  'mimo-v2-omni',
  'glm-5v-turbo',
] as const

const FUNCTION_CALLING_EXCLUDED_MODELS = [
  'aqa(?:-[\\w-]+)?',
  'imagen(?:-[\\w-]+)?',
  'o1-mini',
  'o1-preview',
  'AIDC-AI/Marco-o1',
  'gemini-1\\.',
  'qwen-mt(?:-[\\w-]+)?',
  'gpt-5-chat(?:-[\\w-]+)?',
  'glm-4\\.5v',
  'gemini-.*-image',
  'deepseek-v3\\.2-speciale',
  'gemini-2\\.0-flash-preview-image-generation',
] as const

const REASONING_REGEX =
  /^(?!.*-non-reasoning\b)(o\d+(?:-[\w-]+)?|.*\b(?:reasoning|reasoner|thinking|think)\b.*|.*-[rR]\d+.*|.*\bqwq(?:-[\w-]+)?\b.*|.*\bgrok-(?:3-mini|4|4-fast)(?:-[\w-]+)?\b.*)$/i

const EMBEDDING_REGEX =
  /(?:^text-|embed|bge-|e5-|retrieval|uae-|gte-|jina-clip|jina-embeddings|voyage-)/i

const RERANK_REGEX =
  /(?:rerank|re-rank|re-ranker|re-retrieval|retriever)/i

const VISION_REGEX = createAllowExcludeRegex(VISION_ALLOWED_MODELS, VISION_EXCLUDED_MODELS)
const FUNCTION_CALLING_REGEX = createAllowExcludeRegex(FUNCTION_CALLING_ALLOWED_MODELS, FUNCTION_CALLING_EXCLUDED_MODELS)

export function resolveAiModelCapabilities(model: {
  id: string
  provider?: string
  supportsStructuredOutputs?: boolean
  visionOverride?: 'auto' | 'enabled' | 'disabled'
  reasoningOverride?: 'auto' | 'enabled' | 'disabled'
  toolCallingOverride?: 'auto' | 'enabled' | 'disabled'
  manualSupportsEmbedding?: boolean
  manualSupportsRerank?: boolean
  manualContextWindowTokens?: number
  manualMaxOutputTokens?: number
}): ResolvedAiModelCapabilities {
  const modelId = getLowerBaseModelName(model.id)
  const supportsEmbedding = readExplicitBoolean(model.manualSupportsEmbedding) ?? EMBEDDING_REGEX.test(modelId)
  const supportsRerank = readExplicitBoolean(model.manualSupportsRerank) ?? RERANK_REGEX.test(modelId)
  const supportsVision = readOverrideBoolean(model.visionOverride) ?? (
    !supportsEmbedding
    && !supportsRerank
    && VISION_REGEX.test(modelId)
  )
  const supportsReasoning = readOverrideBoolean(model.reasoningOverride) ?? (
    !supportsEmbedding
    && !supportsRerank
    && supportsReasoningByModel(modelId)
  )
  const supportsToolCalling = readOverrideBoolean(model.toolCallingOverride) ?? (
    !supportsEmbedding
    && !supportsRerank
    && !isImageOnlyModel(modelId)
    && supportsFunctionCallingByProvider(modelId, model.provider)
  )

  return {
    supportsStructuredOutputs: Boolean(model.supportsStructuredOutputs),
    supportsVision,
    supportsReasoning,
    supportsToolCalling,
    supportsEmbedding,
    supportsRerank,
    contextWindowTokens: normalizePositiveInteger(model.manualContextWindowTokens) ?? inferContextWindowTokens(modelId),
    maxOutputTokens: normalizePositiveInteger(model.manualMaxOutputTokens) ?? inferMaxOutputTokens(modelId),
  }
}

export function applyResolvedCapabilitiesToModel<TModel extends AiTemplateModelInput>(model: TModel) {
  const visionOverride = readOverride((model as { visionOverride?: unknown }).visionOverride)
  const reasoningOverride = readOverride((model as { reasoningOverride?: unknown }).reasoningOverride)
  const toolCallingOverride = readOverride((model as { toolCallingOverride?: unknown }).toolCallingOverride)
  const manualSupportsEmbedding = readExplicitBoolean((model as { manualSupportsEmbedding?: unknown }).manualSupportsEmbedding) ?? null
  const manualSupportsRerank = readExplicitBoolean((model as { manualSupportsRerank?: unknown }).manualSupportsRerank) ?? null
  const manualContextWindowTokens = normalizePositiveInteger((model as { manualContextWindowTokens?: unknown }).manualContextWindowTokens) ?? null
  const manualMaxOutputTokens = normalizePositiveInteger((model as { manualMaxOutputTokens?: unknown }).manualMaxOutputTokens) ?? null

  return {
    ...model,
    visionOverride,
    reasoningOverride,
    toolCallingOverride,
    manualSupportsEmbedding,
    manualSupportsRerank,
    manualContextWindowTokens,
    manualMaxOutputTokens,
    ...resolveAiModelCapabilities(model),
  }
}

function supportsFunctionCallingByProvider(modelId: string, provider: string | undefined) {
  if (isDeepSeekHybridInferenceModel(modelId) && (provider === 'dashscope' || provider === 'doubao')) {
    return false
  }

  return FUNCTION_CALLING_REGEX.test(modelId)
}

function isDeepSeekHybridInferenceModel(modelId: string) {
  return /deepseek-(?:v3|v3\.1|r1)/i.test(modelId)
}

function supportsReasoningByModel(modelId: string) {
  return (
    isOpenAIReasoningFamily(modelId)
    || isGPT5ReasoningFamily(modelId)
    || isClaudeReasoningFamily(modelId)
    || isGeminiReasoningFamily(modelId)
    || isGLMReasoningFamily(modelId)
    || isQwenReasoningFamily(modelId)
    || isDeepSeekReasoningFamily(modelId)
    || isDoubaoReasoningFamily(modelId)
    || isKimiReasoningFamily(modelId)
    || isGrokReasoningFamily(modelId)
    || isHunyuanReasoningFamily(modelId)
    || isMimoReasoningFamily(modelId)
    || REASONING_REGEX.test(modelId)
  )
}

function isOpenAIReasoningFamily(modelId: string) {
  return /^o\d+(?:-[\w-]+)?$/i.test(modelId)
}

function isGPT5ReasoningFamily(modelId: string) {
  return /^gpt-5(?:[.-]|$)/i.test(modelId)
}

function isClaudeReasoningFamily(modelId: string) {
  return /^claude-(?:3\.7|4|4\.0|4\.5|sonnet-4|haiku-4)/i.test(modelId)
}

function isGeminiReasoningFamily(modelId: string) {
  return /^gemini-(?:2\.5|3|3\.1)/i.test(modelId)
}

function isGLMReasoningFamily(modelId: string) {
  return /\b(?:glm-zero-preview|glm-4\.5|glm-5|glm-z1)\b/i.test(modelId)
}

function isQwenReasoningFamily(modelId: string) {
  return /\b(?:qwq|qwen.*(?:thinking|reasoning)|qwen3)\b/i.test(modelId)
}

function isDeepSeekReasoningFamily(modelId: string) {
  return /\bdeepseek-(?:reasoner|r1|v3\.1)\b/i.test(modelId)
}

function isDoubaoReasoningFamily(modelId: string) {
  return /\bdoubao.*(?:thinking|reasoning|seed-1[.-][68])\b/i.test(modelId)
}

function isKimiReasoningFamily(modelId: string) {
  return /\bkimi-(?:k2\.5|thinking)\b/i.test(modelId)
}

function isGrokReasoningFamily(modelId: string) {
  return /\bgrok-(?:3-mini|4|4-fast)\b/i.test(modelId)
}

function isHunyuanReasoningFamily(modelId: string) {
  return /\bhunyuan-t1\b/i.test(modelId)
}

function isMimoReasoningFamily(modelId: string) {
  return /\bmimo-v2\b/i.test(modelId)
}

function isImageOnlyModel(modelId: string) {
  return /(?:dall-e|imagen|flux|midjourney|stable-diffusion|sdxl)/i.test(modelId)
}

function createAllowExcludeRegex(allowed: readonly string[], excluded: readonly string[]) {
  const allowedPattern = allowed.join('|')
  const excludedPattern = excluded.join('|')

  return new RegExp(`\\b(?!(?:${excludedPattern}))(${allowedPattern})\\b`, 'i')
}

function normalizePositiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

function readExplicitBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : undefined
}

function readOverride(value: unknown) {
  return value === 'enabled' || value === 'disabled' ? value : 'auto'
}

function readOverrideBoolean(value: unknown) {
  if (value === 'enabled') {
    return true
  }

  if (value === 'disabled') {
    return false
  }

  return undefined
}

function getLowerBaseModelName(modelId: string, separator = '/') {
  return normalizeBaseModelId(modelId, separator)
}

function inferContextWindowTokens(modelId: string) {
  const preset = resolveKnownModelTokenPreset(modelId)

  if (preset) {
    return preset.contextWindowTokens
  }

  if (modelId.includes('gpt-4.1')) {
    return 1_047_576
  }

  if (modelId.includes('gpt-5-chat')) {
    return 128_000
  }

  if (/gpt-5(?:[.-]|$)/.test(modelId)) {
    return 400_000
  }

  if (modelId.includes('claude')) {
    return 200_000
  }

  if (modelId.includes('gemini-1.5') || modelId.includes('gemini-2.0') || modelId.includes('gemini-2.5')) {
    return 1_000_000
  }

  if (modelId.includes('deepseek') || modelId.includes('qwen') || modelId.includes('grok')) {
    return 128_000
  }

  return DEFAULT_CONTEXT_WINDOW_TOKENS
}

function inferMaxOutputTokens(modelId: string) {
  const preset = resolveKnownModelTokenPreset(modelId)

  if (preset) {
    return preset.maxOutputTokens
  }

  if (/gpt-5(?:[.-]|$)/.test(modelId) || modelId.includes('gpt-4.1')) {
    return 128_000
  }

  if (modelId.includes('claude') || modelId.includes('gemini')) {
    return 32_000
  }

  return DEFAULT_MAX_OUTPUT_TOKENS
}
