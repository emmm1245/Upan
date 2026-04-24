// 这个文件用于创建 MCP client、拉取工具并管理一次运行内的连接生命周期。
import { createMCPClient, type MCPClient } from '@ai-sdk/mcp'
import { Experimental_StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio'
import type { ToolSet } from 'ai'
import os from 'node:os'

import { listEnabledAiMcpServers, type AiMcpServerRecord } from './repository'
import type { AiMcpServerConfigInput } from './validation'

export type ResolvedMcpToolsResult = {
  tools: ToolSet
  toolMetas: Array<{
    name: string
    displayName: string
    description: string
  }>
  diagnostics: Array<{
    serverId: string
    serverName: string
    status: 'attached' | 'failed'
    toolCount: number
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

export async function resolveEnabledMcpTools() {
  return resolveMcpToolsFromServers(listEnabledAiMcpServers())
}

async function resolveMcpToolsFromServers(servers: AiMcpServerRecord[]): Promise<ResolvedMcpToolsResult> {
  const clients: MCPClient[] = []
  const mergedTools: ToolSet = {}
  const toolMetas: ResolvedMcpToolsResult['toolMetas'] = []
  const diagnostics: ResolvedMcpToolsResult['diagnostics'] = []

  for (const server of servers) {
    try {
      const client = await createClient(server.config)

      clients.push(client)

      const definitions = await client.listTools()
      const filteredDefinitions = definitions.tools.filter((tool) =>
        server.allowedTools.length === 0 || server.allowedTools.includes(tool.name),
      )
      const rawTools = client.toolsFromDefinitions({
        ...definitions,
        tools: filteredDefinitions,
      })

      for (const tool of filteredDefinitions) {
        const prefixedName = buildPrefixedToolName(server, tool.name)
        const currentTool = rawTools[tool.name]

        if (!currentTool) {
          continue
        }

        mergedTools[prefixedName] = currentTool
        toolMetas.push({
          name: prefixedName,
          displayName: tool.title?.trim() || `${server.name} / ${tool.name}`,
          description: tool.description?.trim() || `来自 ${server.name} 的 MCP 工具。`,
        })
      }

      diagnostics.push({
        serverId: server.id,
        serverName: server.name,
        status: 'attached',
        toolCount: filteredDefinitions.length,
        message: `已挂载 ${filteredDefinitions.length} 个工具。`,
      })
    } catch (error) {
      diagnostics.push({
        serverId: server.id,
        serverName: server.name,
        status: 'failed',
        toolCount: 0,
        message: error instanceof Error ? error.message : '连接 MCP 服务失败。',
      })
    }
  }

  return {
    tools: mergedTools,
    toolMetas,
    diagnostics,
    close: async () => {
      await Promise.allSettled(clients.map((client) => client.close()))
    },
  }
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
