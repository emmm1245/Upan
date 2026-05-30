// 这个文件用于集中维护常用模型的人工 token 窗口与输出上限预设。
export type ModelTokenPreset = {
  contextWindowTokens: number
  maxOutputTokens: number
}

type ModelTokenPresetMatcher = {
  pattern: RegExp
  preset: ModelTokenPreset
}

const MODEL_TOKEN_PRESET_MATCHERS: ModelTokenPresetMatcher[] = [
  // OpenAI GPT-5 系列
  {
    pattern: /^gpt-5-chat(?:[.-]|$)/i,
    preset: { contextWindowTokens: 128_000, maxOutputTokens: 128_000 },
  },
  {
    pattern: /^(?:gpt-5(?:[.-]|$)|gpt-5\.\d+(?:[.-]|$)|gpt-5-codex(?:[.-]|$)|gpt-5\.\d+-codex(?:[.-]|$)|codex-mini-latest$)/i,
    preset: { contextWindowTokens: 400_000, maxOutputTokens: 128_000 },
  },

  // DeepSeek V4
  {
    pattern: /^deepseek-v4-pro(?:[.-]|$)/i,
    preset: { contextWindowTokens: 128_000, maxOutputTokens: 64_000 },
  },
  {
    pattern: /^deepseek-v4(?:-[\w]+)?(?:[.-]|$)/i,
    preset: { contextWindowTokens: 128_000, maxOutputTokens: 16_384 },
  },
  // DeepSeek (legacy, for OAI-compatible providers)
  {
    pattern: /^(?:deepseek-chat|deepseek-v3(?:\.2)?)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 128_000, maxOutputTokens: 8_000 },
  },
  {
    pattern: /^(?:deepseek-reasoner|deepseek-r1)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 128_000, maxOutputTokens: 64_000 },
  },

  // Kimi K2.5 / K2 新系列
  {
    pattern: /^(?:kimi-k2(?:\.5)?|kimi-k2-\d{4}-preview|kimi-k2-turbo-preview|kimi-k2-thinking(?:-turbo)?)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 256_000, maxOutputTokens: 32_768 },
  },

  // GLM 4.7 - 5.1
  {
    pattern: /^(?:glm-4\.7|glm-5(?:\.1)?)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 200_000, maxOutputTokens: 128_000 },
  },

  // 豆包 1.6 - 2.0 与 code 系列
  {
    pattern: /^(?:doubao-seed-(?:code|2(?:[.-]0)?-code))(?:[.-]|$)/i,
    preset: { contextWindowTokens: 256_000, maxOutputTokens: 64_000 },
  },
  {
    pattern: /^(?:doubao-seed-(?:1(?:[.-]6)|2(?:[.-]0))(?:-(?:thinking|flash|pro|lite|mini))?)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 256_000, maxOutputTokens: 64_000 },
  },

  // MiniMax M2.5 / M2.7
  {
    pattern: /^(?:minimax-)?m2\.(?:5|7)(?:-highspeed)?(?:[.-]|$)/i,
    preset: { contextWindowTokens: 204_800, maxOutputTokens: 64_000 },
  },
  {
    pattern: /^minimax-m2(?:\.(?:5|7))?(?:-highspeed)?(?:[.-]|$)/i,
    preset: { contextWindowTokens: 204_800, maxOutputTokens: 64_000 },
  },

  // Qwen3 及以上的常用文本 / coder 系列
  {
    pattern: /^qwen-plus(?:[.-]|$)/i,
    preset: { contextWindowTokens: 1_000_000, maxOutputTokens: 32_768 },
  },
  {
    pattern: /^qwen3\.\d+-plus(?:[.-]|$)/i,
    preset: { contextWindowTokens: 1_000_000, maxOutputTokens: 65_536 },
  },
  {
    pattern: /^qwen3-max-preview(?:[.-]|$)/i,
    preset: { contextWindowTokens: 81_920, maxOutputTokens: 32_768 },
  },
  {
    pattern: /^qwen3-max(?:[.-]|$)/i,
    preset: { contextWindowTokens: 262_144, maxOutputTokens: 65_536 },
  },
  {
    pattern: /^qwen3-coder-(?:plus|flash)(?:[.-]|$)/i,
    preset: { contextWindowTokens: 1_000_000, maxOutputTokens: 65_536 },
  },
  {
    pattern: /^qwen3-coder(?:[.-]|$)/i,
    preset: { contextWindowTokens: 262_144, maxOutputTokens: 65_536 },
  },
]

export function resolveKnownModelTokenPreset(modelId: string): ModelTokenPreset | null {
  const normalized = normalizeBaseModelId(modelId)

  if (!normalized) {
    return null
  }

  for (const matcher of MODEL_TOKEN_PRESET_MATCHERS) {
    if (matcher.pattern.test(normalized)) {
      return matcher.preset
    }
  }

  return null
}

export function normalizeBaseModelId(modelId: string, separator = '/') {
  const parts = modelId.trim().split(separator)
  return (parts[parts.length - 1] ?? '').toLowerCase()
}
