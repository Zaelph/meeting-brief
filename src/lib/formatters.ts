import type { MeetingSummaryResult, MeetingTask } from "./types";

export function formatTaskLine(task: MeetingTask): string {
  const parts: string[] = [];
  if (task.assignee) {
    parts.push(`${task.assignee} — ${task.title}`);
  } else {
    parts.push(task.title);
  }
  if (task.deadline) {
    parts.push(`(срок: ${task.deadline})`);
  }
  return parts.join(" ");
}

export function formatMinutesAsMarkdown(result: MeetingSummaryResult): string {
  const lines: string[] = ["## Резюме встречи", "", result.summary, "", "## Задачи", ""];

  if (result.tasks.length === 0) {
    lines.push("На этой встрече задачи не обсуждались.");
  } else {
    for (const task of result.tasks) {
      lines.push(`- ${formatTaskLine(task)}`);
    }
  }

  return lines.join("\n");
}

export function formatMinutesAsPlainText(result: MeetingSummaryResult): string {
  const lines: string[] = ["Резюме встречи", result.summary, "", "Задачи"];

  if (result.tasks.length === 0) {
    lines.push("На этой встрече задачи не обсуждались.");
  } else {
    for (const task of result.tasks) {
      lines.push(`• ${formatTaskLine(task)}`);
    }
  }

  return lines.join("\n");
}
