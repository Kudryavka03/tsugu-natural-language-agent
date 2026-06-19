export interface ActionItem {
  action: string
  params: Record<string, unknown>
  execute: string
}

export type ParseResultType = 'actions' | 'clarify' | 'unsupported'

export interface ParseResult {
  type: ParseResultType
  actions: ActionItem[]
  confidence: number
  reason: string
}
