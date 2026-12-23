import type { Effort, Lang, Task, TaskConfig } from "./types";

export interface Settings {
  enabled: boolean;
  grammarEnabled: boolean;
  hintsEnabled: boolean;
  fastModel: string; // hints + grammar
  qualityModel: string; // translate + reply
  tasks: Record<Task, TaskConfig>;
  translateTarget: Exclude<Lang, "auto">;
  translateSource: Lang;
  chatTranslateMode: boolean; // Ctrl/Cmd+Enter translates the draft in chat fields
  writingLang: Lang; // language used for grammar/hints ("auto" detects)
  replyTone: "friendly" | "professional" | "short" | "match";
  grammarDebounceMs: number;
  hintDebounceMs: number;
  disabledSites: string[];
}

export const DEFAULT_MODELS = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5 (default, best quality)" },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5 (balanced)" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5 (fastest, cheapest — great for hints)" },
];

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  grammarEnabled: true,
  hintsEnabled: true,
  fastModel: "claude-opus-5-5",
  qualityModel: "claude-opus-5-5",
  tasks: {
    hint: { maxTokens: 256, effort: "low" as Effort },
    grammar: { maxTokens: 2048, effort: "low" as Effort },
    translate: { maxTokens: 4096, effort: "medium" as Effort },
    reply: { maxTokens: 1024, effort: "medium" as Effort },
  },
  translateTarget: "iq",
  translateSource: "auto",
  chatTranslateMode: false,
  writingLang: "auto",
  replyTone: "match",
  grammarDebounceMs: 1200,
  hintDebounceMs: 700,
  disabledSites: [],
};

export async function getSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.sync.get("settings");
  const s = (settings ?? {}) as Partial<Settings>;
  // Standard Arabic was removed: older saved settings that used it now mean Iraqi Arabic.
  for (const k of ["translateTarget", "translateSource", "writingLang"] as const) {
    if ((s[k] as string | undefined) === "ar") (s as Record<string, string>)[k] = "iq";
  }
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    tasks: { ...DEFAULT_SETTINGS.tasks, ...(s.tasks ?? {}) },
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.sync.set({ settings: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.settings) void getSettings().then(cb);
  });
}

/** The API key lives in storage.local only (never synced), and only the service worker reads it. */
export async function getApiKey(): Promise<string> {
  const { apiKey } = await chrome.storage.local.get("apiKey");
  return (apiKey as string | undefined) ?? "";
}

export async function setApiKey(key: string): Promise<void> {
  await chrome.storage.local.set({ apiKey: key.trim() });
}

export function siteDisabled(s: Settings, host: string): boolean {
  return !s.enabled || s.disabledSites.includes(host);
}
