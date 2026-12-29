"use client";

import { AlertCircle, Eraser, FileUp, Loader2, Sparkles, Square } from "lucide-react";
import { type ChangeEvent, type KeyboardEvent, useRef } from "react";
import { TRANSCRIPT_SAMPLES, type TranscriptSample } from "@/lib/samples";
import { MAX_TRANSCRIPT_CHARS } from "@/lib/types";
import { countWords, formatRussianWordsCount, validateTranscriptInput } from "@/lib/validation";

interface TranscriptEditorProps {
  value: string;
  validationError: string | null;
  isLoading: boolean;
  onChange: (nextValue: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onClear: () => void;
  onSelectSample: (sample: TranscriptSample) => void;
  onFileError: (message: string) => void;
}

export function TranscriptEditor({
  value,
  validationError,
  isLoading,
  onChange,
  onSubmit,
  onCancel,
  onClear,
  onSelectSample,
  onFileError,
}: TranscriptEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const charCount = value.length;
  const wordCount = countWords(value);
  const isNearLimit = charCount > MAX_TRANSCRIPT_CHARS * 0.85;
  const isOverLimit = charCount > MAX_TRANSCRIPT_CHARS;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!isLoading) {
        onSubmit();
      }
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > 512 * 1024) {
      onFileError(
        "Файл слишком большой. Загрузите текстовый файл .txt или .md размером до 512 КБ.",
      );
      return;
    }

    try {
      const content = await file.text();
      const checked = validateTranscriptInput(content);
      if (!checked.ok) {
        onFileError(checked.message);
        return;
      }
      onChange(content);
    } catch {
      onFileError("Не удалось прочитать файл. Проверьте кодировку UTF-8 и попробуйте снова.");
    }
  };

  return (
    <section
      aria-labelledby="transcript-heading"
      className="flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(24,23,20,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-4">
        <div>
          <h2
            id="transcript-heading"
            className="text-[15px] font-semibold text-[var(--ink-primary)]"
          >
            Расшифровка встречи
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Вставьте заметки, стенограмму звонка или загрузите .txt / .md
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Загрузить файл расшифровки .txt или .md"
          />
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Файл .txt / .md</span>
          </button>

          {value.length > 0 && (
            <button
              type="button"
              disabled={isLoading}
              onClick={onClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] transition hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Очистить</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3.5 p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Примеры:
          </span>
          {TRANSCRIPT_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isLoading}
              title={sample.caption}
              onClick={() => onSelectSample(sample)}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <label htmlFor="meeting-transcript-input" className="sr-only">
            Текст расшифровки встречи
          </label>
          <textarea
            id="meeting-transcript-input"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
            rows={13}
            aria-invalid={validationError ? "true" : "false"}
            aria-describedby={validationError ? "transcript-validation-error" : "transcript-helper"}
            placeholder="Например: Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму."
            className={`w-full resize-y rounded-xl border bg-[#fcfbf8] px-4 py-3.5 text-[14px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-placeholder)] transition focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-70 ${
              validationError || isOverLimit
                ? "border-[var(--danger-border)] ring-2 ring-[#fee2e2]"
                : "border-[var(--border-hairline)] focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            }`}
          />
        </div>

        {validationError ? (
          <div
            id="transcript-validation-error"
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--danger-text)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        ) : (
          <p id="transcript-helper" className="text-xs text-[var(--ink-muted)]">
            Нажмите{" "}
            <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
              Ctrl + Enter
            </kbd>{" "}
            для быстрого запуска.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
          <div className="flex items-center gap-3 font-mono text-xs text-[var(--ink-muted)]">
            <span>{formatRussianWordsCount(wordCount)}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                isOverLimit
                  ? "font-medium text-[var(--danger-text)]"
                  : isNearLimit
                    ? "font-medium text-[var(--amber-text)]"
                    : ""
              }
            >
              {charCount.toLocaleString("ru-RU")} / {MAX_TRANSCRIPT_CHARS.toLocaleString("ru-RU")}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isLoading && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-white px-3.5 py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-canvas)]"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Отменить</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSubmit}
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(15,92,77,0.25)] transition hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-75"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Разбираем встречу...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Сформировать итоги</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
