import { type ApiErrorCode, MAX_TRANSCRIPT_CHARS } from "./types";

export interface ValidationSuccess {
  ok: true;
  transcript: string;
}

export interface ValidationFailure {
  ok: false;
  code: Extract<ApiErrorCode, "EMPTY_INPUT" | "INPUT_TOO_LARGE" | "INVALID_REQUEST">;
  message: string;
}

export type TranscriptValidationResult = ValidationSuccess | ValidationFailure;

const ruPluralRules = new Intl.PluralRules("ru-RU");

export function formatRussianWordsCount(count: number): string {
  const category = ruPluralRules.select(count);
  const wordForm = category === "one" ? "слово" : category === "few" ? "слова" : "слов";
  return `${count.toLocaleString("ru-RU")} ${wordForm}`;
}

export function validateTranscriptInput(raw: unknown): TranscriptValidationResult {
  if (typeof raw !== "string") {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "Передайте текст расшифровки встречи в виде строки.",
    };
  }

  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (normalized.length === 0) {
    return {
      ok: false,
      code: "EMPTY_INPUT",
      message: "Введите текст расшифровки встречи. Пустое поле или одни пробелы обработать нельзя.",
    };
  }

  if (normalized.length > MAX_TRANSCRIPT_CHARS) {
    return {
      ok: false,
      code: "INPUT_TOO_LARGE",
      message: `Текст слишком длинный (${normalized.length.toLocaleString("ru-RU")} символов). Максимальный размер — ${MAX_TRANSCRIPT_CHARS.toLocaleString("ru-RU")} символов.`,
    };
  }

  return {
    ok: true,
    transcript: normalized,
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
