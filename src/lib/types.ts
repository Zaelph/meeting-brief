export type ProviderId = "deepseek" | "openai" | "anthropic";

export type ApiErrorCode =
  | "EMPTY_INPUT"
  | "INPUT_TOO_LARGE"
  | "INVALID_REQUEST"
  | "MISSING_API_KEY"
  | "INVALID_PROVIDER_CONFIG"
  | "PROVIDER_AUTH"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "INVALID_MODEL_OUTPUT";

export interface MeetingTask {
  id: string;
  title: string;
  assignee: string | null;
  deadline: string | null;
  evidence: string | null;
}

export interface MeetingSummaryResult {
  summary: string;
  tasks: MeetingTask[];
  meta: {
    provider: ProviderId;
    model: string;
    durationMs: number;
  };
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    retryable: boolean;
    retryAfterSec?: number;
  };
}

export interface SummarizeRequestBody {
  transcript: string;
}

export const MAX_TRANSCRIPT_CHARS = 40_000;
export const MAX_REQUEST_BYTES = 128 * 1024;
