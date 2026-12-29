"use client";

import { NotebookText, Quote } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TranscriptSample } from "@/lib/samples";
import { ApiErrorBodySchema, MeetingSummaryResultSchema } from "@/lib/schemas";
import type { ApiErrorBody, MeetingSummaryResult } from "@/lib/types";
import { validateTranscriptInput } from "@/lib/validation";
import { ResultPanel } from "./ResultPanel";
import { TranscriptEditor } from "./TranscriptEditor";

export function MeetingWorkspace() {
  const [transcript, setTranscript] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorBody["error"] | null>(null);
  const [result, setResult] = useState<MeetingSummaryResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [completedTaskIds, setCompletedTaskIds] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!isLoading) return;
    const started = Date.now();
    setElapsedSec(0);
    const intervalId = window.setInterval(() => {
      setElapsedSec((Date.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [isLoading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const invalidateOutput = () => {
    setResult(null);
    setApiError(null);
    setCompletedTaskIds(new Set());
  };

  const handleChange = (nextValue: string) => {
    setTranscript(nextValue);
    if (validationError) {
      setValidationError(null);
    }
    invalidateOutput();
  };

  const handleSelectSample = (sample: TranscriptSample) => {
    setTranscript(sample.text);
    setValidationError(null);
    invalidateOutput();
  };

  const handleClear = () => {
    setTranscript("");
    setValidationError(null);
    invalidateOutput();
  };

  const handleCancel = () => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  };

  const handleToggleTask = (taskId: string) => {
    setCompletedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    const validated = validateTranscriptInput(transcript);
    if (!validated.ok) {
      setValidationError(validated.message);
      setApiError(null);
      return;
    }

    setValidationError(null);
    invalidateOutput();
    setIsLoading(true);

    requestSeqRef.current += 1;
    const currentSeq = requestSeqRef.current;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const isStale = () => controller.signal.aborted || requestSeqRef.current !== currentSeq;

    try {
      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transcript: validated.transcript }),
        signal: controller.signal,
      });

      const rawJson: unknown = await response.json().catch(() => null);
      if (isStale()) return;

      if (!response.ok) {
        const parsedError = ApiErrorBodySchema.safeParse(rawJson);
        setApiError(
          parsedError.success
            ? parsedError.data.error
            : {
                code: "PROVIDER_ERROR",
                message:
                  "Сервер вернул ошибку при обработке встречи. Повторите запрос — текст сохранён.",
                retryable: true,
              },
        );
        return;
      }

      const parsedResult = MeetingSummaryResultSchema.safeParse(rawJson);
      if (!parsedResult.success) {
        setApiError({
          code: "INVALID_MODEL_OUTPUT",
          message:
            "Получен некорректный ответ от сервера. Повторите запрос — текст встречи сохранён.",
          retryable: true,
        });
        return;
      }

      setResult(parsedResult.data);
      setCompletedTaskIds(new Set());
    } catch (error) {
      if (isStale() || (error instanceof DOMException && error.name === "AbortError")) {
        return;
      }
      setApiError({
        code: "PROVIDER_ERROR",
        message:
          "Не удалось связаться с сервером. Проверьте подключение к сети и повторите запрос.",
        retryable: true,
      });
    } finally {
      if (requestSeqRef.current === currentSeq) {
        abortRef.current = null;
        setIsLoading(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/85 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white shadow-xs">
              <NotebookText className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-[16px] font-semibold tracking-tight text-[var(--ink-primary)]">
                Конспект встречи
              </h1>
              <p className="text-xs text-[var(--ink-muted)]">
                Резюме и список задач из расшифровки разговора
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]">
            <Quote className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Сверяйте поручения с цитатами из встречи</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
          <TranscriptEditor
            value={transcript}
            validationError={validationError}
            isLoading={isLoading}
            onChange={handleChange}
            onSubmit={handleSubmit}
            onCancel={handleCancel}
            onClear={handleClear}
            onSelectSample={handleSelectSample}
            onFileError={(msg) => setValidationError(msg)}
          />

          <ResultPanel
            result={result}
            error={apiError}
            isLoading={isLoading}
            elapsedSec={elapsedSec}
            completedTaskIds={completedTaskIds}
            onToggleTask={handleToggleTask}
            onRetry={handleSubmit}
          />
        </div>
      </main>
    </div>
  );
}
