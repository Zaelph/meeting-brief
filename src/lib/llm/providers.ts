import type { ApiErrorCode, MeetingSummaryResult, ProviderId } from "../types";
import { extractJsonFromText, normalizeModelOutput } from "./normalizer";
import { buildUserPrompt, MEETING_OUTPUT_JSON_SCHEMA, MEETING_SYSTEM_PROMPT } from "./prompt";

export class LlmServiceError extends Error {
  readonly code: ApiErrorCode;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly retryAfterSec?: number;

  constructor(options: {
    code: ApiErrorCode;
    message: string;
    httpStatus: number;
    retryable: boolean;
    retryAfterSec?: number;
  }) {
    super(options.message);
    this.name = "LlmServiceError";
    this.code = options.code;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable;
    this.retryAfterSec = options.retryAfterSec;
  }
}

export interface ResolvedProviderConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  endpoint: string;
}

const DEFAULT_MODELS: Record<ProviderId, string> = {
  deepseek: "deepseek-chat",
  openai: "gpt-4.1-mini",
  anthropic: "claude-sonnet-4-5-20250929",
};

const OFFICIAL_ENDPOINTS: Record<ProviderId, string> = {
  deepseek: "https://api.deepseek.com/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
};

const ALLOWED_PROVIDERS = new Set(["auto", "deepseek", "openai", "anthropic"]);

export function resolveProviderConfig(
  env: Record<string, string | undefined> = process.env,
): ResolvedProviderConfig | null {
  const requested = (env.LLM_PROVIDER ?? "auto").trim().toLowerCase();

  if (!ALLOWED_PROVIDERS.has(requested)) {
    throw new LlmServiceError({
      code: "INVALID_PROVIDER_CONFIG",
      message:
        "На сервере указан неизвестный провайдер LLM_PROVIDER. Допустимы: auto, deepseek, openai или anthropic.",
      httpStatus: 503,
      retryable: false,
    });
  }

  const candidates: Array<{ id: ProviderId; key?: string; model?: string }> = [
    {
      id: "deepseek",
      key: env.DEEPSEEK_API_KEY?.trim(),
      model: env.DEEPSEEK_MODEL?.trim(),
    },
    {
      id: "openai",
      key: env.OPENAI_API_KEY?.trim(),
      model: env.OPENAI_MODEL?.trim(),
    },
    {
      id: "anthropic",
      key: env.ANTHROPIC_API_KEY?.trim(),
      model: env.ANTHROPIC_MODEL?.trim(),
    },
  ];

  if (requested === "deepseek" || requested === "openai" || requested === "anthropic") {
    const selected = candidates.find((item) => item.id === requested);
    if (!selected?.key) return null;
    return {
      provider: selected.id,
      apiKey: selected.key,
      model: selected.model || DEFAULT_MODELS[selected.id],
      endpoint: OFFICIAL_ENDPOINTS[selected.id],
    };
  }

  for (const candidate of candidates) {
    if (candidate.key) {
      return {
        provider: candidate.id,
        apiKey: candidate.key,
        model: candidate.model || DEFAULT_MODELS[candidate.id],
        endpoint: OFFICIAL_ENDPOINTS[candidate.id],
      };
    }
  }

  return null;
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const parsed = Number.parseInt(headerValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function mapHttpError(status: number, retryAfterHeader: string | null): LlmServiceError {
  if (status === 401 || status === 403) {
    return new LlmServiceError({
      code: "PROVIDER_AUTH",
      message:
        "Сервер не смог авторизоваться в сервисе языковой модели. Проверьте API-ключ в настройках окружения.",
      httpStatus: 502,
      retryable: false,
    });
  }

  if (status === 429) {
    const retryAfterSec = parseRetryAfter(retryAfterHeader);
    return new LlmServiceError({
      code: "RATE_LIMIT",
      message:
        "Сервис языковой модели временно ограничил число запросов. Подождите немного и повторите попытку.",
      httpStatus: 429,
      retryable: true,
      retryAfterSec,
    });
  }

  if (status >= 500) {
    return new LlmServiceError({
      code: "PROVIDER_ERROR",
      message:
        "Сервис языковой модели временно недоступен. Попробуйте повторить запрос через несколько секунд.",
      httpStatus: 502,
      retryable: true,
    });
  }

  return new LlmServiceError({
    code: "PROVIDER_ERROR",
    message: "Не удалось обработать встречу через языковую модель. Попробуйте повторить запрос.",
    httpStatus: 502,
    retryable: true,
  });
}

function parseModelJsonOrThrow(rawContent: string): unknown {
  try {
    return extractJsonFromText(rawContent);
  } catch {
    throw new LlmServiceError({
      code: "INVALID_MODEL_OUTPUT",
      message:
        "Не удалось корректно разобрать ответ языковой модели. Повторите запрос — текст сохранён.",
      httpStatus: 502,
      retryable: true,
    });
  }
}

async function callOpenAiCompatible(
  config: ResolvedProviderConfig,
  transcript: string,
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<unknown> {
  const responseFormat =
    config.provider === "openai"
      ? {
          type: "json_schema",
          json_schema: MEETING_OUTPUT_JSON_SCHEMA,
        }
      : {
          type: "json_object",
        };

  const response = await fetchFn(config.endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.1,
      max_tokens: 2048,
      response_format: responseFormat,
      messages: [
        { role: "system", content: MEETING_SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(transcript) },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    throw mapHttpError(response.status, response.headers.get("retry-after"));
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string | null;
      message?: { content?: string | null };
    }>;
  };

  const choice = payload.choices?.[0];
  if (choice?.finish_reason === "length") {
    throw new LlmServiceError({
      code: "INVALID_MODEL_OUTPUT",
      message:
        "Ответ языковой модели был обрезан по длине. Сократите расшифровку или повторите запрос.",
      httpStatus: 502,
      retryable: true,
    });
  }

  const content = choice?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new LlmServiceError({
      code: "INVALID_MODEL_OUTPUT",
      message: "Модель вернула пустой ответ. Повторите запрос — текст встречи сохранён.",
      httpStatus: 502,
      retryable: true,
    });
  }

  return parseModelJsonOrThrow(content);
}

async function callAnthropic(
  config: ResolvedProviderConfig,
  transcript: string,
  fetchFn: typeof fetch,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetchFn(config.endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: 2048,
      temperature: 0.1,
      system: MEETING_SYSTEM_PROMPT,
      tools: [
        {
          name: MEETING_OUTPUT_JSON_SCHEMA.name,
          description: "Зафиксировать резюме встречи и извлечённые задачи строго по фактам.",
          input_schema: MEETING_OUTPUT_JSON_SCHEMA.schema,
        },
      ],
      tool_choice: {
        type: "tool",
        name: MEETING_OUTPUT_JSON_SCHEMA.name,
      },
      messages: [{ role: "user", content: buildUserPrompt(transcript) }],
    }),
    signal,
  });

  if (!response.ok) {
    throw mapHttpError(response.status, response.headers.get("retry-after"));
  }

  const payload = (await response.json()) as {
    stop_reason?: string | null;
    content?: Array<{ type?: string; name?: string; input?: unknown; text?: string }>;
  };

  if (payload.stop_reason === "max_tokens") {
    throw new LlmServiceError({
      code: "INVALID_MODEL_OUTPUT",
      message:
        "Ответ языковой модели был обрезан по длине. Сократите расшифровку или повторите запрос.",
      httpStatus: 502,
      retryable: true,
    });
  }

  const toolBlock = payload.content?.find(
    (block) => block.type === "tool_use" && block.name === MEETING_OUTPUT_JSON_SCHEMA.name,
  );
  if (toolBlock && toolBlock.input !== undefined) {
    return toolBlock.input;
  }

  throw new LlmServiceError({
    code: "INVALID_MODEL_OUTPUT",
    message:
      "Модель вернула ответ в неожиданном формате. Повторите запрос — текст встречи сохранён.",
    httpStatus: 502,
    retryable: true,
  });
}

export async function summarizeMeetingTranscript(
  transcript: string,
  options?: {
    env?: Record<string, string | undefined>;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    signal?: AbortSignal;
  },
): Promise<MeetingSummaryResult> {
  const config = resolveProviderConfig(options?.env ?? process.env);
  if (!config) {
    throw new LlmServiceError({
      code: "MISSING_API_KEY",
      message:
        "На сервере не настроен API-ключ языковой модели (DEEPSEEK_API_KEY, OPENAI_API_KEY или ANTHROPIC_API_KEY).",
      httpStatus: 503,
      retryable: false,
    });
  }

  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 45_000;
  const startedAt = Date.now();
  const timeoutController = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const combinedSignal = options?.signal
    ? AbortSignal.any([timeoutController.signal, options.signal])
    : timeoutController.signal;

  try {
    const rawOutput =
      config.provider === "anthropic"
        ? await callAnthropic(config, transcript, fetchFn, combinedSignal)
        : await callOpenAiCompatible(config, transcript, fetchFn, combinedSignal);

    let normalized: ReturnType<typeof normalizeModelOutput>;
    try {
      normalized = normalizeModelOutput(rawOutput, transcript);
    } catch {
      throw new LlmServiceError({
        code: "INVALID_MODEL_OUTPUT",
        message:
          "Не удалось корректно разобрать ответ языковой модели. Повторите запрос — текст сохранён.",
        httpStatus: 502,
        retryable: true,
      });
    }

    return {
      summary: normalized.summary,
      tasks: normalized.tasks,
      meta: {
        provider: config.provider,
        model: config.model,
        durationMs: Math.max(1, Date.now() - startedAt),
      },
    };
  } catch (error) {
    if (error instanceof LlmServiceError) {
      throw error;
    }

    if (
      timedOut ||
      (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"))
    ) {
      throw new LlmServiceError({
        code: "TIMEOUT",
        message:
          "Языковая модель отвечала слишком долго. Повторите попытку — текст встречи сохранён.",
        httpStatus: 504,
        retryable: true,
      });
    }

    throw new LlmServiceError({
      code: "PROVIDER_ERROR",
      message:
        "Сетевая ошибка при обращении к сервису языковой модели. Повторите запрос чуть позже.",
      httpStatus: 502,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}
