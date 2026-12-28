// 这个文件用于复用 AI 思考控制偏好的本地读取、校验与保存逻辑。
import { readStorageValue, removeStorageValue, writeStorageValue } from '../utils/storage'

export type AiReasoningEffort = 'minimal' | 'low' | 'medium' | 'high' | 'max'

export type AiReasoningControl<T extends AiReasoningEffort = AiReasoningEffort> = {
  mode: 'none' | 'toggle' | 'effort'
  defaultEnabled?: boolean
  defaultEffort?: T
  efforts?: T[]
}

export type AiReasoningPreference<T extends AiReasoningEffort = AiReasoningEffort> = {
  enabled?: boolean
  effort?: T
}

export function readAiReasoningPreference<T extends AiReasoningEffort>(storageKey: string, control: AiReasoningControl<T>): AiReasoningPreference<T>
export function readAiReasoningPreference(storageKey: string, control: AiReasoningControl): AiReasoningPreference {
  const fallback = buildDefaultAiReasoningPreference(control)
  const rawValue = readStorageValue(storageKey)

  if (!rawValue) {
    return fallback
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<AiReasoningPreference>
    return normalizeAiReasoningPreference(control, parsed) ?? fallback
  } catch {
    return fallback
  }
}

export function writeAiReasoningPreference<T extends AiReasoningEffort>(storageKey: string, control: AiReasoningControl<T>, preference: AiReasoningPreference<T>): AiReasoningPreference<T>
export function writeAiReasoningPreference(
  storageKey: string,
  control: AiReasoningControl,
  preference: AiReasoningPreference,
): AiReasoningPreference {
  const normalized = normalizeAiReasoningPreference(control, preference) ?? buildDefaultAiReasoningPreference(control)

  if (control.mode === 'none') {
    removeStorageValue(storageKey)
    return normalized
  }

  writeStorageValue(storageKey, JSON.stringify(normalized))
  return normalized
}

export function buildDefaultAiReasoningPreference(control: AiReasoningControl): AiReasoningPreference {
  if (control.mode === 'toggle') {
    return {
      enabled: Boolean(control.defaultEnabled),
    }
  }

  if (control.mode === 'effort') {
    return {
      effort: resolveDefaultEffort(control),
    }
  }

  return {}
}

function normalizeAiReasoningPreference(
  control: AiReasoningControl,
  preference: Partial<AiReasoningPreference>,
): AiReasoningPreference | null {
  if (control.mode === 'toggle') {
    return {
      enabled: Boolean(preference.enabled),
    }
  }

  if (control.mode === 'effort') {
    const effort = preference.effort

    if (isAiReasoningEffort(effort) && (control.efforts ?? []).includes(effort)) {
      return {
        effort,
      }
    }

    return {
      effort: resolveDefaultEffort(control),
    }
  }

  return {}
}

function resolveDefaultEffort(control: AiReasoningControl) {
  const defaultEffort = control.defaultEffort

  if (isAiReasoningEffort(defaultEffort) && (control.efforts ?? []).includes(defaultEffort)) {
    return defaultEffort
  }

  return control.efforts?.[0] ?? 'medium'
}

function isAiReasoningEffort(value: unknown): value is AiReasoningEffort {
  return value === 'minimal' || value === 'low' || value === 'medium' || value === 'high' || value === 'max'
}
