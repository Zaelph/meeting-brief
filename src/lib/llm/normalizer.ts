import { z } from "zod";
import type { MeetingTask } from "../types";

const RawTaskSchema = z.object({
  title: z.string(),
  assignee: z.string().nullable(),
  assignee_evidence: z.string().nullable(),
  deadline: z.string().nullable(),
  deadline_evidence: z.string().nullable(),
  evidence: z.string().nullable(),
});

const RawModelOutputSchema = z.object({
  summary: z.string(),
  tasks: z.array(RawTaskSchema),
});

const PLACEHOLDER_RE =
  /^(?:null|none|n\/a|na|unknown|undefined|-|—|–|не\s+указан[аоы]?|не\s+назван[аоы]?|не\s+определ[её]н[аоы]?|не\s+уточн[её]н[аоы]?|без\s+срока|нет|отсутствует)$/i;

const STOP_WORDS = new Set([
  "в",
  "во",
  "на",
  "до",
  "по",
  "к",
  "ко",
  "с",
  "со",
  "у",
  "от",
  "за",
  "из",
  "для",
  "про",
  "при",
  "и",
  "а",
  "но",
  "или",
  "что",
  "как",
  "это",
  "все",
  "всё",
  "надо",
  "нужно",
  "будет",
  "будут",
  "чтобы",
  "он",
  "она",
  "они",
  "мы",
  "вы",
  "я",
  "его",
  "ее",
  "их",
  "ещё",
  "еще",
  "уже",
  "тут",
  "там",
  "the",
  "to",
  "by",
  "for",
  "of",
  "on",
  "in",
  "at",
  "a",
  "an",
]);

const NEGATED_DEADLINE_RE =
  /(?:срок\w*\s+(?:пока\s+)?не\s+(?:назв|уточн|определ|назнач|указ)|без\s+срок|не\s+уточнял\w*\s+срок)/i;

const NEGATED_ASSIGNMENT_RE =
  /(?:^|\s)(?:не\s+(?:буд\w*|смог\w*|смож\w*|станет|будет|подготов\w*|провер\w*|сдела\w*|возьм\w*|займ\w*|успе\w*)|отказ\w*\s+от|не\s+бер[её]т)(?:\s|$)/i;

const QUESTION_REFUSAL_RE = /\?\s*[—–\-:]?\s*(?:нет|не\s+смог\w*|не\s+успе\w*|не\s+буд\w*)\b/i;

function cleanOptionalText(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function normalizePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemToken(token: string): string {
  if (/^\d+$/.test(token)) return token;
  if (token.length <= 3) return token;
  if (token.length <= 5) return token.slice(0, token.length - 1);
  return token.slice(0, Math.min(token.length - 2, 6));
}

function contentTokens(text: string): string[] {
  return normalizePhrase(text)
    .split(" ")
    .filter((token) => token.length > 0 && (!STOP_WORDS.has(token) || /^\d+$/.test(token)));
}

function stripLeadingAssignee(title: string, assignee: string | null): string {
  let result = title;
  if (assignee) {
    const escaped = assignee.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escaped}\\s*[:\\-—–]\\s*`, "i");
    const stripped = title.replace(pattern, "").trim();
    if (stripped.length > 0) result = stripped;
  }
  if (!result) return result;
  return result.charAt(0).toUpperCase() + result.slice(1);
}

/**
 * Splits transcript into sentence-level clauses so general release dates in one
 * sentence cannot be stitched onto an unrelated task in another sentence.
 */
function splitTranscriptSentences(transcript: string): string[] {
  return transcript
    .split(/(?:[.!?\n;]+)/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/**
 * Verifies exact contiguous word-boundary match inside the transcript.
 * Rejects stitched phrases ("Аня подготовит макет в пятницу") and checks
 * that a leading negation ("не ") immediately before the quote was not clipped off.
 */
function findExactGroundedMatch(
  quote: string,
  transcript: string,
): { matched: true; sentence: string; hasLeadingNegation: boolean } | { matched: false } {
  const normQuote = normalizePhrase(quote);
  if (!normQuote) return { matched: false };

  const normTranscript = normalizePhrase(transcript);
  const paddedTranscript = ` ${normTranscript} `;
  const needle = ` ${normQuote} `;
  const index = paddedTranscript.indexOf(needle);
  if (index === -1) {
    return { matched: false };
  }

  // Check if the transcript had a negation right before the quoted phrase
  const prefixWindow = paddedTranscript.slice(Math.max(0, index - 16), index).trim();
  const hasLeadingNegation = /(?:^|\s)(?:не|нет|без)$/.test(prefixWindow);

  // Locate the enclosing sentence in the raw transcript
  const sentences = splitTranscriptSentences(transcript);
  const matchingSentence =
    sentences.find((sentence) => ` ${normalizePhrase(sentence)} `.includes(needle)) ?? transcript;

  return {
    matched: true,
    sentence: matchingSentence,
    hasLeadingNegation,
  };
}

function tokensShareStem(a: string, b: string): boolean {
  if (a === b) return true;
  if (/^\d+$/.test(a) || /^\d+$/.test(b)) return a === b;
  const stemA = stemToken(a);
  const stemB = stemToken(b);
  if (stemA.length >= 2 && (b.startsWith(stemA) || a.startsWith(stemB))) {
    return true;
  }
  return stemA === stemB && stemA.length >= 3;
}

function sharesMeaningfulToken(source: string, target: string): boolean {
  const srcTokens = contentTokens(source);
  const tgtTokens = contentTokens(target);
  if (srcTokens.length === 0 || tgtTokens.length === 0) return false;
  return srcTokens.some((src) => tgtTokens.some((tgt) => tokensShareStem(src, tgt)));
}

function allKeyTokensPresent(needle: string, haystack: string): boolean {
  const needleTokens = contentTokens(needle);
  const hayTokens = contentTokens(haystack);
  if (needleTokens.length === 0 || hayTokens.length === 0) return false;
  return needleTokens.every((nt) => hayTokens.some((ht) => tokensShareStem(nt, ht)));
}

function isNegatedActionOrRefusal(text: string): boolean {
  const normalized = normalizePhrase(text);
  return NEGATED_ASSIGNMENT_RE.test(` ${normalized} `) || QUESTION_REFUSAL_RE.test(text);
}

function isAssigneeGrounded(
  assignee: string,
  assigneeEvidence: string | null,
  taskEvidence: string | null,
  transcript: string,
): boolean {
  const candidateQuote = assigneeEvidence ?? taskEvidence;
  if (!candidateQuote) return false;

  const match = findExactGroundedMatch(candidateQuote, transcript);
  if (!match.matched || match.hasLeadingNegation) return false;
  if (isNegatedActionOrRefusal(candidateQuote) || isNegatedActionOrRefusal(match.sentence)) {
    return false;
  }

  // Every meaningful token of assignee name must be grounded in the matched quote (Russian stem aware)
  return allKeyTokensPresent(assignee, candidateQuote);
}

function isDeadlineGrounded(
  deadline: string,
  deadlineEvidence: string | null,
  taskTitle: string,
  taskEvidence: string | null,
  transcript: string,
): boolean {
  if (!deadlineEvidence) return false;

  const match = findExactGroundedMatch(deadlineEvidence, transcript);
  if (!match.matched || match.hasLeadingNegation) return false;
  if (NEGATED_DEADLINE_RE.test(deadlineEvidence) || NEGATED_DEADLINE_RE.test(match.sentence)) {
    return false;
  }

  // 1. The deadline tokens themselves (e.g. "среды", "18", "00") must appear inside deadlineEvidence
  if (!allKeyTokensPresent(deadline, deadlineEvidence)) {
    return false;
  }

  // 2. deadlineEvidence must be inside a single sentence/clause that also mentions the task's action/object
  //    (prevents "Договорились выпустить первую версию в пятницу." from attaching to "подготовит макет").
  const evidenceSentenceNorm = ` ${normalizePhrase(match.sentence)} `;
  const singleSentenceMatch = evidenceSentenceNorm.includes(
    ` ${normalizePhrase(deadlineEvidence)} `,
  );
  if (!singleSentenceMatch) {
    return false;
  }

  // Require direct lexical link between the task action/object and the SAME sentence containing the deadline
  const linkedToTitle = sharesMeaningfulToken(taskTitle, match.sentence);
  const linkedToTaskEvidence = taskEvidence
    ? sharesMeaningfulToken(taskEvidence, deadlineEvidence) &&
      evidenceSentenceNorm.includes(` ${normalizePhrase(taskEvidence)} `)
    : false;

  return linkedToTitle || linkedToTaskEvidence;
}

export function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Empty response from model");
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Model output does not contain valid JSON");
  }
}

export interface NormalizedMeetingData {
  summary: string;
  tasks: MeetingTask[];
}

export function normalizeModelOutput(parsed: unknown, transcript: string): NormalizedMeetingData {
  const checked = RawModelOutputSchema.safeParse(parsed);
  if (!checked.success) {
    throw new Error(`Invalid model schema: ${checked.error.message}`);
  }

  const summary = checked.data.summary.replace(/\s+/g, " ").trim();
  if (!summary) {
    throw new Error("Model returned an empty meeting summary");
  }

  const byKey = new Map<string, MeetingTask>();
  const orderedKeys: string[] = [];

  for (const rawTask of checked.data.tasks) {
    const rawAssignee = cleanOptionalText(rawTask.assignee);
    const cleanedTitle = stripLeadingAssignee(
      rawTask.title.replace(/\s+/g, " ").trim(),
      rawAssignee,
    );

    // Reject corrupted responses with empty task titles rather than silently producing "no tasks"
    if (!cleanedTitle) {
      throw new Error("Model returned a task with an empty title");
    }

    const rawEvidence = cleanOptionalText(rawTask.evidence);
    const evidenceMatch = rawEvidence ? findExactGroundedMatch(rawEvidence, transcript) : null;

    // If the task's evidence directly reveals a refusal/negation (e.g. "Аня не будет делать макет"),
    // reject this hallucinated assignment rather than turning a refusal into an action item.
    if (
      evidenceMatch?.matched &&
      (evidenceMatch.hasLeadingNegation ||
        isNegatedActionOrRefusal(rawEvidence ?? "") ||
        isNegatedActionOrRefusal(evidenceMatch.sentence))
    ) {
      continue;
    }

    const evidence = evidenceMatch?.matched ? rawEvidence : null;

    const rawAssigneeEvidence = cleanOptionalText(rawTask.assignee_evidence);
    const assignee =
      rawAssignee && isAssigneeGrounded(rawAssignee, rawAssigneeEvidence, evidence, transcript)
        ? rawAssignee
        : null;

    const rawDeadline = cleanOptionalText(rawTask.deadline);
    const rawDeadlineEvidence = cleanOptionalText(rawTask.deadline_evidence);
    const deadline =
      rawDeadline &&
      isDeadlineGrounded(rawDeadline, rawDeadlineEvidence, cleanedTitle, evidence, transcript)
        ? rawDeadline
        : null;

    const dedupeKey = `${normalizePhrase(assignee ?? "")}|${normalizePhrase(cleanedTitle)}`;
    const existing = byKey.get(dedupeKey);
    if (existing) {
      // Latest-wins resolution when a deadline or evidence is refined later in the meeting
      byKey.set(dedupeKey, {
        ...existing,
        deadline: deadline ?? existing.deadline,
        evidence: evidence ?? existing.evidence,
      });
    } else {
      orderedKeys.push(dedupeKey);
      byKey.set(dedupeKey, {
        id: `task-${orderedKeys.length}`,
        title: cleanedTitle,
        assignee,
        deadline,
        evidence,
      });
    }
  }

  const tasks = orderedKeys.map((key, index) => {
    const item = byKey.get(key);
    if (!item) {
      throw new Error("Internal normalization state error");
    }
    return {
      ...item,
      id: `task-${index + 1}`,
    };
  });

  return { summary, tasks };
}
