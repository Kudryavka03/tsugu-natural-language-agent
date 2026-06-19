import { Context, Schema } from 'koishi'
import { DEFAULT_TRIGGER_KEYWORDS, extractJson, handleParseResult, matchesTrigger } from './parser'
import { MimoClient, MIMO_DEFAULT_ENDPOINT } from './mimo'
import { TSUGU_PARSER_SYSTEM_PROMPT } from './prompt'
import { ParseResult } from './types'

export const name = 'tsugu-natural-language-agent'

export interface Config {
  apiKey: string
  endpoint: string
  model: string
  systemPrompt: string
  maxCompletionTokens: number
  temperature: number
  topP: number
  thinking: 'enabled' | 'disabled'
  triggerKeywords: string[]
  timeout: number
  debug: boolean
}

export const Config: Schema<Config> = Schema.object({
  apiKey: Schema.string()
    .role('secret')
    .default('')
    .description('小米 MiMo API Key（或者其他兼容OpenAI格式的API都行），也可在环境变量 MIMO_API_KEY 中配置'),
  endpoint: Schema.string()
    .role('link')
    .default(MIMO_DEFAULT_ENDPOINT)
    .description('Chat Completions 接口地址'),
  model: Schema.string()
    .default('mimo-v2.5')
    .description('模型名称，如 mimo-v2.5、mimo-v2.5-pro，或其他兼容 OpenAI 格式的模型'),
  systemPrompt: Schema.string()
    .role('textarea')
    .default(TSUGU_PARSER_SYSTEM_PROMPT)
    .description('自然语言解析系统提示词'),
  maxCompletionTokens: Schema.number()
    .min(1)
    .max(131072)
    .default(2048)
    .description('最大输出 token 数'),
  temperature: Schema.number()
    .min(0)
    .max(1.5)
    .step(0.1)
    .default(0.3)
    .description('采样温度，结构化解析建议较低值'),
  topP: Schema.number()
    .min(0.01)
    .max(1)
    .step(0.01)
    .default(0.95)
    .description('核采样概率阈值'),
  thinking: Schema.union(['enabled', 'disabled'] as const)
    .default('disabled')
    .description('是否启用思维链'),
  triggerKeywords: Schema.array(String)
    .default(DEFAULT_TRIGGER_KEYWORDS)
    .description('消息触发关键词，用户消息需以其中之一开头才会调用大模型解析'),
  timeout: Schema.number()
    .min(1000)
    .default(60_000)
    .description('API 请求超时（毫秒）'),
  debug: Schema.boolean()
    .default(true)
    .description('是否在控制台打印 MiMo API 请求与响应（调试用）'),
})

declare module 'koishi' {
  interface Context {
    mimo: MimoService
  }
}

export class MimoService extends MimoClient {
  readonly apiKey: string
  private readonly logger: ReturnType<Context['logger']>

  constructor(
    ctx: Context,
    private pluginConfig: Config,
    logger: ReturnType<Context['logger']>,
  ) {
    const apiKey = pluginConfig.apiKey || process.env.MIMO_API_KEY || ''
    super(ctx, {
      apiKey,
      endpoint: pluginConfig.endpoint,
      model: pluginConfig.model,
      systemPrompt: pluginConfig.systemPrompt,
      maxCompletionTokens: pluginConfig.maxCompletionTokens,
      temperature: pluginConfig.temperature,
      topP: pluginConfig.topP,
      thinking: pluginConfig.thinking,
      timeout: pluginConfig.timeout,
      debug: pluginConfig.debug,
      logger,
    })
    this.apiKey = apiKey
    this.logger = logger
  }

  get ready() {
    return Boolean(this.apiKey)
  }

  async parseIntent(userMessage: string): Promise<ParseResult> {
    const content = await this.chat(userMessage, {
      systemPrompt: this.pluginConfig.systemPrompt,
      responseFormat: { type: 'json_object' },
    })
    if (this.pluginConfig.debug) {
      this.logger.info('MiMo API 模型原始输出: %s', content)
    }
    const result = extractJson(content)
    if (this.pluginConfig.debug) {
      this.logger.info('自然语言解析结果: %s', JSON.stringify(result, null, 2))
    }
    return result
  }
}

export function apply(ctx: Context, config: Config) {
  const logger = ctx.logger('tsugu-natural-language-agent')
  const service = new MimoService(ctx, config, logger)
  ctx.provide('mimo', service)

  if (!service.ready) {
    logger.warn('未配置 MiMo API Key，请在插件配置中填写 apiKey 或设置环境变量 MIMO_API_KEY')
  }

  ctx.middleware(async (session, next) => {
    const content = session.content.trim()
    if (!matchesTrigger(content, config.triggerKeywords)) {
      return next()
    }
    if (config.debug) {
      logger.info('命中自然语言触发词，用户消息: %s', content)
    }
    if (!service.ready) {
      if (config.debug) {
        logger.warn('未配置 MiMo API Key，跳过自然语言解析')
      }
      return
    }
    try {
      const result = await service.parseIntent(content)
      if (config.debug) {
        logger.info('准备执行 actions: %s', JSON.stringify(result.actions, null, 2))
      }
      await handleParseResult(session, result)
    } catch (error) {
      logger.warn(error)
      if (config.debug) {
        logger.warn('自然语言解析失败详情: %s', formatError(error))
      }
    }
  }, true)
}

function formatError(error: unknown) {
  if (error instanceof Error) return error.message
  return String(error)
}

export { MimoClient, MIMO_DEFAULT_ENDPOINT }
export type { ParseResult } from './types'
