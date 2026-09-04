// 这个文件用于创建 MCP client、拉取工具并管理一次运行内的连接生命周期。
import { createMCPClient, type MCPClient, type MCPTransport } from '@ai-sdk/mcp'
import type { ToolSet } from 'ai'
import os from 'node:os'
import { createRequire } from 'node:module'

import { listEnabledAiMcpServers, type AiMcpServerRecord } from './repository'
import type { AiMcpServerConfigInput } from './validation'

const MCP_CONNECT_TIMEOUT_MS = 10_000
const MCP_OPERATION_TIMEOUT_MS = 8_000
const MCP_CONNECT_CONCURRENCY = 3

const require = createRequire(__filename)
const { Experimental_StdioMCPTransport } = require('@ai-sdk/mcp/mcp-stdio') as {
  Experimental_StdioMCPTransport: new (config: {
    command: string
    args?: string[]
    env?: Record<string, string>
  }) => MCPTransport
}

export type ResolvedMcpToolsResult = {
  tools: ToolSet
  toolMetas: Array<{
    name: string
    displayName: string
    description: string
    serverId: string
    serverName: string
  }>
  promptMetas: Array<{
    name: string
    description: string
    serverId: string
    serverName: string
  }>
  resourceMetas: Array<{
    uri: string
    name: string
    description: string
    mimeType: string
    serverId: string
    serverName: string
  }>
  serverMetas: Array<{
    serverId: string
    serverName: string
    instructions: string
    toolCount: number
    promptCount: number
    resourceCount: number
  }>
  diagnostics: Array<{
    serverId: string
    serverName: string
    status: 'attached' | 'failed'
    toolCount: number
    promptCount: number
    resourceCount: number
    attemptCount: number
    message: string
  }>
  close: () => Promise<void>
}

export async function testAiMcpServerConnection(config: AiMcpServerConfigInput) {
  let client: MCPClient | null = null

  try {
    client = await createClient(config)

    const definitions = await client.listTools()
    const tools = definitions.tools.map((tool) => ({
      name: tool.name,
      description: tool.description?.trim() || '',
    }))

    return {
      ok: true,
      message: `连接成功，发现 ${tools.length} 个工具。`,
      tools,
      serverInfo: client.serverInfo,
    }
  } finally {
    if (client) {
      await client.close()
    }
  }
}

export async function resolveEnabledMcpTools(abortSignal?: AbortSignal) {
  return resolveMcpToolsFromServers(listEnabledAiMcpServers(), abortSignal)
}

async function resolveMcpToolsFromServers(
  servers: AiMcpServerRecord[],
  abortSignal?: AbortSignal,
): Promise<ResolvedMcpToolsResult> {
  const clients: MCPClient[] = []
  const mergedTools: ToolSet = {}
  const toolMetas: ResolvedMcpToolsResult['toolMetas'] = []
  const promptMetas: ResolvedMcpToolsResult['promptMetas'] = []
  const resourceMetas: ResolvedMcpToolsResult['resourceMetas'] = []
  const serverMetas: ResolvedMcpToolsResult['serverMetas'] = []
  const diagnostics: ResolvedMcpToolsResult['diagnostics'] = []

  const snapshots = await mapWithConcurrency(
    servers,
    MCP_CONNECT_CONCURRENCY,
    (server) => resolveServerSnapshot(server, abortSignal),
  )

  for (const snapshot of snapshots) {

    if (snapshot.status === 'attached') {
      clients.push(snapshot.client)

      for (const [name, tool] of Object.entries(snapshot.tools)) {
        mergedTools[name] = tool
      }

      toolMetas.push(...snapshot.toolMetas)
      promptMetas.push(...snapshot.promptMetas)
      resourceMetas.push(...snapshot.resourceMetas)
      serverMetas.push(snapshot.serverMeta)
      diagnostics.push(snapshot.diagnostic)
      continue
    }

    try {
      await snapshot.client.close()
    } catch {
      // close best-effort for failed clients
    }

    diagnostics.push(snapshot.diagnostic)
  }

  return {
    tools: mergedTools,
    toolMetas,
    promptMetas,
    resourceMetas,
    serverMetas,
    diagnostics,
    close: async () => {
      await Promise.allSettled(clients.map((client) => client.close()))
    },
  }
}

async function resolveServerSnapshot(server: AiMcpServerRecord, abortSignal?: AbortSignal) {
  let lastError: unknown = null

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let client: MCPClient | null = null

    try {
      abortSignal?.throwIfAborted()
      client = await withTimeout(
        createClient(server.config),
        MCP_CONNECT_TIMEOUT_MS,
        `连接 MCP 服务「${server.name}」超时。`,
        (lateClient) => lateClient.close(),
      )
      abortSignal?.throwIfAborted()
      const definitions = await withTimeout(
        client.listTools(),
        MCP_OPERATION_TIMEOUT_MS,
        `读取 MCP 服务「${server.name}」工具超时。`,
      )
      const filteredDefinitions = definitions.tools.filter((tool) => server.allowedTools.includes(tool.name))
      const rawTools = client.toolsFromDefinitions({
        ...definitions,
        tools: filteredDefinitions,
      })
      const [promptsResult, resourcesResult] = await Promise.all([
        readMcpPrompts(client),
        readMcpResources(client),
      ])
      const tools: ToolSet = {}
      const toolMetas: ResolvedMcpToolsResult['toolMetas'] = []

      for (const tool of filteredDefinitions) {
        const prefixedName = buildPrefixedToolName(server, tool.name)
        const currentTool = rawTools[tool.name]

        if (!currentTool) {
          continue
        }

        tools[prefixedName] = currentTool as ToolSet[string]
        toolMetas.push({
          name: prefixedName,
          displayName: tool.title?.trim() || `${server.name} / ${tool.name}`,
          description: tool.description?.trim() || `来自 ${server.name} 的 MCP 工具。`,
          serverId: server.id,
          serverName: server.name,
        })
      }

      return {
        status: 'attached' as const,
        client,
        tools,
        toolMetas,
        promptMetas: promptsResult.prompts.map((prompt) => ({
          name: prompt.name,
          description: prompt.description?.trim() || '',
          serverId: server.id,
          serverName: server.name,
        })),
        resourceMetas: resourcesResult.resources.map((resource) => ({
          uri: resource.uri,
          name: resource.name?.trim() || resource.uri,
          description: resource.description?.trim() || '',
          mimeType: resource.mimeType?.trim() || '',
          serverId: server.id,
          serverName: server.name,
        })),
        serverMeta: {
          serverId: server.id,
          serverName: server.name,
          instructions: readServerInstructions(client.serverInfo),
          toolCount: filteredDefinitions.length,
          promptCount: promptsResult.prompts.length,
          resourceCount: resourcesResult.resources.length,
        },
        diagnostic: {
          serverId: server.id,
          serverName: server.name,
          status: 'attached' as const,
          toolCount: filteredDefinitions.length,
          promptCount: promptsResult.prompts.length,
          resourceCount: resourcesResult.resources.length,
          attemptCount: attempt,
          message: buildAttachMessage(filteredDefinitions.length, promptsResult.prompts.length, resourcesResult.resources.length, attempt),
        },
      }
    } catch (error) {
      lastError = error

      if (client) {
        try {
          await client.close()
        } catch {
          // ignore close errors after a failed attempt
        }
      }
    }
  }

  return {
    status: 'failed' as const,
    client: await createFailedPlaceholderClient(),
    diagnostic: {
      serverId: server.id,
      serverName: server.name,
      status: 'failed' as const,
      toolCount: 0,
      promptCount: 0,
      resourceCount: 0,
      attemptCount: 2,
      message: lastError instanceof Error ? lastError.message : '连接 MCP 服务失败。',
    },
  }
}

async function createFailedPlaceholderClient() {
  return {
    close: async () => undefined,
  } as MCPClient
}

function buildAttachMessage(toolCount: number, promptCount: number, resourceCount: number, attemptCount: number) {
  const parts = [`已挂载 ${toolCount} 个工具`]

  if (promptCount > 0) {
    parts.push(`${promptCount} 个 prompt`)
  }

  if (resourceCount > 0) {
    parts.push(`${resourceCount} 个 resource`)
  }

  if (attemptCount > 1) {
    parts.push(`第 ${attemptCount} 次尝试成功`)
  }

  return `${parts.join('，')}。`
}

async function readMcpPrompts(client: MCPClient) {
  try {
    const result = await withTimeout(
      client.experimental_listPrompts(),
      MCP_OPERATION_TIMEOUT_MS,
      '读取 MCP prompts 超时。',
    )
    return {
      prompts: result.prompts,
    }
  } catch {
    return {
      prompts: [],
    }
  }
}

async function readMcpResources(client: MCPClient) {
  try {
    const result = await withTimeout(
      client.listResources(),
      MCP_OPERATION_TIMEOUT_MS,
      '读取 MCP resources 超时。',
    )
    return {
      resources: result.resources,
    }
  } catch {
    return {
      resources: [],
    }
  }
}

function readServerInstructions(serverInfo: unknown) {
  if (typeof serverInfo !== 'object' || serverInfo === null) {
    return ''
  }

  const instructions = (serverInfo as { instructions?: unknown }).instructions

  return typeof instructions === 'string' ? instructions.trim() : ''
}

function buildPrefixedToolName(server: AiMcpServerRecord, toolName: string) {
  return `mcp__${toSlug(server.name || server.id)}__${toolName}`
}

function toSlug(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'server'
}

async function createClient(config: AiMcpServerConfigInput) {
  if (config.type === 'stdio') {
    return createMCPClient({
      transport: new Experimental_StdioMCPTransport(resolveStdioConfig(config)),
    })
  }

  return createMCPClient({
    transport: {
      type: config.type,
      url: config.url,
      ...(Object.keys(config.headers).length > 0 ? { headers: config.headers } : {}),
      redirect: 'error',
    },
  })
}

function resolveStdioConfig(config: Extract<AiMcpServerConfigInput, { type: 'stdio' }>) {
  if (os.platform() !== 'win32') {
    return {
      command: config.command,
      ...(config.args.length > 0 ? { args: config.args } : {}),
      ...(Object.keys(config.env).length > 0 ? { env: config.env } : {}),
    }
  }

  if (config.command.toLowerCase() !== 'npx') {
    return {
      command: config.command,
      ...(config.args.length > 0 ? { args: config.args } : {}),
      ...(Object.keys(config.env).length > 0 ? { env: config.env } : {}),
    }
  }

  return {
    command: 'cmd',
    args: ['/c', 'npx', ...config.args],
    ...(Object.keys(config.env).length > 0 ? { env: config.env } : {}),
  }
}

async function mapWithConcurrency<TInput, TOutput>(
  items: TInput[],
  concurrency: number,
  mapper: (item: TInput) => Promise<TOutput>,
) {
  const results = new Array<TOutput>(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await mapper(items[index]!)
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()),
  )
  return results
}

function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  message: string,
  onLateValue?: (value: T) => Promise<unknown> | unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      settled = true
      reject(new Error(message))
    }, timeoutMs)

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        if (settled) {
          void onLateValue?.(value)
          return
        }
        settled = true
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(error)
        }
      },
    )
  })
}
