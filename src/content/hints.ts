import { send, type HintResult } from "../shared/messages";
import type { Editable } from "./editable";
import { consume, state } from "./state";
import { hideGhost, popoverOpen, showGhost } from "./ui/overlay";

let ed: Editable | null = null;
let timer = 0;
let seq = 0;
/** Current suggestion and the text-before-caret it was made for. */
let completion = "";
let anchorBefore = "";
let selfInsert = false;
let composing = false;
let suppressUntil = 0;

/** Pause hints briefly (e.g. after a translation replaced the whole text). */
export function suppressHints(ms = 1500) {
  suppressUntil = Date.now() + ms;
  clearHint();
}

export function attachHints(e: Editable) {
  if (ed?.el !== e.el) clearHint();
  ed = e;
}

export function detachHints() {
  clearHint();
  ed = null;
}

export function hintVisible() {
  return !!completion;
}

export function clearHint() {
  clearTimeout(timer);
  seq++;
  if (completion) void send({ type: "cancel-hint" });
  completion = "";
  hideGhost();
}

export function setComposing(v: boolean) {
  composing = v;
  if (v) clearHint();
}

function caretContext(): { before: string; after: string } | null {
  if (!ed) return null;
  const sel = ed.getSelection();
  if (!sel || sel[0] !== sel[1]) return null;
  const text = ed.getText();
  return { before: text.slice(0, sel[0]), after: text.slice(sel[0]) };
}

export function onHintInput() {
  if (!ed || composing) return;
  if (Date.now() < suppressUntil) return clearHint();
  const ctx = caretContext();
  // The user typed exactly what the ghost suggested: keep the rest visible.
  if (completion && ctx && ctx.before.startsWith(anchorBefore)) {
    const typed = ctx.before.slice(anchorBefore.length);
    if (typed && completion.startsWith(typed)) {
      completion = completion.slice(typed.length);
      anchorBefore = ctx.before;
      if (completion.trim()) {
        render();
        return;
      }
    }
  }
  if (selfInsert) return;
  clearHint();
  if (state.settings.hintsEnabled) schedule();
}

function schedule() {
  clearTimeout(timer);
  timer = window.setTimeout(() => void request(), state.settings.hintDebounceMs);
}

async function request() {
  const ctx = caretContext();
  if (!ctx || !ed || state.disabled || popoverOpen()) return;
  const { before, after } = ctx;
  // Only suggest at the end of a word/line, after some real text.
  if (before.trim().length < 3 || !/\p{L}/u.test(before)) return;
  if (after && !/^\s/.test(after)) return;
  if (/\n\s*$/.test(before) && before.trim().length < 20) return;
  const my = ++seq;
  const res = await send<HintResult>({ type: "hint", before, after, lang: state.settings.writingLang });
  if (my !== seq || !res.ok) return;
  const now = caretContext();
  if (!now || now.before !== before) return; // user kept typing
  let c = res.data.completion;
  if (!c.trim()) return;
  // avoid double spaces
  if (/\s$/.test(before)) c = c.replace(/^\s+/, "");
  completion = c;
  anchorBefore = before;
  render();
}

export function render() {
  if (!ed || !completion) return;
  const caret = ed.caretRect();
  if (!caret) return clearHint();
  const fr = ed.el.getBoundingClientRect();
  const rtl = ed.isRTL();
  let max = (rtl ? caret.left - fr.left : fr.right - caret.left) - 8;
  let at = caret;
  // Not enough room after the caret (end of a line / narrow input): show the hint just below it.
  if (max < 120) {
    // single-line chat box: no room for a hint without covering the text or the box border
    if (fr.height < 60) return clearHint();
    const left = rtl ? Math.min(fr.right, caret.left + 300) : Math.max(fr.left, caret.left - 300);
    at = new DOMRect(left, caret.bottom + 2, 0, caret.height);
    max = rtl ? left - fr.left : fr.right - left;
  }
  showGhost(at, completion, getComputedStyle(ed.el), rtl, Math.max(max, 160));
}

function accept(all: boolean) {
  if (!ed || !completion) return;
  const m = all ? completion : (completion.match(/^\s*\S+/)?.[0] ?? completion);
  const rest = completion.slice(m.length);
  selfInsert = true;
  try {
    ed.insertAtCaret(m);
  } finally {
    selfInsert = false;
  }
  const ctx = caretContext();
  completion = rest.trim() ? rest : "";
  anchorBefore = ctx?.before ?? "";
  if (completion) render();
  else hideGhost();
}

/** Tab = accept a word, Shift+Tab = accept the whole phrase, Esc = dismiss. */
export function hintKeydown(e: KeyboardEvent): boolean {
  if (!completion) return false;
  if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    consume(e);
    accept(e.shiftKey);
    return true;
  }
  if (e.key === "ArrowRight" && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
    consume(e);
    accept(false);
    return true;
  }
  if (e.key === "Escape") {
    consume(e);
    clearHint();
    return true;
  }
  return false;
}

/** Caret moved by click/arrows: the suggestion no longer applies. */
export function onSelectionChange() {
  if (!completion || selfInsert) return;
  const ctx = caretContext();
  if (!ctx || ctx.before !== anchorBefore) clearHint();
}
