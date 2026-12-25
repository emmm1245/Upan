// 这个文件用于读取和保存 UAgent 的模块级设置。
import fs from 'node:fs'
import path from 'node:path'

import { getRuntimePaths } from '../../config/paths'

export type UAgentSettings = {
  visualRepliesEnabled: boolean
  memoryEnabled: boolean
}

const DEFAULT_SETTINGS: UAgentSettings = {
  visualRepliesEnabled: true,
  memoryEnabled: true,
}

export function readUAgentSettings(): UAgentSettings {
  ensureUAgentRoot()

  try {
    const raw = fs.readFileSync(getUAgentSettingsPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<UAgentSettings>

    return {
      visualRepliesEnabled: parsed.visualRepliesEnabled !== false,
      memoryEnabled: typeof parsed.memoryEnabled === 'boolean' ? parsed.memoryEnabled : DEFAULT_SETTINGS.memoryEnabled,
    }
  } catch {
    writeUAgentSettings(DEFAULT_SETTINGS)
    return { ...DEFAULT_SETTINGS }
  }
}

export function writeUAgentSettings(input: Partial<UAgentSettings>): UAgentSettings {
  ensureUAgentRoot()

  const nextSettings = {
    ...readExistingSettingsWithoutInit(),
    ...input,
  }

  fs.writeFileSync(getUAgentSettingsPath(), `${JSON.stringify(nextSettings, null, 2)}\n`, 'utf-8')

  return nextSettings
}

function readExistingSettingsWithoutInit(): UAgentSettings {
  try {
    const raw = fs.readFileSync(getUAgentSettingsPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<UAgentSettings>

    return {
      visualRepliesEnabled: parsed.visualRepliesEnabled !== false,
      memoryEnabled: typeof parsed.memoryEnabled === 'boolean' ? parsed.memoryEnabled : DEFAULT_SETTINGS.memoryEnabled,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function ensureUAgentRoot() {
  fs.mkdirSync(getRuntimePaths().uagentRootDir, { recursive: true })
}

function getUAgentSettingsPath() {
  return path.join(getRuntimePaths().uagentRootDir, 'settings.json')
}
