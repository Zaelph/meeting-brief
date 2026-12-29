import { z } from "zod";

export const ProviderIdSchema = z.enum(["deepseek", "openai", "anthropic"]);

export const ApiErrorCodeSchema = z.enum([
  "EMPTY_INPUT",
  "INPUT_TOO_LARGE",
  "INVALID_REQUEST",
  "MISSING_API_KEY",
  "INVALID_PROVIDER_CONFIG",
  "PROVIDER_AUTH",
  "RATE_LIMIT",
  "TIMEOUT",
  "PROVIDER_ERROR",
  "INVALID_MODEL_OUTPUT",
]);

export const MeetingTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  assignee: z.string().nullable(),
  deadline: z.string().nullable(),
  evidence: z.string().nullable(),
});

export const MeetingSummaryResultSchema = z.object({
  summary: z.string().min(1),
  tasks: z.array(MeetingTaskSchema),
  meta: z.object({
    provider: ProviderIdSchema,
    model: z.string().min(1),
    durationMs: z.number().nonnegative(),
  }),
});

export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string().min(1),
    retryable: z.boolean(),
    retryAfterSec: z.number().int().positive().optional(),
  }),
});
