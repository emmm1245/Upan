// 这个文件用于注册数学解题助手可调用的工具。
import type { ToolSet } from 'ai'

export type MathAgentToolMeta = {
  name: string
  displayName: string
  description: string
}

export const mathAgentToolMetas: MathAgentToolMeta[] = []

export function getMathAgentTools(): ToolSet {
  return {}
}
