// 这个文件用于封装 AI SDK 的统一文本、结构化和流式生成逻辑。
import { generateText, NoObjectGeneratedError, NoOutputGeneratedError, Output, streamText, type ModelMessage, type GenerateTextOnStepEndCallback, type ToolSet } from 'ai'
import type { ZodTypeAny, ZodArray } from 'zod'
import { z } from 'zod'

import { createAiChatModel, resolveAiFeatureConfig, resolveTemplateModelCapability } from './provider'
import type { AiProviderType } from './provider-presets'
import type { AiReasoningPreferenceInput } from './reasoning-controls'
import type { AiTemplateModelInput } from './validation'

type AiPromptOptions = {
  system?: string
  prompt: string
  maxOutputTokens?: number
  reasoningPreference?: AiReasoningPreferenceInput | null
}

type AiConversationOptions = {
  system?: string
  messages: ModelMessage[]
  maxOutputTokens?: number
  useProviderDefaultTemperature?: boolean
  reasoningPreference?: AiReasoningPreferenceInput | null
  onStepEnd?: GenerateTextOnStepEndCallback<ToolSet>
}

type AiObjectPromptOptions<TSchema extends ZodTypeAny> = AiPromptOptions & {
  schema: TSchema
  schemaName?: string
  schemaDescription?: string
  fallbackPrompt?: string
}

type AiArrayPromptOptions<TElement extends ZodTypeAny> = AiPromptOptions & {
  element: TElement
  schemaName?: string
  schemaDescription?: string
  fallbackPrompt?: string
}

type AiUsageSummary = {
  inputTokens?: number | undefined
  outputTokens?: number | undefined
  totalTokens?: number | undefined
}

type AiTextGenerationResult = {
  text: string
  finishReason: string
  usage: AiUsageSummary
}

export type AiTextStreamResult = {
  textStream: AsyncIterable<string>
  text: Promise<string>
  finishReason: Promise<string>
  usage: Promise<AiUsageSummary>
  mode: 'stream' | 'non-stream-fallback'
}

export type AiConversationStreamResult = ReturnType<typeof streamText>

type AiObjectGenerationResult<TObject> = {
  object: TObject
  finishReason: string
  usage: AiUsageSummary
  mode: 'structured' | 'json-fallback'
}

type AiArrayGenerationResult<TElement> = {
  array: TElement[]
  finishReason: string
  usage: AiUsageSummary
  mode: 'structured' | 'json-fallback'
}

const DEFAULT_TEST_TIMEOUT_MS = 15000

// 这个函数用于按功能绑定发起普通文本生成。
export async function generateAiText(featureKey: string, options: AiPromptOptions): Promise<AiTextGenerationResult> {
  const { binding, template } = resolveAiFeatureConfig(featureKey)

  try {
    const result = await generateText({
      include: { responseBody: true },
      model: createAiChatModel(template, binding.model, {
        ...(options.reasoningPreference === undefined ? {} : { reasoningPreference: options.reasoningPreference }),
      }),
      prompt: options.prompt,
      temperature: binding.temperature,
      timeout: binding.timeoutMs,
      maxRetries: 0,
      ...(options.maxOutputTokens === undefined ? {} : { maxOutputTokens: options.maxOutputTokens }),
      ...withOptionalString('instructions', options.system),
    })

    const text = result.text.trim()

    if (!text) {
      console.info('[AI][empty-text-response]', {
        featureKey,
        responseBody: result.finalStep.response.body,
      })
      throw new Error('AI 没有返回可用内容。')
    }

    return {
      text,
      finishReason: String(result.finishReason ?? 'other'),
      usage: readUsage(result.usage),
    }
  } catch (error) {
    logAiGenerationError(featureKey, error)
    throw toAiError(error, 'AI 请求失败。')
  }
}

// 这个函数用于按功能绑定发起流式文本生成。
export function streamAiText(featureKey: string, options: AiPromptOptions): AiTextStreamResult {
  const { binding, template } = resolveAiFeatureConfig(featureKey)

  if (!template.stream) {
    // 这个非流式降级是项目层为了尊重模板里的 stream 配置补的，不是 AI SDK 自带行为。
    const generation = observePromise(generateAiText(featureKey, options), 'AI 请求失败。')
    const text = observePromise(generation.then((result) => result.text), 'AI 请求失败。')
    const finishReason = observePromise(generation.then((result) => result.finishReason), 'AI 请求失败。')
    const usage = observePromise(generation.then((result) => result.usage), 'AI 请求失败。')

    return {
      textStream: createSingleChunkStream(text),
      text,
      finishReason,
      usage,
      mode: 'non-stream-fallback',
    }
  }

  const result = streamText({
    model: createAiChatModel(template, binding.model, {
      ...(options.reasoningPreference === undefined ? {} : { reasoningPreference: options.reasoningPreference }),
    }),
    prompt: options.prompt,
    temperature: binding.temperature,
    timeout: {
      chunkMs: binding.timeoutMs,
    },
    maxRetries: 0,
    ...(options.maxOutputTokens === undefined ? {} : { maxOutputTokens: options.maxOutputTokens }),
    ...withOptionalString('instructions', options.system),
  })
  const textPromise = observePromise(result.text.then((value) => value.trim()), 'AI 流式请求失败。')
  const finishReasonPromise = observePromise(
    result.finishReason.then((value) => String(value ?? 'other')),
    'AI 流式请求失败。',
  )
  const usagePromise = observePromise(result.usage.then((value) => readUsage(value)), 'AI 流式请求失败。')

  return {
    textStream: toSafeTextStream(result.textStream),
    text: textPromise,
    finishReason: finishReasonPromise,
    usage: usagePromise,
    mode: 'stream',
  }
}

// 这个函数用于按功能绑定发起基于消息数组的流式对话生成。
export function streamAiConversation(featureKey: string, options: AiConversationOptions): AiConversationStreamResult {
  const { binding, template } = resolveAiFeatureConfig(featureKey)

  return streamText({
    model: createAiChatModel(template, binding.model, {
      ...(options.reasoningPreference === undefined ? {} : { reasoningPreference: options.reasoningPreference }),
    }),
    messages: options.messages,
    ...(options.useProviderDefaultTemperature ? {} : { temperature: binding.temperature }),
    timeout: {
      chunkMs: binding.timeoutMs,
    },
    maxRetries: 0,
    ...(options.onStepEnd === undefined ? {} : { onStepEnd: options.onStepEnd }),
    ...(options.maxOutputTokens === undefined ? {} : { maxOutputTokens: options.maxOutputTokens }),
    ...withOptionalString('instructions', options.system),
  })
}

// 这个函数用于按功能绑定发起结构化生成。
export async function generateAiObject<TSchema extends ZodTypeAny>(
  featureKey: string,
  options: AiObjectPromptOptions<TSchema>,
): Promise<AiObjectGenerationResult<TSchema['_output']>> {
  const { binding, template } = resolveAiFeatureConfig(featureKey)
  const modelCapability = resolveTemplateModelCapability(template, binding.model)
  const modelOptions = modelCapability
    ? { supportsStructuredOutputs: modelCapability.supportsStructuredOutputs }
    : undefined

  try {
    const result = await generateText({
      model: createAiChatModel(template, binding.model, modelOptions),
      prompt: options.prompt,
      output: Output.object({
        schema: options.schema,
        ...withOptionalString('name', options.schemaName),
        ...withOptionalString('description', options.schemaDescription),
      }),
      temperature: binding.temperature,
      timeout: binding.timeoutMs,
      maxRetries: 0,
      ...(options.maxOutputTokens === undefined ? {} : { maxOutputTokens: options.maxOutputTokens }),
      ...withOptionalString('instructions', options.system),
    })

    return {
      object: result.output,
      finishReason: String(result.finishReason ?? 'other'),
      usage: readUsage(result.usage),
      mode: 'structured',
    }
  } catch (error) {
    logAiStructuredGenerationError(featureKey, 'object', error)
    if (isStructuredFallbackError(error)) {
      throw error
    }

    throw toAiError(error, 'AI 结构化生成失败。')
  }
}

// 这个函数用于按功能绑定发起结构化数组生成。
export async function generateAiArray<TElement extends ZodTypeAny>(
  featureKey: string,
  options: AiArrayPromptOptions<TElement>,
): Promise<AiArrayGenerationResult<TElement['_output']>> {
  const { binding, template } = resolveAiFeatureConfig(featureKey)
  const modelCapability = resolveTemplateModelCapability(template, binding.model)
  const modelOptions = modelCapability
    ? { supportsStructuredOutputs: modelCapability.supportsStructuredOutputs }
    : undefined

  try {
    const result = await generateText({
      model: createAiChatModel(template, binding.model, modelOptions),
      prompt: options.prompt,
      output: Output.array({
        element: options.element,
        ...withOptionalString('name', options.schemaName),
        ...withOptionalString('description', options.schemaDescription),
      }),
      temperature: binding.temperature,
      timeout: binding.timeoutMs,
      maxRetries: 0,
      ...(options.maxOutputTokens === undefined ? {} : { maxOutputTokens: options.maxOutputTokens }),
      ...withOptionalString('instructions', options.system),
    })

    return {
      array: result.output,
      finishReason: String(result.finishReason ?? 'other'),
      usage: readUsage(result.usage),
      mode: 'structured',
    }
  } catch (error) {
    logAiStructuredGenerationError(featureKey, 'array', error)
    if (isStructuredFallbackError(error)) {
      throw error
    }

    throw toAiError(error, 'AI 结构化数组生成失败。')
  }
}

// 这个函数用于在结构化生成失败时自动降级为文本 JSON 解析。
export async function generateAiObjectWithFallback<TSchema extends ZodTypeAny>(
  featureKey: string,
  options: AiObjectPromptOptions<TSchema>,
): Promise<AiObjectGenerationResult<TSchema['_output']>> {
  try {
    return await generateAiObject(featureKey, options)
  } catch (error) {
    if (!isStructuredFallbackError(error)) {
      throw error
    }

    // 这个降级流程是项目层为了兼容不同 OpenAI 兼容平台补的，不是 AI SDK 自带的自动 fallback。
    const textResult = await generateAiText(featureKey, {
      ...withOptionalString('system', options.system),
      prompt: options.fallbackPrompt ?? options.prompt,
    })

    return {
      object: parseJsonTextToSchema(options.schema, textResult.text),
      finishReason: textResult.finishReason,
      usage: textResult.usage,
      mode: 'json-fallback',
    }
  }
}

export async function testAiTemplateConnectionBySdk(template: {
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModelInput[]
  defaultModel: string
}) {
  const modelId = template.defaultModel || template.models[0]?.id

  if (!modelId) {
    throw new Error('模型列表至少保留一个有效模型。')
  }

  try {
    const result = await generateText({
      model: createAiChatModel(template, modelId),
      prompt: 'Reply with OK.',
      maxOutputTokens: 8,
      timeout: DEFAULT_TEST_TIMEOUT_MS,
      maxRetries: 0,
    })

    return {
      ok: true,
      message: '连接测试成功。',
      preview: trimText(result.text || 'OK'),
    }
  } catch (error) {
    throw toAiError(error, '测试连接失败。')
  }
}

// 这个函数用于在结构化数组生成失败时自动降级为文本 JSON 解析。
export async function generateAiArrayWithFallback<TElement extends ZodTypeAny>(
  featureKey: string,
  options: AiArrayPromptOptions<TElement>,
): Promise<AiArrayGenerationResult<TElement['_output']>> {
  try {
    return await generateAiArray(featureKey, options)
  } catch (error) {
    if (!isStructuredFallbackError(error)) {
      throw error
    }

    const textResult = await generateAiText(featureKey, {
      ...withOptionalString('system', options.system),
      prompt: options.fallbackPrompt ?? options.prompt,
    })
    const arraySchema = z.array(options.element) as ZodArray<TElement>

    return {
      array: parseJsonTextToSchema(arraySchema, textResult.text),
      finishReason: textResult.finishReason,
      usage: textResult.usage,
      mode: 'json-fallback',
    }
  }
}

export async function testAiTemplateStructuredOutputsBySdk(template: {
  providerType: AiProviderType
  name: string
  baseUrl: string
  apiKey: string
  models: AiTemplateModelInput[]
  defaultModel: string
}) {
  const modelId = template.defaultModel || template.models[0]?.id

  if (!modelId) {
    throw new Error('模型列表至少保留一个有效模型。')
  }

  try {
    const result = await generateText({
      model: createAiChatModel(template, modelId, {
        supportsStructuredOutputs: true,
      }),
      prompt: 'Return the result with the provided schema.',
      output: Output.object({
        schema: z.object({
          ok: z.boolean(),
        }),
        name: 'structured_output_probe',
        description: 'Probe whether the current provider supports schema-level structured outputs.',
      }),
      maxOutputTokens: 16,
      timeout: DEFAULT_TEST_TIMEOUT_MS,
      maxRetries: 0,
    })

    return {
      ok: true,
      message: `检测通过，默认模型 ${modelId} 支持 Schema 级 JSON。`,
      preview: JSON.stringify(result.output),
    }
  } catch (error) {
    throw toAiError(error, 'Schema 级 JSON 能力检测失败。')
  }
}

function readUsage(value: unknown): AiUsageSummary {
  if (!value || typeof value !== 'object') {
    return {}
  }

  const usage = value as {
    inputTokens?: unknown
    outputTokens?: unknown
    totalTokens?: unknown
  }

  return {
    inputTokens: typeof usage.inputTokens === 'number' ? usage.inputTokens : undefined,
    outputTokens: typeof usage.outputTokens === 'number' ? usage.outputTokens : undefined,
    totalTokens: typeof usage.totalTokens === 'number' ? usage.totalTokens : undefined,
  }
}

function withOptionalString<TKey extends string>(key: TKey, value: string | undefined): Partial<Record<TKey, string>> {
  return typeof value === 'string' ? { [key]: value } as Record<TKey, string> : {}
}

async function* createSingleChunkStream(textPromise: Promise<string>) {
  const text = (await textPromise).trim()

  if (text) {
    yield text
  }
}

async function* toSafeTextStream(textStream: AsyncIterable<string>) {
  try {
    for await (const chunk of textStream) {
      yield chunk
    }
  } catch (error) {
    throw toAiError(error, 'AI 流式请求失败。')
  }
}

function observePromise<T>(promise: PromiseLike<T>, fallbackMessage: string): Promise<T> {
  const observed = Promise.resolve(promise).catch((error) => {
    throw toAiError(error, fallbackMessage)
  })

  observed.catch(() => {})

  return observed
}

function parseJsonTextToSchema<TSchema extends ZodTypeAny>(schema: TSchema, rawText: string): TSchema['_output'] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
  const jsonText = extractJsonValue(cleaned)
  const parsed = JSON.parse(jsonText) as unknown
  const result = schema.safeParse(parsed)

  if (!result.success) {
    const details = result.error.issues.map((issue) => issue.message).join('；')

    throw new Error(details ? `AI 返回内容不符合预期：${details}` : 'AI 返回内容不符合预期。')
  }

  return result.data
}

function extractJsonValue(value: string) {
  if (
    (value.startsWith('{') && value.endsWith('}')) ||
    (value.startsWith('[') && value.endsWith(']'))
  ) {
    return value
  }

  const objectStart = value.indexOf('{')
  const objectEnd = value.lastIndexOf('}')
  const arrayStart = value.indexOf('[')
  const arrayEnd = value.lastIndexOf(']')

  const objectText = objectStart >= 0 && objectEnd > objectStart
    ? value.slice(objectStart, objectEnd + 1)
    : ''
  const arrayText = arrayStart >= 0 && arrayEnd > arrayStart
    ? value.slice(arrayStart, arrayEnd + 1)
    : ''

  if (arrayText && (!objectText || arrayStart < objectStart)) {
    return arrayText
  }

  if (objectText) {
    return objectText
  }

  throw new Error('AI 返回内容里没有找到 JSON 结构。')
}

function toAiError(error: unknown, fallbackMessage: string) {
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return new Error('AI 请求超时，请稍后再试。')
    }

    const invalidCompatibleMessage = readInvalidCompatibleResponseMessage(error)

    if (invalidCompatibleMessage) {
      return new Error(invalidCompatibleMessage)
    }

    if (isNoOutputGeneratedError(error)) {
      return new Error('AI 没有返回可用内容，请稍后重试。')
    }

    return new Error(error.message || fallbackMessage)
  }

  return new Error(fallbackMessage)
}

function isNoOutputGeneratedError(error: Error) {
  return (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    error.name === 'AI_NoOutputGeneratedError' ||
    error.name === 'NoOutputGeneratedError' ||
    error.message.includes('No output generated')
  )
}

function isStructuredFallbackError(error: unknown) {
  return NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)
}

function trimText(value: string) {
  const trimmed = value.trim()

  return trimmed.length > 200 ? `${trimmed.slice(0, 200)}...` : trimmed
}

function logAiGenerationError(featureKey: string, error: unknown) {
  if (!(error instanceof Error)) {
    console.info('[AI][generate-text-error]', {
      featureKey,
      error,
    })
    return
  }

  const aiError = error as Error & {
    text?: unknown
    cause?: unknown
    response?: unknown
  }

  console.info('[AI][generate-text-error]', {
    featureKey,
    name: aiError.name,
    message: aiError.message,
    text: aiError.text,
    cause: aiError.cause instanceof Error ? aiError.cause.message : aiError.cause,
    response: aiError.response,
    invalidResponseValue: extractInvalidResponseValue(aiError),
  })
}

function logAiStructuredGenerationError(
  featureKey: string,
  outputType: 'object' | 'array',
  error: unknown,
) {
  if (!(error instanceof Error)) {
    console.info('[AI][generate-structured-error]', {
      featureKey,
      outputType,
      error,
    })
    return
  }

  const aiError = error as Error & {
    text?: unknown
    cause?: unknown
    response?: unknown
  }

  console.info('[AI][generate-structured-error]', {
    featureKey,
    outputType,
    name: aiError.name,
    message: aiError.message,
    text: aiError.text,
    cause: aiError.cause instanceof Error ? aiError.cause.message : aiError.cause,
    response: aiError.response,
    invalidResponseValue: extractInvalidResponseValue(aiError),
  })
}

function readInvalidCompatibleResponseMessage(error: Error) {
  const aiError = error as Error & {
    cause?: unknown
  }
  const causeMessage = aiError.cause instanceof Error
    ? aiError.cause.message
    : typeof aiError.cause === 'string'
      ? aiError.cause
      : ''

  if (
    error.name === 'AI_APICallError' &&
    error.message.includes('Invalid JSON response') &&
    causeMessage.includes('"choices"') &&
    causeMessage.includes('received null')
  ) {
    return '当前模型返回了不兼容 OpenAI 标准的响应：choices 为 null。该模型/接口可用于部分文本场景，但不适合当前这类 AI SDK 结构化调用。'
  }

  return ''
}

function extractInvalidResponseValue(error: Error & { cause?: unknown }) {
  const causeMessage = error.cause instanceof Error
    ? error.cause.message
    : typeof error.cause === 'string'
      ? error.cause
      : ''

  const match = causeMessage.match(/Value:\s*([\s\S]*?)\.\nError message:/)

  if (!match) {
    return undefined
  }

  return match[1]?.trim()
}
