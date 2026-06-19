import { Session } from 'koishi'
import { ParseResult, ParseResultType } from './types'

const VALID_TYPES = new Set<ParseResultType>(['actions', 'clarify', 'unsupported'])

export const DEFAULT_TRIGGER_KEYWORDS = [
  '请帮我',
  '麻烦帮',
  '麻烦查',
  '帮我查',
  '帮我',
  '请帮',
  '帮忙',
  '查一下',
  '查询',
  '帮我查询',
  '看看',
]

export function matchesTrigger(content: string, keywords: string[]) {
  const text = content.trim()
  if (!text) return false
  const sorted = keywords.slice().sort((a, b) => b.length - a.length)
  return sorted.some((keyword) => keyword && text.startsWith(keyword))
}

export function extractJson(text: string): ParseResult {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  const candidate = fenced?.[1]?.trim() || trimmed
  const parsed = JSON.parse(candidate) as ParseResult
  validateParseResult(parsed)
  return parsed
}

export function validateParseResult(result: ParseResult) {
  if (!VALID_TYPES.has(result.type)) {
    throw new Error(`无效的 type: ${String((result as ParseResult).type)}`)
  }
  if (!Array.isArray(result.actions)) {
    throw new Error('actions 必须是数组')
  }
  if (typeof result.confidence !== 'number') {
    throw new Error('confidence 必须是数字')
  }
  if (typeof result.reason !== 'string') {
    throw new Error('reason 必须是字符串')
  }
  if (result.type === 'actions' && result.actions.length === 0) {
    throw new Error('type 为 actions 时 actions 不能为空')
  }
  if (result.type !== 'actions' && result.actions.length > 0) {
    throw new Error(`type 为 ${result.type} 时 actions 必须为空数组`)
  }
  for (const action of result.actions) {
    if (!action.action || typeof action.action !== 'string') {
      throw new Error('每个 action 必须包含 action 字段')
    }
    if (!action.execute || typeof action.execute !== 'string') {
      throw new Error('每个 action 必须包含 execute 字段')
    }
    if (!action.params || typeof action.params !== 'object') {
      throw new Error('每个 action 必须包含 params 对象')
    }
  }
}

export async function handleParseResult(session: Session, result: ParseResult) {
  if (result.type === 'clarify' || result.type === 'unsupported') {
    return
  }

  const parts: string[] = []
  for (const action of result.actions) {
    const output = await session.execute(action.execute, true)
    const transformed = await session.transform(output)
    const text = transformed.map((element) => element.toString()).join('').trim()
    if (text) parts.push(text)
  }

  if (parts.length > 0) {
    await session.send(parts.join('\n\n'))
  }
}
