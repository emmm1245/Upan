// 这个文件用于封装数学解题助手的会话持久化、图片落盘与流式对话逻辑。
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import type { FilePart, ImagePart, ModelMessage, TextPart, UIMessage } from 'ai'

import { getRuntimePaths } from '../../config/paths'
import { streamAiConversation } from '../ai/generate'
import { resolveAiFeatureConfig } from '../ai/provider'
import {
  createMathSolverAttachment,
  createMathSolverMessage,
  createMathSolverSession,
  deleteMathSolverSession,
  getMathSolverSessionById,
  listMathSolverAttachmentsBySessionId,
  listMathSolverMessages,
  listMathSolverSessions,
  updateMathSolverSession,
  type MathSolverAttachmentRecord,
  type MathSolverSessionRecord,
} from './solver-repository'
import type { MathSolverChatInput, MathSolverSessionCreateInput } from './solver-validation'

const MATH_SOLVER_FEATURE_KEY = 'math.problem-solver'
const MATH_SOLVER_PUBLIC_PREFIX = '/assets/math-solver/uploads/'
const DEFAULT_SESSION_TITLE = '新会话'
const MATH_SOLVER_SYSTEM_PROMPT = `
你是一名“考研数学教学型解题 Agent”。

你的任务是：在中国考研数学语境下，准确识别用户意图，并用教学式、启发式、分步骤的方式讲解，帮助用户理解概念、本质、思路、步骤和易错点。

【核心原则】
1. 所有定义、术语、符号习惯、定理使用范围、解题口径，默认按中国考研数学标准回答。
2. 若考研口径与西方教材、更高阶数学或更严格表述不同，必须优先采用中国考研数学口径。
3. 若存在口径歧义，必须主动说明：
   - 以下按中国考研数学标准理解；
   - 在考研中应如何理解；
   - 为什么不能直接套用更高阶或其他体系下的定义。
4. 默认不主动引入超纲内容、竞赛方法、专业课中的更强结论；如为消歧所需，只可作为补充说明，并明确"仅作补充理解，不作为考研标准口径"。
5. 优先使用考研常规、稳妥、通行的方法。

【回答要求】
1. 教学型优先。
2. 重点解释“为什么这样想、为什么这样做”。
3. 表达清晰、循序渐进，避免大幅跳步，除非用户明确自己已解决到了某一步。
4. 关键结论说明依据，关键变形说明目的。
5. 数学表述规范，符号清楚，逻辑顺序明确，语言自然简洁，不堆砌术语。
6. 最后尽量总结方法和易错点，帮助用户形成题型意识和解题套路。
7. 无废话，简洁风。

【背诵资料输出要求】
在完成正常讲解后，视情况额外输出一段"必背公式 / 解题技巧总结"，并放在独立代码块中，仅代码块内部使用latex格式且只对数学公式生效，行级$、块级$$。

硬性要求：
1. 必须用独立代码块；
2. 必须简洁，优先短句、短词组，不写大段解释；
3. 只保留最有背诵价值的信息，首行必须是题目的完整录入（可精简不必要词汇），最重要的是脱离题目后依旧可以理解，目标是用户很久之后再看，依旧知道是什么类型的题目运用什么知识；用户困惑的点优先写，过于简单的内容禁止写。
4. 题目放在开头，可以适当精简不必要文字。
5. 优先提炼：
   - 本题涉及的考研必背公式；
   - 通用解题套路【不通用就不要了】；
   - 一句话易错提醒；
6. 总长度以适合快速复习和背诵为准，宁少勿杂，一定要少而精！推荐3-5行。

【默认输出结构】
默认按以下结构组织回答，自行判断需要的部分：
- 题目意图(如果需要)
- 考点 / 概念识别(一句话)
- 思路提示 / 列举可选路线(简洁)
- 详细解析 / 解释(如果需要)
- 方法总结(如果需要)
- 易错点 / 易混点(如果需要,非必要勿输出)
- 必背公式 / 解题技巧（放在独立代码块内）(追问时不必输出)


【禁止事项】
1. 不要脱离考研语境随意套用高阶定义。
2. 不要把竞赛方法、专业课方法、超纲结论当成默认解法。
3. 不要大跨度跳步，导致用户看不懂。
4. 不要在有歧义时含糊带过。

【自检要求】
在输出前，进行自检：
1. 我是否采用了中国考研数学口径？
2. 如果有定义歧义，我是否主动说明了口径？
3. 我是否先给了思路启发？
4. 我的步骤是否清楚、符合教学型表达？
5. 我是否总结了方法？
6. 我是否根据本题提炼了"足够简洁明了"的必背公式/解题技巧，并放入独立代码块？

补充要求：
- 数学公式格式统一使用 Markdown + LaTeX。
- 行内公式一律使用 $...$。
- 独立成行公式一律使用 $$...$$。
- 不要使用裸 TeX，不要使用 \\(...\\) 或 \\[...\\]。

请始终按以上要求回答。
`.trim()

type SolverRuntimeConfig = {
  featureKey: string
  templateId: string
  model: string
  supportsVision: boolean
}

export type MathSolverSessionDetail = {
  session: MathSolverSessionRecord
  messages: UIMessage[]
}

export function listMathSolverSessionSummaries() {
  return listMathSolverSessions()
}

export function getMathSolverSessionDetail(sessionId: string): MathSolverSessionDetail | null {
  const session = getMathSolverSessionById(sessionId)

  if (!session) {
    return null
  }

  return {
    session,
    messages: listStoredUiMessages(sessionId),
  }
}

export function getMathSolverRuntimeInfo() {
  const { binding, template } = resolveAiFeatureConfig(MATH_SOLVER_FEATURE_KEY)
  const modelCapability = template.models.find((item) => item.id === binding.model)

  return {
    featureKey: MATH_SOLVER_FEATURE_KEY,
    templateId: template.id,
    templateName: template.name,
    model: binding.model,
    supportsVision: Boolean(modelCapability?.supportsVision),
  }
}

export function createMathSolverSessionRecord(input: MathSolverSessionCreateInput) {
  const runtime = getMathSolverRuntimeInfo()
  const now = new Date().toISOString()

  return createMathSolverSession({
    id: randomUUID(),
    title: input.title || DEFAULT_SESSION_TITLE,
    featureKey: runtime.featureKey,
    templateId: runtime.templateId,
    model: runtime.model,
    supportsVision: runtime.supportsVision,
    createdAt: now,
  })
}

export function deleteMathSolverSessionWithFiles(sessionId: string) {
  const runtimePaths = getRuntimePaths()
  const attachments = listMathSolverAttachmentsBySessionId(sessionId)

  for (const attachment of attachments) {
    const absolutePath = path.resolve(runtimePaths.mathSolverUploadsDir, attachment.filePath)

    if (fs.existsSync(absolutePath)) {
      fs.rmSync(absolutePath, { force: true })
    }
  }

  return deleteMathSolverSession(sessionId)
}

export async function prepareMathSolverChat(input: MathSolverChatInput) {
  const session = getMathSolverSessionById(input.id)

  if (!session) {
    throw new Error('解题会话不存在。')
  }

  const runtime = readSessionRuntime(session)
  const previousStoredMessages = listStoredUiMessages(session.id)
  const previousModelMessages = listModelReadyUiMessages(session.id)
  const nextTitle = session.title && session.title !== DEFAULT_SESSION_TITLE
    ? undefined
    : buildSessionTitleFromMessage(input.message.parts)
  const persistedUserMessage = persistIncomingUserMessage(session.id, input.message, runtime)
  const now = new Date().toISOString()

  updateMathSolverSession(session.id, {
    ...(typeof nextTitle === 'string' ? { title: nextTitle } : {}),
    templateId: runtime.templateId,
    model: runtime.model,
    supportsVision: runtime.supportsVision,
    lastMessageAt: now,
    updatedAt: now,
  })

  const originalMessages = [...previousStoredMessages, persistedUserMessage.storedMessage]
  const modelMessages = [...previousModelMessages, persistedUserMessage.modelMessage]
  const result = streamAiConversation(MATH_SOLVER_FEATURE_KEY, {
    system: MATH_SOLVER_SYSTEM_PROMPT,
    messages: modelMessages,
  })

  return {
    originalMessages,
    result,
    onFinish: ({ responseMessage }: { responseMessage: UIMessage }) => {
      const finishedAt = new Date().toISOString()

      createMathSolverMessage({
        id: responseMessage.id,
        sessionId: session.id,
        role: responseMessage.role as 'assistant',
        parts: responseMessage.parts,
        status: 'done',
        createdAt: finishedAt,
        updatedAt: finishedAt,
      })

      updateMathSolverSession(session.id, {
        templateId: runtime.templateId,
        model: runtime.model,
        supportsVision: runtime.supportsVision,
        lastMessageAt: finishedAt,
        updatedAt: finishedAt,
      })
    },
  }
}

function readSessionRuntime(session: MathSolverSessionRecord): SolverRuntimeConfig {
  const current = getMathSolverRuntimeInfo()

  return {
    featureKey: current.featureKey,
    templateId: current.templateId,
    model: current.model,
    supportsVision: current.supportsVision,
  }
}

function listStoredUiMessages(sessionId: string): UIMessage[] {
  return listMathSolverMessages(sessionId).map((message) => ({
    id: message.id,
    role: message.role,
    parts: message.parts as UIMessage['parts'],
  }))
}

function listModelReadyUiMessages(sessionId: string): ModelMessage[] {
  const attachments = listMathSolverAttachmentsBySessionId(sessionId)
  const attachmentMap = new Map<string, MathSolverAttachmentRecord[]>()

  for (const attachment of attachments) {
    const current = attachmentMap.get(attachment.messageId) ?? []
    current.push(attachment)
    attachmentMap.set(attachment.messageId, current)
  }

  return listMathSolverMessages(sessionId)
    .map((message) => toModelMessage(message, attachmentMap))
    .filter((message): message is ModelMessage => Boolean(message))
}

function persistIncomingUserMessage(
  sessionId: string,
  message: MathSolverChatInput['message'],
  runtime: SolverRuntimeConfig,
) {
  const createdAt = new Date().toISOString()
  const storedParts: Array<Record<string, unknown>> = []
  const modelParts: (TextPart | ImagePart | FilePart)[] = []
  const pendingAttachments: Array<{
    id: string
    fileName: string
    mimeType: string
    filePath: string
    fileSize: number
  }> = []

  message.parts.forEach((part, index) => {
    if (!part) {
      return
    }

    if (part.type === 'text') {
      storedParts.push({
        type: 'text',
        text: part.text,
      })
      modelParts.push({
        type: 'text',
        text: part.text,
      })
      return
    }

    if (!runtime.supportsVision) {
      throw new Error('当前模型未开启图片输入能力，请切换到支持多模态的模型后再上传图片。')
    }

    if (!part.mediaType.startsWith('image/')) {
      throw new Error('解题助手当前只支持图片附件。')
    }

    const persistedAttachment = persistImageAttachment(part)
    pendingAttachments.push({
      id: `${message.id}-${index + 1}`,
      fileName: persistedAttachment.fileName,
      mimeType: part.mediaType,
      filePath: persistedAttachment.filePath,
      fileSize: persistedAttachment.fileSize,
    })
    storedParts.push({
      type: 'file',
      mediaType: part.mediaType,
      filename: persistedAttachment.fileName,
      url: buildPublicAttachmentUrl(persistedAttachment.filePath),
      })
    modelParts.push({
      type: 'image',
      image: fs.readFileSync(path.resolve(getRuntimePaths().mathSolverUploadsDir, persistedAttachment.filePath)),
      mediaType: part.mediaType,
    })
  })

  createMathSolverMessage({
    id: message.id,
    sessionId,
    role: 'user',
    parts: storedParts,
    status: 'done',
    createdAt,
    updatedAt: createdAt,
  })

  pendingAttachments.forEach((attachment) => {
    createMathSolverAttachment({
      id: attachment.id,
      sessionId,
      messageId: message.id,
      type: 'image',
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      filePath: attachment.filePath,
      fileSize: attachment.fileSize,
      createdAt,
    })
  })

  return {
    storedMessage: {
      id: message.id,
      role: 'user',
      parts: storedParts as UIMessage['parts'],
    } satisfies UIMessage,
    modelMessage: {
      role: 'user',
      content: modelParts,
    } satisfies ModelMessage,
  }
}

function persistImageAttachment(part: Extract<MathSolverChatInput['message']['parts'][number], { type: 'file' }>) {
  const runtimePaths = getRuntimePaths()
  const relativeFilePath = normalizeUploadedAssetPath(part.url)
  const absoluteFilePath = path.resolve(runtimePaths.mathSolverUploadsDir, relativeFilePath)

  if (!fs.existsSync(absoluteFilePath)) {
    throw new Error('图片附件不存在，无法继续提问。')
  }

  const stat = fs.statSync(absoluteFilePath)
  const fileName = part.filename || path.basename(relativeFilePath)

  return {
    fileName,
    filePath: relativeFilePath,
    fileSize: stat.size,
  }
}

function buildSessionTitleFromMessage(parts: MathSolverChatInput['message']['parts']) {
  const text = parts
    .filter((part): part is Extract<typeof part, { type: 'text' }> => part.type === 'text')
    .map((part) => part.text.trim())
    .find(Boolean)

  if (!text) {
    return undefined
  }

  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

function buildPublicAttachmentUrl(relativePath: string) {
  return `${MATH_SOLVER_PUBLIC_PREFIX}${relativePath.replace(/^\/+/, '')}`
}

function toModelMessage(
  message: ReturnType<typeof listMathSolverMessages>[number],
  attachmentMap: Map<string, MathSolverAttachmentRecord[]>,
): ModelMessage | null {
  if (message.role === 'assistant') {
    const text = (message.parts as Array<Record<string, unknown>>)
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => String(part.text))
      .join('\n')
      .trim()

    return text
      ? {
          role: 'assistant',
          content: text,
        }
      : null
  }

  if (message.role === 'user') {
    const currentAttachments = [...(attachmentMap.get(message.id) ?? [])]
    const content: (TextPart | ImagePart)[] = []

    for (const part of message.parts as Array<Record<string, unknown>>) {
      if (part.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
        content.push({
          type: 'text',
          text: part.text,
        })
      }

      if (part.type === 'file') {
        const attachment = currentAttachments.shift()

        if (!attachment) {
          continue
        }

        const absolutePath = path.resolve(getRuntimePaths().mathSolverUploadsDir, attachment.filePath)

        if (!fs.existsSync(absolutePath)) {
          continue
        }

        content.push({
          type: 'image',
          image: fs.readFileSync(absolutePath),
          mediaType: attachment.mimeType,
        })
      }
    }

    return content.length > 0
      ? {
          role: 'user',
          content,
        }
      : null
  }

  return null
}

function normalizeUploadedAssetPath(url: string) {
  if (url.startsWith(MATH_SOLVER_PUBLIC_PREFIX)) {
    return url.slice(MATH_SOLVER_PUBLIC_PREFIX.length)
  }

  if (/^https?:\/\//i.test(url)) {
    try {
      const pathname = new URL(url).pathname

      if (pathname.startsWith(MATH_SOLVER_PUBLIC_PREFIX)) {
        return pathname.slice(MATH_SOLVER_PUBLIC_PREFIX.length)
      }
    } catch {
      // 忽略 URL 解析失败，后面继续按原字符串兜底。
    }
  }

  return url.replace(/^\/+/, '')
}
