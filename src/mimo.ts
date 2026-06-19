import { Context, Logger } from 'koishi'

export const MIMO_DEFAULT_ENDPOINT = 'https://api.xiaomimimo.com/v1/chat/completions'

export type MimoRole = 'system' | 'user' | 'assistant' | 'developer' | 'tool'

export interface MimoMessage {
  role: MimoRole
  content: string
  name?: string
  tool_call_id?: string
}

export interface MimoThinking {
  type: 'enabled' | 'disabled'
}

export interface MimoResponseFormat {
  type: 'text' | 'json_object'
}

export interface MimoChatRequest {
  model: string
  messages: MimoMessage[]
  max_completion_tokens?: number
  temperature?: number
  top_p?: number
  stream?: boolean
  stop?: string | string[] | null
  frequency_penalty?: number
  presence_penalty?: number
  thinking?: MimoThinking
  response_format?: MimoResponseFormat
}

export interface MimoChatChoice {
  index: number
  finish_reason: string | null
  message: {
    role: string
    content: string | null
    reasoning_content?: string | null
    tool_calls?: unknown
  }
}

export interface MimoChatResponse {
  id: string
  object: string
  created: number
  model: string
  choices: MimoChatChoice[]
  usage?: {
    completion_tokens: number
    prompt_tokens: number
    total_tokens: number
  }
}

export interface MimoClientConfig {
  apiKey: string
  endpoint?: string
  model: string
  systemPrompt?: string
  maxCompletionTokens: number
  temperature: number
  topP: number
  thinking: 'enabled' | 'disabled'
  timeout?: number
  debug?: boolean
  logger?: Logger
}

export interface MimoChatOptions {
  model?: string
  systemPrompt?: string
  maxCompletionTokens?: number
  temperature?: number
  topP?: number
  thinking?: 'enabled' | 'disabled'
  responseFormat?: MimoResponseFormat
}

export class MimoClient {
  constructor(
    private ctx: Context,
    private config: MimoClientConfig,
  ) {}

  async chatCompletion(request: MimoChatRequest): Promise<MimoChatResponse> {
    const endpoint = this.config.endpoint || MIMO_DEFAULT_ENDPOINT
    if (this.config.debug && this.config.logger) {
      this.config.logger.info('MiMo API 请求: %s', endpoint)
      this.config.logger.info('MiMo API 请求体: %s', JSON.stringify(request, null, 2))
    }
    try {
      const response = await this.ctx.http<MimoChatResponse>(endpoint, {
        method: 'POST',
        data: request,
        headers: {
          'api-key': this.config.apiKey,
          'Content-Type': 'application/json',
        },
        timeout: this.config.timeout ?? 60_000,
        validateStatus: () => true,
      })
      if (this.config.debug && this.config.logger) {
        this.config.logger.info('MiMo API 状态码: %d', response.status)
        this.config.logger.info('MiMo API 响应: %s', JSON.stringify(response.data, null, 2))
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`MiMo API 请求失败 (${response.status}): ${JSON.stringify(response.data)}`)
      }
      if (!response.data?.choices) {
        throw new Error(`MiMo API 响应格式异常: ${JSON.stringify(response.data)}`)
      }
      return response.data
    } catch (error) {
      if (this.config.debug && this.config.logger) {
        if (this.ctx.http.isError(error) && error.response) {
          this.config.logger.warn('MiMo API HTTP 错误: status=%d body=%s', error.response.status, JSON.stringify(error.response.data, null, 2))
        } else {
          this.config.logger.warn('MiMo API 调用异常: %s', formatError(error))
        }
      }
      throw error
    }
  }

  async chat(userMessage: string, options: MimoChatOptions = {}): Promise<string> {
    const messages: MimoMessage[] = []
    const systemPrompt = options.systemPrompt ?? this.config.systemPrompt
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt })
    }
    messages.push({ role: 'user', content: userMessage })

    const response = await this.chatCompletion({
      model: options.model ?? this.config.model,
      messages,
      max_completion_tokens: options.maxCompletionTokens ?? this.config.maxCompletionTokens,
      temperature: options.temperature ?? this.config.temperature,
      top_p: options.topP ?? this.config.topP,
      stream: false,
      stop: null,
      frequency_penalty: 0,
      presence_penalty: 0,
      thinking: {
        type: options.thinking ?? this.config.thinking,
      },
      response_format: options.responseFormat,
    })

    const choice = response.choices?.[0]
    const content = choice?.message?.content?.trim()
    if (this.config.debug && this.config.logger) {
      this.config.logger.info('MiMo API 提取内容: %s', content ?? '(空)')
      if (choice?.message?.reasoning_content) {
        this.config.logger.info('MiMo API reasoning_content: %s', choice.message.reasoning_content)
      }
    }
    if (!content) {
      throw new Error(`MiMo API 返回了空内容，完整响应: ${JSON.stringify(response)}`)
    }
    return content
  }
}

function formatError(error: unknown) {
  if (error instanceof Error) return error.message
  return String(error)
}
