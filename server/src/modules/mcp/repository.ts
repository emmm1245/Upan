// 这个文件用于封装 MCP 配置的最小持久化读写逻辑。
import { getDatabase } from '../../db/database'

export type AiMcpServerConfigRecord = {
  type: 'http' | 'sse'
  url: string
  headers: Record<string, string>
} | {
  type: 'stdio'
  command: string
  args: string[]
  env: Record<string, string>
}

export type AiMcpServerRecord = {
  id: string
  name: string
  description: string
  enabled: boolean
  allowedTools: string[]
  discoveredTools: Array<{
    name: string
    description: string
  }>
  rawConfigText: string
  config: AiMcpServerConfigRecord
  createdAt: string
  updatedAt: string
}

type AiMcpServerRow = {
  id: string
  name: string
  description: string
  enabled: number
  allowed_tools_json: string
  discovered_tools_json: string
  raw_config_text: string
  config_json: string
  created_at: string
  updated_at: string
}

export function listAiMcpServers() {
  const db = getDatabase()
  const rows = db.prepare(`
      SELECT id, name, description, enabled, allowed_tools_json, discovered_tools_json, raw_config_text, config_json, created_at, updated_at
      FROM ai_mcp_servers
      ORDER BY enabled DESC, updated_at DESC, id DESC
    `).all() as AiMcpServerRow[]

  return rows.map(mapAiMcpServerRow)
}

export function listEnabledAiMcpServers() {
  return listAiMcpServers().filter((item) => item.enabled)
}

export function getAiMcpServerById(id: string) {
  const db = getDatabase()
  const row = db.prepare(`
      SELECT id, name, description, enabled, allowed_tools_json, discovered_tools_json, raw_config_text, config_json, created_at, updated_at
      FROM ai_mcp_servers
      WHERE id = ?
    `).get(id) as AiMcpServerRow | undefined

  return row ? mapAiMcpServerRow(row) : null
}

export function createAiMcpServer(input: AiMcpServerRecord) {
  const db = getDatabase()

  db.prepare(`
      INSERT INTO ai_mcp_servers (
        id,
        name,
        description,
        enabled,
        allowed_tools_json,
        discovered_tools_json,
        raw_config_text,
        config_json,
        created_at,
        updated_at
      )
      VALUES (
        @id,
        @name,
        @description,
        @enabled,
        @allowed_tools_json,
        @discovered_tools_json,
        @raw_config_text,
        @config_json,
        @created_at,
        @updated_at
      )
    `).run({
    id: input.id,
    name: input.name,
    description: input.description,
    enabled: input.enabled ? 1 : 0,
    allowed_tools_json: JSON.stringify(input.allowedTools),
    discovered_tools_json: JSON.stringify(input.discoveredTools),
    raw_config_text: input.rawConfigText,
    config_json: JSON.stringify(input.config),
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })

  return getAiMcpServerById(input.id)
}

export function updateAiMcpServer(id: string, input: Omit<AiMcpServerRecord, 'id' | 'createdAt'>) {
  const db = getDatabase()
  const result = db.prepare(`
      UPDATE ai_mcp_servers
      SET name = @name,
          description = @description,
          enabled = @enabled,
          allowed_tools_json = @allowed_tools_json,
          discovered_tools_json = @discovered_tools_json,
          raw_config_text = @raw_config_text,
          config_json = @config_json,
          updated_at = @updated_at
      WHERE id = @id
    `).run({
    id,
    name: input.name,
    description: input.description,
    enabled: input.enabled ? 1 : 0,
    allowed_tools_json: JSON.stringify(input.allowedTools),
    discovered_tools_json: JSON.stringify(input.discoveredTools),
    raw_config_text: input.rawConfigText,
    config_json: JSON.stringify(input.config),
    updated_at: input.updatedAt,
  })

  return result.changes > 0 ? getAiMcpServerById(id) : null
}

export function deleteAiMcpServer(id: string) {
  const db = getDatabase()
  const result = db.prepare('DELETE FROM ai_mcp_servers WHERE id = ?').run(id)

  return result.changes > 0
}

function mapAiMcpServerRow(row: AiMcpServerRow): AiMcpServerRecord {
  const legacyAllowedTools = parseLegacyAllowedTools(row.config_json)
  const allowedTools = normalizeAllowedTools(row.allowed_tools_json)

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    enabled: Boolean(row.enabled),
    allowedTools: allowedTools.length > 0 ? allowedTools : legacyAllowedTools,
    discoveredTools: normalizeDiscoveredTools(row.discovered_tools_json),
    rawConfigText: row.raw_config_text,
    config: parseConfigJson(row.config_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function parseConfigJson(input: string): AiMcpServerConfigRecord {
  try {
    const parsed = JSON.parse(input) as unknown

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createDefaultHttpConfig()
    }

    const record = parsed as Record<string, unknown>

    if (record.type === 'stdio' || typeof record.command === 'string') {
      const command = typeof record.command === 'string' ? record.command.trim() : ''
      const args = normalizeStringArray(record.args)
      const env = normalizeHeaders(record.env)

      if (!command) {
        return createDefaultStdioConfig()
      }

      return {
        type: 'stdio',
        command,
        args,
        env,
      }
    }

    const type = record.type === 'sse' || record.transportType === 'sse' ? 'sse' : 'http'
    const url = typeof record.url === 'string' ? record.url.trim() : ''
    const headers = normalizeHeaders(record.headers)

    return {
      type,
      url,
      headers,
    }
  } catch {
    return createDefaultHttpConfig()
  }
}

function normalizeHeaders(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(input)
      .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string')
      .map(([key, value]) => [key.trim(), value.trim()])
      .filter(([key, value]) => key && value),
  )
}

function normalizeAllowedTools(input: unknown) {
  if (typeof input === 'string') {
    try {
      return normalizeAllowedTools(JSON.parse(input) as unknown)
    } catch {
      return []
    }
  }

  if (!Array.isArray(input)) {
    return []
  }

  return Array.from(new Set(
    input
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean),
  ))
}

function normalizeStringArray(input: unknown) {
  if (!Array.isArray(input)) {
    return []
  }

  return input
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
}

function parseLegacyAllowedTools(input: string) {
  try {
    const parsed = JSON.parse(input) as unknown

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return []
    }

    return normalizeAllowedTools((parsed as { allowedTools?: unknown }).allowedTools)
  } catch {
    return []
  }
}

function normalizeDiscoveredTools(input: unknown) {
  if (typeof input === 'string') {
    try {
      return normalizeDiscoveredTools(JSON.parse(input) as unknown)
    } catch {
      return []
    }
  }

  if (!Array.isArray(input)) {
    return []
  }

  return Array.from(new Map(
    input
      .flatMap((item) => {
        if (typeof item !== 'object' || item === null) {
          return []
        }

        const record = item as Record<string, unknown>
        const name = typeof record.name === 'string' ? record.name.trim() : ''
        const description = typeof record.description === 'string' ? record.description.trim() : ''

        if (!name) {
          return []
        }

        return [[name, { name, description }] as const]
      }),
  ).values())
}

function createDefaultHttpConfig(): AiMcpServerConfigRecord {
  return {
    type: 'http',
    url: '',
    headers: {},
  }
}

function createDefaultStdioConfig(): AiMcpServerConfigRecord {
  return {
    type: 'stdio',
    command: '',
    args: [],
    env: {},
  }
}
