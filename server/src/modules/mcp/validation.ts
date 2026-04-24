// 这个文件用于清洗和校验 MCP 配置输入。
export type AiMcpServerConfigInput = {
  type: 'http' | 'sse'
  url: string
  headers: Record<string, string>
} | {
  type: 'stdio'
  command: string
  args: string[]
  env: Record<string, string>
}

export type AiMcpServerInput = {
  name: string
  description: string
  enabled: boolean
  allowedTools: string[]
  discoveredTools: Array<{
    name: string
    description: string
  }>
  rawConfigText: string
  config: AiMcpServerConfigInput
}

export function normalizeAiMcpServerInput(input: unknown): AiMcpServerInput {
  if (!isRecord(input)) {
    throw new Error('MCP 配置格式不正确。')
  }

  return {
    name: readRequiredString(input.name, '服务名不能为空。'),
    description: readOptionalString(input.description),
    enabled: Boolean(input.enabled),
    allowedTools: normalizeAllowedTools(input.allowedTools),
    discoveredTools: normalizeDiscoveredTools(input.discoveredTools),
    rawConfigText: readOptionalString(input.rawConfigText),
    config: normalizeAiMcpServerConfigInput(input.config),
  }
}

export function normalizeAiMcpServerConfigInput(input: unknown): AiMcpServerConfigInput {
  if (!isRecord(input)) {
    throw new Error('MCP config 必须是对象。')
  }

  const type = normalizeTransportType(input.type)

  if (type === 'stdio') {
    return {
      type,
      command: normalizeCommand(readRequiredString(input.command, 'MCP command 不能为空。')),
      args: normalizeStringArray(input.args),
      env: normalizeHeaders(input.env),
    }
  }

  return {
    type,
    url: normalizeUrl(readRequiredString(input.url, 'MCP 服务地址不能为空。')),
    headers: normalizeHeaders(input.headers),
  }
}

function normalizeTransportType(value: unknown) {
  if (value !== 'http' && value !== 'sse' && value !== 'stdio') {
    throw new Error('MCP type 只支持 http、sse 或 stdio。')
  }

  return value
}

function normalizeCommand(value: string) {
  return value.trim()
}

function normalizeUrl(value: string) {
  let parsed: URL

  try {
    parsed = new URL(value)
  } catch {
    throw new Error('MCP 服务地址不是有效 URL。')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('MCP 服务地址只支持 http 或 https。')
  }

  parsed.hash = ''
  return parsed.toString().replace(/\/+$/, '')
}

function normalizeHeaders(input: unknown) {
  if (input === undefined) {
    return {}
  }

  if (!isRecord(input)) {
    throw new Error('MCP headers 必须是对象。')
  }

  const headers = Object.fromEntries(
    Object.entries(input)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .map(([key, value]) => [key.trim(), value.trim()])
      .filter(([key, value]) => key && value),
  )

  return headers
}

function normalizeAllowedTools(input: unknown) {
  if (input === undefined) {
    return []
  }

  if (!Array.isArray(input)) {
    throw new Error('MCP allowedTools 必须是字符串数组。')
  }

  const toolNames = Array.from(new Set(
    input
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean),
  ))

  return toolNames
}

function normalizeStringArray(input: unknown) {
  if (input === undefined) {
    return []
  }

  if (!Array.isArray(input)) {
    throw new Error('MCP args 必须是字符串数组。')
  }

  return input
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
}

function normalizeDiscoveredTools(input: unknown) {
  if (input === undefined) {
    return []
  }

  if (!Array.isArray(input)) {
    throw new Error('MCP discoveredTools 必须是数组。')
  }

  return Array.from(new Map(
    input
      .flatMap((item) => {
        if (!isRecord(item)) {
          return []
        }

        const name = typeof item.name === 'string' ? item.name.trim() : ''
        const description = typeof item.description === 'string' ? item.description.trim() : ''

        if (!name) {
          return []
        }

        return [[name, { name, description }] as const]
      }),
  ).values())
}

function readRequiredString(value: unknown, message: string) {
  if (typeof value !== 'string') {
    throw new Error(message)
  }

  const trimmed = value.trim()

  if (!trimmed) {
    throw new Error(message)
  }

  return trimmed
}

function readOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
