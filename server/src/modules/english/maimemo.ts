// 这个文件用于读取并筛选墨墨背单词的当日生词。
import { getAiApiBindingByKey } from '../ai/repository'

const MAIMEMO_TODAY_ITEMS_URL = 'https://open.maimemo.com/open/api/v1/study/get_today_items'
const INCLUDED_RESPONSES = new Set(['VAGUE', 'FORGET'])

type MaimemoTodayItem = {
  voc_spelling?: unknown
  first_response?: unknown
}

type MaimemoTodayItemsResponse = {
  success?: unknown
  errors?: unknown
  data?: {
    today_items?: unknown
  }
}

export function hasMaimemoToken() {
  return Boolean(readMaimemoToken())
}

export async function fetchMaimemoTodayWords() {
  const token = readMaimemoToken()

  if (!token) {
    throw new Error('尚未配置墨墨背单词 Token，请先到设置里的其他API绑定保存。')
  }

  let response: Response

  try {
    response = await fetch(MAIMEMO_TODAY_ITEMS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        is_finished: true,
        is_new: false,
        limit: 999,
      }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new Error('暂时无法连接墨墨开放 API，请检查网络后重试。')
  }

  const payload = await readMaimemoResponse(response)

  if (!response.ok || payload.success !== true) {
    if (response.status === 401) {
      throw new Error('墨墨背单词 Token 无效或已过期，请重新保存后重试。')
    }

    throw new Error(readMaimemoError(payload) || '墨墨开放 API 返回异常，请稍后重试。')
  }

  const todayItems = payload.data?.today_items

  if (!Array.isArray(todayItems)) {
    throw new Error('墨墨开放 API 未返回有效的当日单词列表。')
  }

  return Array.from(new Set(
    todayItems
      .filter(isIncludedTodayItem)
      .map((item) => String(item.voc_spelling).trim().toLowerCase())
      .filter(Boolean),
  ))
}

function readMaimemoToken() {
  return getAiApiBindingByKey('maimemo')?.apiKey.trim() ?? ''
}

async function readMaimemoResponse(response: Response): Promise<MaimemoTodayItemsResponse> {
  try {
    return await response.json() as MaimemoTodayItemsResponse
  } catch {
    throw new Error('墨墨开放 API 返回了无法识别的数据。')
  }
}

function readMaimemoError(payload: MaimemoTodayItemsResponse) {
  if (!Array.isArray(payload.errors)) {
    return ''
  }

  const firstError = payload.errors[0]

  if (typeof firstError !== 'object' || firstError === null) {
    return ''
  }

  const message = (firstError as { msg?: unknown }).msg
  return typeof message === 'string' ? message.trim() : ''
}

function isIncludedTodayItem(item: unknown): item is MaimemoTodayItem & { voc_spelling: string } {
  if (typeof item !== 'object' || item === null) {
    return false
  }

  const todayItem = item as MaimemoTodayItem

  return typeof todayItem.voc_spelling === 'string'
    && Boolean(todayItem.voc_spelling.trim())
    && typeof todayItem.first_response === 'string'
    && INCLUDED_RESPONSES.has(todayItem.first_response)
}
