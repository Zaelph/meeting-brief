"use client";

import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  ListChecks,
  Quote,
  RefreshCw,
  User,
} from "lucide-react";
import { useState } from "react";
import { formatMinutesAsMarkdown, formatMinutesAsPlainText } from "@/lib/formatters";
import type { ApiErrorBody, MeetingSummaryResult, ProviderId } from "@/lib/types";

interface ResultPanelProps {
  result: MeetingSummaryResult | null;
  error: ApiErrorBody["error"] | null;
  isLoading: boolean;
  elapsedSec: number;
  completedTaskIds: Set<string>;
  onToggleTask: (taskId: string) => void;
  onRetry: () => void;
}

const PROVIDER_LABELS: Record<ProviderId, string> = {
  deepseek: "DeepSeek",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

export function ResultPanel({
  result,
  error,
  isLoading,
  elapsedSec,
  completedTaskIds,
  onToggleTask,
  onRetry,
}: ResultPanelProps) {
  const [copiedMode, setCopiedMode] = useState<"plain" | "markdown" | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [showQuotes, setShowQuotes] = useState(false);

  const handleCopy = async (mode: "plain" | "markdown") => {
    if (!result) return;
    const text =
      mode === "markdown" ? formatMinutesAsMarkdown(result) : formatMinutesAsPlainText(result);
    try {
      await navigator.clipboard.writeText(text);
      setCopyError(null);
      setCopiedMode(mode);
      window.setTimeout(() => {
        setCopiedMode((prev) => (prev === mode ? null : prev));
      }, 2000);
    } catch {
      setCopyError(
        "Браузер запретил доступ к буферу обмена — выделите итоги и скопируйте вручную.",
      );
    }
  };

  if (isLoading) {
    return (
      <section
        aria-live="polite"
        aria-busy="true"
        className="flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(24,23,20,0.04)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)] skeleton-bar" />
            <h2 className="text-[15px] font-semibold text-[var(--ink-primary)]">
              Обрабатываем расшифровку
            </h2>
          </div>
          <span className="font-mono text-xs text-[var(--ink-muted)]">
            {elapsedSec.toFixed(1)} с
          </span>
        </div>

        <p className="mt-4 text-sm text-[var(--ink-secondary)]">
          Выделяем суть договорённостей и проверяем, названы ли ответственные и сроки для каждой
          задачи.
        </p>

        <div className="mt-6 space-y-5">
          <div>
            <div className="h-3 w-32 rounded bg-[var(--bg-subtle)] skeleton-bar" />
            <div className="mt-3 space-y-2.5">
              <div className="h-3.5 w-full rounded bg-[var(--bg-subtle)] skeleton-bar" />
              <div className="h-3.5 w-11/12 rounded bg-[var(--bg-subtle)] skeleton-bar" />
              <div className="h-3.5 w-3/4 rounded bg-[var(--bg-subtle)] skeleton-bar" />
            </div>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-5">
            <div className="h-3 w-24 rounded bg-[var(--bg-subtle)] skeleton-bar" />
            <div className="mt-3 space-y-3">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[#fcfbf8] p-3.5"
                >
                  <div className="h-3.5 w-4/5 rounded bg-[var(--bg-subtle)] skeleton-bar" />
                  <div className="mt-2.5 flex gap-2">
                    <div className="h-5 w-20 rounded-full bg-[var(--bg-subtle)] skeleton-bar" />
                    <div className="h-5 w-24 rounded-full bg-[var(--bg-subtle)] skeleton-bar" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[0_1px_2px_rgba(24,23,20,0.04)]"
    >
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-[var(--danger-text)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold">Не удалось получить резюме встречи</h3>
              <p className="mt-1 text-[13px] leading-relaxed">{error.message}</p>
              <p className="mt-1.5 text-xs">
                Текст встречи сохранён.
                {error.retryAfterSec ? ` Повторить лучше через ${error.retryAfterSec} с.` : ""}
              </p>
              {error.retryable && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--danger-border)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--danger-text)] transition hover:bg-[#fee2e2]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Повторить запрос</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!result && !error ? (
        <div className="flex flex-1 flex-col justify-center py-6">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--ink-secondary)]">
            <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Ожидаем текст встречи</span>
          </div>

          <h2 className="mt-4 text-lg font-semibold text-[var(--ink-primary)]">
            Здесь появятся итоги встречи
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--ink-secondary)]">
            Вставьте расшифровку разговора или выберите один из примеров, чтобы получить краткое{" "}
            <strong className="font-medium text-[var(--ink-primary)]">резюме встречи</strong> и{" "}
            <strong className="font-medium text-[var(--ink-primary)]">список задач</strong> с
            ответственными и сроками только там, где они действительно названы.
          </p>
        </div>
      ) : result ? (
        <div className="flex flex-col gap-6">
          {/* Header & Copy toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="font-medium text-[var(--ink-secondary)]">Итоги готовы</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {PROVIDER_LABELS[result.meta.provider]} ·{" "}
                {(result.meta.durationMs / 1000).toFixed(1)} с
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy("plain")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {copiedMode === "plain" ? (
                  <>
                    <ClipboardCheck
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span className="text-[var(--accent-primary)]">Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Текст</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleCopy("markdown")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {copiedMode === "markdown" ? (
                  <>
                    <ClipboardCheck
                      className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span className="text-[var(--accent-primary)]">Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Markdown</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {copyError && (
            <p role="status" className="text-xs text-[var(--amber-text)]">
              {copyError}
            </p>
          )}

          {/* Section 1: Summary */}
          <section aria-labelledby="summary-section-heading">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <h2
                id="summary-section-heading"
                className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]"
              >
                Резюме встречи
              </h2>
            </div>

            <div className="mt-2.5 rounded-xl border border-[var(--border-hairline)] bg-[#fcfbf8] px-4 py-3.5">
              <p className="text-[15px] leading-relaxed text-[var(--ink-primary)]">
                {result.summary}
              </p>
            </div>
          </section>

          {/* Section 2: Tasks */}
          <section aria-labelledby="tasks-section-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <h2
                  id="tasks-section-heading"
                  className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]"
                >
                  Задачи
                </h2>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-secondary)]">
                  {result.tasks.length}
                </span>
              </div>

              {result.tasks.some((task) => task.evidence) && (
                <button
                  type="button"
                  onClick={() => setShowQuotes((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    showQuotes
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                      : "border-[var(--border-hairline)] bg-white text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Quote className="h-3 w-3" aria-hidden="true" />
                  <span>{showQuotes ? "Скрыть цитаты" : "Цитаты из текста"}</span>
                </button>
              )}
            </div>

            {result.tasks.length === 0 ? (
              <div
                data-testid="empty-tasks-notice"
                className="mt-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[#fcfbf8] px-4 py-5 text-center"
              >
                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  На этой встрече задачи не обсуждались
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  В расшифровке нет конкретных поручений или договорённостей о действиях.
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {result.tasks.map((task) => {
                  const isChecked = completedTaskIds.has(task.id);
                  return (
                    <li
                      key={task.id}
                      className={`rounded-xl border px-4 py-3.5 transition ${
                        isChecked
                          ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70"
                          : "border-[var(--border-hairline)] bg-white hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <label className="relative mt-0.5 inline-flex cursor-pointer items-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => onToggleTask(task.id)}
                            aria-label={`Отметить задачу: ${task.title}`}
                            className="peer sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent-primary)] peer-focus-visible:ring-offset-1 ${
                              isChecked
                                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                                : "border-[var(--border-strong)] bg-white text-transparent hover:border-[var(--accent-primary)]"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </label>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-[14px] font-medium leading-snug ${
                              isChecked
                                ? "text-[var(--ink-muted)] line-through"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {task.title}
                          </p>

                          {(task.assignee || task.deadline) && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {task.assignee && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                                  <User
                                    className="h-3 w-3 text-[var(--accent-primary)]"
                                    aria-hidden="true"
                                  />
                                  <span>{task.assignee}</span>
                                </span>
                              )}

                              {task.deadline && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--amber-border)] bg-[var(--amber-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--amber-text)]">
                                  <CalendarClock className="h-3 w-3" aria-hidden="true" />
                                  <span>{task.deadline}</span>
                                </span>
                              )}
                            </div>
                          )}

                          {showQuotes && task.evidence && (
                            <p className="mt-2 border-l-2 border-[var(--border-strong)] pl-2.5 text-xs italic text-[var(--ink-muted)]">
                              «{task.evidence}»
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}
