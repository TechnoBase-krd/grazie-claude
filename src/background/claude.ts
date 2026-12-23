import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { DEFAULT_MODELS, getApiKey, getSettings, type Settings } from "../shared/settings";
import type { GrammarIssue, Lang, Task } from "../shared/types";
import { LRU, keyOf } from "./cache";
import {
  GRAMMAR_SCHEMA,
  HINT_SCHEMA,
  REPLY_SCHEMA,
  TRANSLATE_SCHEMA,
  grammarSystem,
  hintSystem,
  replySystem,
  translateSystem,
} from "./prompts";

export class UserFacingError extends Error {
  constructor(message: string, public code: string) {
    super(message);
  }
}

let cachedClient: { key: string; client: Anthropic } | null = null;

async function client(): Promise<Anthropic> {
  const key = await getApiKey();
  if (!key) throw new UserFacingError("Add your Claude API key in the extension options.", "no_key");
  if (cachedClient?.key !== key) {
    // Runs only in the extension service worker; the key never reaches web pages.
    cachedClient = { key, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 }) };
  }
  return cachedClient.client;
}

const modelFor = (s: Settings, task: Task) =>
  task === "hint" || task === "grammar" ? s.fastModel : s.qualityModel;

/** Server-side refusal fallback is available on these model families. */
const supportsFallback = (model: string) =>
  /^claude-(opus-5-5|opus-5$|sonnet-5-5|fable-5-[12])/.test(model);

/** Older models reject effort/xhigh etc.; only send effort to models that take it. */
const supportsEffort = (model: string) =>
  !/^claude-(haiku-4|sonnet-4-5|opus-4-[0-5]|3)/.test(model);

type Base = Omit<MessageCreateParamsNonStreaming, "messages" | "model" | "max_tokens">;

async function baseParams(task: Task, format?: Record<string, unknown>) {
  const s = await getSettings();
  const model = modelFor(s, task);
  const cfg = s.tasks[task];
  const extra: Base = {};
  const output_config: NonNullable<Base["output_config"]> = {};
  if (supportsEffort(model)) output_config.effort = cfg.effort;
  if (format) output_config.format = { type: "json_schema", schema: format };
  if (Object.keys(output_config).length) extra.output_config = output_config;
  if (supportsFallback(model)) {
    extra.betas = ["server-side-fallback-2026-07-01"];
    extra.fallbacks = "default";
  }
  return { s, model, max_tokens: cfg.maxTokens, extra };
}

function textOf(msg: BetaMessage): string {
  if (msg.stop_reason === "refusal") {
    throw new UserFacingError("Claude declined this request.", "refusal");
  }
  return msg.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
}

async function recordUsage(task: Task, msg: BetaMessage) {
  await chrome.storage.session.set({
    lastUsage: {
      task,
      model: msg.model,
      input: msg.usage.input_tokens,
      output: msg.usage.output_tokens,
      at: Date.now(),
    },
  });
}

export function friendlyError(e: unknown): UserFacingError {
  if (e instanceof UserFacingError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new UserFacingError("Cancelled", "aborted");
  if (e instanceof Anthropic.AuthenticationError)
    return new UserFacingError("Your Claude API key is invalid. Update it in options.", "auth");
  if (e instanceof Anthropic.PermissionDeniedError)
    return new UserFacingError("This API key cannot use the selected model.", "permission");
  if (e instanceof Anthropic.NotFoundError)
    return new UserFacingError("Model not found. Pick another model in options.", "not_found");
  if (e instanceof Anthropic.RateLimitError)
    return new UserFacingError("Rate limited by Claude. Slow down for a moment.", "rate_limit");
  if (e instanceof Anthropic.BadRequestError)
    return new UserFacingError(`Request rejected: ${e.message}`, "bad_request");
  if (e instanceof Anthropic.OverloadedError)
    return new UserFacingError("Claude is overloaded right now. Try again in a moment.", "overloaded");
  if (e instanceof Anthropic.APIConnectionError)
    return new UserFacingError("Can't reach Claude. Check your connection.", "connection");
  if (e instanceof Anthropic.APIError)
    return new UserFacingError(`Claude API error (${e.status ?? "network"}). Try again.`, "api");
  return new UserFacingError(e instanceof Error ? e.message : String(e), "unknown");
}

async function structured<T>(
  task: Task,
  schema: Record<string, unknown>,
  system: string,
  user: string,
  signal?: AbortSignal,
): Promise<T> {
  const { model, max_tokens, extra } = await baseParams(task, schema);
  const c = await client();
  const msg = await c.beta.messages.create(
    { model, max_tokens, system, messages: [{ role: "user", content: user }], ...extra },
    { signal },
  );
  void recordUsage(task, msg);
  if (msg.stop_reason === "max_tokens")
    throw new UserFacingError("Response was cut off — raise max tokens for this feature in options.", "max_tokens");
  return JSON.parse(textOf(msg)) as T;
}

// ---------- Grammar ----------
const grammarCache = new LRU<GrammarIssue[]>(100);

export async function checkGrammar(text: string, lang: Lang): Promise<GrammarIssue[]> {
  const s = await getSettings();
  const k = keyOf(s.fastModel, lang, text);
  const hit = grammarCache.get(k);
  if (hit) return hit;
  const res = await structured<{ issues: GrammarIssue[] }>(
    "grammar",
    GRAMMAR_SCHEMA,
    grammarSystem(lang),
    `<text>${text}</text>`,
  );
  const issues = realign(text, res.issues);
  grammarCache.set(k, issues);
  return issues;
}

/** Models can be off by a few chars on offsets; snap each issue to where `original` really is. */
function realign(text: string, issues: GrammarIssue[]): GrammarIssue[] {
  const out: GrammarIssue[] = [];
  for (const it of issues) {
    if (!it.original || it.original === it.replacement) continue;
    let start = text.slice(it.start, it.start + it.original.length) === it.original ? it.start : -1;
    if (start < 0) {
      // nearest occurrence to the claimed start
      let best = -1;
      let idx = text.indexOf(it.original);
      while (idx !== -1) {
        if (best < 0 || Math.abs(idx - it.start) < Math.abs(best - it.start)) best = idx;
        idx = text.indexOf(it.original, idx + 1);
      }
      start = best;
    }
    if (start < 0) continue;
    const end = start + it.original.length;
    if (out.some((o) => start < o.end && end > o.start)) continue; // drop overlaps
    out.push({ ...it, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------- Hints ----------
let hintAbort: AbortController | null = null;
const hintCache = new LRU<string>(200);

export function cancelHint() {
  hintAbort?.abort();
  hintAbort = null;
}

export async function completeHint(before: string, after: string, lang: Lang): Promise<string> {
  cancelHint();
  const s = await getSettings();
  const tail = before.slice(-1500);
  const k = keyOf(s.fastModel, lang, tail, after.slice(0, 200));
  const hit = hintCache.get(k);
  if (hit !== undefined) return hit;
  const ac = new AbortController();
  hintAbort = ac;
  const user = `<before_cursor>${tail}</before_cursor>\n<after_cursor>${after.slice(0, 300)}</after_cursor>`;
  const res = await structured<{ completion: string }>("hint", HINT_SCHEMA, hintSystem(lang), user, ac.signal);
  if (hintAbort === ac) hintAbort = null;
  let completion = (res.completion ?? "").replace(/\n+/g, " ");
  // never echo text already typed
  if (completion && tail.endsWith(completion.trim())) completion = "";
  hintCache.set(k, completion);
  return completion;
}

// ---------- Replies ----------
export async function suggestReplies(conversation: string, draft: string): Promise<string[]> {
  const s = await getSettings();
  const user =
    `<conversation>${conversation.slice(-6000)}</conversation>` +
    (draft.trim() ? `\n<my_draft>${draft}</my_draft>` : "");
  const res = await structured<{ suggestions: string[] }>("reply", REPLY_SCHEMA, replySystem(s.replyTone), user);
  return res.suggestions.filter(Boolean).slice(0, 3);
}

// ---------- Translation ----------
const translateCache = new LRU<string>(100);

export async function translateStream(
  text: string,
  source: Lang,
  target: Exclude<Lang, "auto">,
  onDelta: (t: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const { model, max_tokens, extra } = await baseParams("translate", TRANSLATE_SCHEMA);
  const k = keyOf(model, source, target, text);
  const hit = translateCache.get(k);
  if (hit) {
    onDelta(hit);
    return hit;
  }
  const c = await client();
  const stream = c.beta.messages.stream(
    {
      model,
      max_tokens,
      system: translateSystem(source, target),
      messages: [{ role: "user", content: `<text>${text}</text>` }],
      ...extra,
    },
    { signal },
  );
  // The reply is JSON ({"translation": "..."}); stream just the translation string as it grows.
  let raw = "";
  let sent = "";
  stream.on("text", (t) => {
    raw += t;
    const partial = partialJsonString(raw, "translation");
    if (partial.length > sent.length && partial.startsWith(sent)) {
      onDelta(partial.slice(sent.length));
      sent = partial;
    }
  });
  const msg = await stream.finalMessage();
  void recordUsage("translate", msg);
  if (msg.stop_reason === "max_tokens")
    throw new UserFacingError("Translation was cut off — raise max tokens for translation in options.", "max_tokens");
  const out = String((JSON.parse(textOf(msg)) as { translation: string }).translation ?? "").trim();
  translateCache.set(k, out);
  return out;
}

export async function translateOnce(text: string, source: Lang, target: Exclude<Lang, "auto">): Promise<string> {
  return translateStream(text, source, target, () => {}, new AbortController().signal);
}

// ---------- Settings helpers ----------
export async function testConnection(): Promise<string> {
  const s = await getSettings();
  const c = await client();
  const msg = await c.messages.create({
    model: s.qualityModel,
    max_tokens: 64,
    messages: [{ role: "user", content: "Reply with the single word: OK" }],
  });
  return `Connected · ${msg.model}`;
}

export async function listModels(): Promise<{ id: string; name: string }[]> {
  try {
    const c = await client();
    const out: { id: string; name: string }[] = [];
    for await (const m of c.models.list({ limit: 100 })) out.push({ id: m.id, name: m.display_name });
    return out.length ? out : DEFAULT_MODELS;
  } catch {
    return DEFAULT_MODELS;
  }
}

/** Decode the (possibly unfinished) JSON string value of `key` from a streaming JSON object. */
export function partialJsonString(raw: string, key: string): string {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw);
  if (!m) return "";
  let out = "";
  for (let i = m.index + m[0].length; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') break; // end of the string value
    if (c !== "\\") {
      out += c;
      continue;
    }
    const n = raw[i + 1];
    if (n === undefined) break; // escape not complete yet
    const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", '"': '"', "\\": "\\", "/": "/" };
    if (n in simple) {
      out += simple[n];
      i++;
    } else if (n === "u") {
      const hex = raw.slice(i + 2, i + 6);
      if (hex.length < 4) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
    } else {
      i++;
    }
  }
  return out;
}
