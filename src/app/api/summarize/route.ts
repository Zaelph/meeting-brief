import { NextResponse } from "next/server";
import { LlmServiceError, summarizeMeetingTranscript } from "@/lib/llm/providers";
import { summarizeRateLimiter } from "@/lib/rateLimit";
import { type ApiErrorBody, MAX_REQUEST_BYTES } from "@/lib/types";
import { validateTranscriptInput } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY_READ_TIMEOUT_MS = 10_000;

function errorResponse(
  status: number,
  body: ApiErrorBody["error"],
  headers?: HeadersInit,
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    { error: body },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...headers,
      },
    },
  );
}

function parseMimeType(contentTypeHeader: string | null): string {
  if (!contentTypeHeader) return "";
  return (contentTypeHeader.split(";")[0] ?? "").trim().toLowerCase();
}

function getClientKey(request: Request): string {
  // Prefer platform-overwritten headers (Vercel / reverse proxy) before generic x-forwarded-for
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelForwarded) return vercelForwarded;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const first = parts[0];
    if (first) return first;
  }

  return "local";
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("Request payload exceeds limit");
    this.name = "PayloadTooLargeError";
  }
}

async function readBodyWithinLimit(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  let readTimer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    readTimer = setTimeout(() => {
      void reader.cancel().catch(() => {});
      reject(new Error("Body read timed out"));
    }, BODY_READ_TIMEOUT_MS);
  });

  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), timeoutPromise]);
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    if (readTimer !== undefined) {
      clearTimeout(readTimer);
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function POST(request: Request) {
  if (parseMimeType(request.headers.get("content-type")) !== "application/json") {
    return errorResponse(415, {
      code: "INVALID_REQUEST",
      message: "Ожидается запрос в формате JSON (Content-Type: application/json).",
      retryable: false,
    });
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BYTES) {
      return errorResponse(413, {
        code: "INPUT_TOO_LARGE",
        message:
          "Запрос превышает допустимый размер. Сократите текст расшифровки и попробуйте снова.",
        retryable: false,
      });
    }
  }

  let rawBody: string;
  try {
    rawBody = await readBodyWithinLimit(request, MAX_REQUEST_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return errorResponse(413, {
        code: "INPUT_TOO_LARGE",
        message:
          "Запрос превышает допустимый размер. Сократите текст расшифровки и попробуйте снова.",
        retryable: false,
      });
    }
    return errorResponse(400, {
      code: "INVALID_REQUEST",
      message: "Не удалось прочитать тело запроса. Попробуйте отправить текст ещё раз.",
      retryable: true,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return errorResponse(400, {
      code: "INVALID_REQUEST",
      message: "Некорректный JSON в теле запроса.",
      retryable: false,
    });
  }

  const transcriptRaw =
    typeof parsedBody === "object" && parsedBody !== null && "transcript" in parsedBody
      ? (parsedBody as { transcript?: unknown }).transcript
      : undefined;

  const validated = validateTranscriptInput(transcriptRaw);
  if (!validated.ok) {
    const status = validated.code === "INPUT_TOO_LARGE" ? 413 : 400;
    return errorResponse(status, {
      code: validated.code,
      message: validated.message,
      retryable: false,
    });
  }

  const rateLimit = summarizeRateLimiter.check(getClientKey(request));
  if (!rateLimit.allowed) {
    return errorResponse(
      429,
      {
        code: "RATE_LIMIT",
        message: `Слишком много запросов за короткое время. Повторите попытку через ${rateLimit.retryAfterSec} с.`,
        retryable: true,
        retryAfterSec: rateLimit.retryAfterSec,
      },
      {
        "Retry-After": String(rateLimit.retryAfterSec),
      },
    );
  }

  try {
    const result = await summarizeMeetingTranscript(validated.transcript, {
      signal: request.signal,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof LlmServiceError) {
      const headers: Record<string, string> = {};
      if (error.retryAfterSec) {
        headers["Retry-After"] = String(error.retryAfterSec);
      }
      return errorResponse(
        error.httpStatus,
        {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
          retryAfterSec: error.retryAfterSec,
        },
        headers,
      );
    }

    return errorResponse(500, {
      code: "PROVIDER_ERROR",
      message: "Внутренняя ошибка сервера при обработке встречи. Повторите попытку чуть позже.",
      retryable: true,
    });
  }
}
