import type { GrammarIssue, Lang, Usage } from "./types";

export type Request =
  | { type: "grammar"; text: string; lang: Lang }
  | { type: "hint"; before: string; after: string; lang: Lang }
  | { type: "reply"; conversation: string; draft: string }
  | { type: "translate-once"; text: string; target: Exclude<Lang, "auto">; source: Lang }
  | { type: "cancel-hint" }
  | { type: "test-connection" }
  | { type: "list-models" }
  | { type: "last-usage" };

export type Response<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export type GrammarResult = { issues: GrammarIssue[] };
export type HintResult = { completion: string };
export type ReplyResult = { suggestions: string[] };
export type TranslateResult = { text: string };
export type ModelsResult = { models: { id: string; name: string }[] };
export type UsageResult = { usage: Usage | null };

/** Streaming translation goes over a long-lived Port named "translate". */
export type TranslatePortIn = { text: string; target: Exclude<Lang, "auto">; source: Lang };
export type TranslatePortOut =
  | { kind: "delta"; text: string }
  | { kind: "done"; text: string }
  | { kind: "error"; error: string };

/** Background → content commands. */
export type ContentCommand =
  | { type: "cmd"; command: "translate" | "reply" | "grammar" | "toggle-site" }
  | { type: "ctx-translate"; target: Exclude<Lang, "auto">; text: string }
  | { type: "ctx-grammar"; text: string };

export async function send<T>(req: Request): Promise<Response<T>> {
  try {
    return (await chrome.runtime.sendMessage(req)) as Response<T>;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
