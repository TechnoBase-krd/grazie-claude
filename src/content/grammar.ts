import { send, type GrammarResult } from "../shared/messages";
import type { GrammarIssue } from "../shared/types";
import type { Editable } from "./editable";
import { consume, ctrlOnly, setKeyHandler, state } from "./state";
import {
  h,
  hideBadge,
  hidePopover,
  setPopoverCloseHandler,
  setUnderlines,
  showBadge,
  showPopover,
  toast,
  unionRect,
} from "./ui/overlay";

const MAX_CHARS = 6000;
let issues: GrammarIssue[] = [];
let ed: Editable | null = null;
let timer = 0;
let seq = 0;
let busy = false;
let openIndex = -1;
let lastErrorAt = 0;
const ignored = new Set<string>();

void chrome.storage.local.get("ignoredWords").then(({ ignoredWords }) => {
  for (const w of (ignoredWords as string[] | undefined) ?? []) ignored.add(w);
});

const sig = (i: GrammarIssue) => `${i.original}\u2192${i.replacement}`;

export function attachGrammar(e: Editable) {
  if (ed?.el !== e.el) {
    issues = [];
    openIndex = -1;
  }
  ed = e;
  if (state.settings.grammarEnabled) schedule(300);
  paint();
}

export function detachGrammar() {
  clearTimeout(timer);
  seq++;
  ed = null;
  issues = [];
  busy = false;
  setUnderlines([]);
  hideBadge();
}

export function onGrammarInput() {
  if (!ed) return;
  realignToText(ed.getText());
  if (openIndex >= 0) hidePopover();
  paint();
  if (state.settings.grammarEnabled) schedule(state.settings.grammarDebounceMs);
}

function schedule(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void check(), ms);
}

/** Keep underlines on the right words while the user edits. */
function realignToText(text: string) {
  issues = issues.filter((it) => {
    if (text.slice(it.start, it.end) === it.original) return true;
    const from = Math.max(0, it.start - 80);
    const idx = text.indexOf(it.original, from);
    if (idx >= 0 && idx <= it.start + 80) {
      it.start = idx;
      it.end = idx + it.original.length;
      return true;
    }
    return false;
  });
}

export async function checkGrammarNow(): Promise<void> {
  clearTimeout(timer);
  await check(true);
}

async function check(force = false) {
  if (!ed || state.disabled) return;
  const text = ed.getText();
  if (!force && (text.trim().length < 4 || !/\p{L}/u.test(text))) {
    issues = [];
    paint();
    return;
  }
  const slice = text.slice(0, MAX_CHARS);
  const my = ++seq;
  busy = true;
  paint();
  const res = await send<GrammarResult>({ type: "grammar", text: slice, lang: state.settings.writingLang });
  if (my !== seq || !ed) return;
  busy = false;
  if (!res.ok) {
    paint();
    // don't spam: show at most one error toast every 20s
    if (force || Date.now() - lastErrorAt > 20000) {
      lastErrorAt = Date.now();
      toast(res.error, "error");
    }
    return;
  }
  issues = res.data.issues.filter((i) => !ignored.has(sig(i)) && !ignored.has(i.original));
  realignToText(ed.getText()); // text may have changed while waiting
  paint();
  if (force) toast(issues.length ? `${issues.length} issue${issues.length > 1 ? "s" : ""} found` : "Looks good ✓");
}

export function paint() {
  if (!ed || state.disabled) return;
  const items: { rect: DOMRect; kind: string; active?: boolean }[] = [];
  issues.forEach((it, i) => {
    for (const rect of ed!.rectsFor(it.start, it.end)) items.push({ rect, kind: it.kind, active: i === openIndex });
  });
  setUnderlines(items);
  const fr = ed.el.getBoundingClientRect();
  if (state.settings.grammarEnabled && fr.width > 120 && fr.height > 0) {
    showBadge(fr, issues.length, busy, () => nextIssue());
  } else hideBadge();
}

/** Click / caret inside an underlined word opens its card. */
export function onGrammarClick() {
  if (!ed || !issues.length) return;
  const sel = ed.getSelection();
  if (!sel || sel[0] !== sel[1]) return;
  const i = issues.findIndex((it) => sel[0] >= it.start && sel[0] <= it.end);
  if (i >= 0) openCard(i);
}

export function nextIssue() {
  if (!ed) return;
  if (!issues.length) {
    void checkGrammarNow();
    return;
  }
  const caret = ed.getSelection()?.[0] ?? 0;
  let i = openIndex >= 0 ? openIndex + 1 : issues.findIndex((it) => it.end >= caret);
  if (i < 0 || i >= issues.length) i = 0;
  openCard(i);
}

const KIND_LABEL: Record<GrammarIssue["kind"], string> = {
  spelling: "Fix spelling",
  grammar: "Fix grammar",
  punctuation: "Fix punctuation",
  style: "Improve style",
};

function openCard(i: number) {
  if (!ed) return;
  const it = issues[i];
  const rects = ed.rectsFor(it.start, it.end);
  if (!rects.length) return;
  openIndex = i;
  paint();
  const apply = () => applyFix(i);
  const ignore = (all: boolean) => {
    ignored.add(all ? it.original : sig(it));
    if (all) void chrome.storage.local.set({ ignoredWords: [...ignored].filter((w) => !w.includes("\u2192")) });
    issues = issues.filter((x) => (all ? x.original !== it.original : x !== it));
    hidePopover();
    paint();
  };
  showPopover(
    unionRect(rects),
    [
      h("div", { class: "label" }, h("span", {}, it.message || KIND_LABEL[it.kind]), h("span", { class: "muted" }, `${i + 1}/${issues.length}`)),
      h(
        "button",
        { class: "item sel", onmousedown: (e) => (e.preventDefault(), apply()) },
        h("span", { class: "orig" }, it.original),
        it.replacement || "(remove)",
      ),
      h(
        "div",
        { class: "row" },
        h("button", { class: "btn", onmousedown: (e) => (e.preventDefault(), apply()) }, "Apply ", h("kbd", {}, "↵")),
        h("button", { class: "btn ghosty", onmousedown: (e) => (e.preventDefault(), ignore(false)) }, "Ignore ", h("kbd", {}, "Ctrl+I")),
        h("button", { class: "btn ghosty", onmousedown: (e) => (e.preventDefault(), ignore(true)) }, "Always ignore"),
        h("span", { class: "muted", style: "margin-inline-start:auto;align-self:center" }, "↑↓ issues"),
      ),
    ],
  );
  setKeyHandler((e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) return consume(e), apply(), true;
    if (ctrlOnly(e) && e.code === "KeyI") return consume(e), ignore(false), true;
    if (e.key === "ArrowDown") return consume(e), openCard((i + 1) % issues.length), true;
    if (e.key === "ArrowUp") return consume(e), openCard((i - 1 + issues.length) % issues.length), true;
    if (e.key === "Escape") return consume(e), hidePopover(), true;
    return false;
  });
  setPopoverCloseHandler(() => {
    openIndex = -1;
    setKeyHandler(null);
    paint();
  });
}

function applyFix(i: number) {
  if (!ed) return;
  const it = issues[i];
  const delta = it.replacement.length - it.original.length;
  issues = issues
    .filter((x) => x !== it)
    .map((x) => (x.start > it.start ? { ...x, start: x.start + delta, end: x.end + delta } : x));
  hidePopover();
  void ed.replaceRange(it.start, it.end, it.replacement).then(() => paint());
  paint();
  if (issues.length) {
    // hop to the next issue so the user can keep pressing Enter
    const next = issues.findIndex((x) => x.start >= it.start);
    window.setTimeout(() => openCard(next >= 0 ? next : 0), 30);
  }
}

/** Fix a whole selection (context menu): replace it with the corrected text. */
export async function fixSelectionText(text: string) {
  const target = state.active;
  const sel = target?.getSelection();
  const res = await send<GrammarResult>({ type: "grammar", text, lang: state.settings.writingLang });
  if (!res.ok) return toast(res.error, "error");
  let out = text;
  for (const it of [...res.data.issues].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, it.start) + it.replacement + out.slice(it.end);
  }
  if (out === text) return toast("No issues found ✓");
  if (target && sel && sel[0] !== sel[1]) {
    const ok = await target.replaceRange(sel[0], sel[1], out);
    if (ok) toast(`Fixed ${res.data.issues.length} issue(s) · Ctrl/Cmd+Z to undo`);
    else {
      await navigator.clipboard.writeText(out).catch(() => {});
      toast("Couldn't edit this box — corrected text copied, paste it with Ctrl/⌘+V", "error");
    }
  } else {
    await navigator.clipboard.writeText(out).catch(() => {});
    toast("Corrected text copied to clipboard");
  }
}
