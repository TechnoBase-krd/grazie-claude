import type { TranslatePortIn, TranslatePortOut } from "../shared/messages";
import { saveSettings } from "../shared/settings";
import type { Lang } from "../shared/types";
import { hasRTL, type Editable } from "./editable";
import { suppressHints } from "./hints";
import { hoveredElement, messageAt, rightClickedElement } from "./message";
import { consume, copyText, ctrlOnly, setKeyHandler, state } from "./state";
import { chipRect, h, hideChip, hidePopover, placePopover, popoverOpen, setChipOpen, setPopoverCloseHandler, showChip, showPopover, toast, unionRect } from "./ui/overlay";

type Target = Exclude<Lang, "auto">;
const TARGETS: { id: Target; short: string }[] = [
  { id: "en", short: "English" },
  { id: "iq", short: "عراقي" },
  { id: "ckb", short: "کوردی" },
];

/** Stream a translation; returns a cancel function. */
function stream(text: string, target: Target, onDelta: (full: string) => void, onDone: (full: string) => void, onError: (e: string) => void) {
  const port = chrome.runtime.connect({ name: "translate" });
  let full = "";
  let finished = false;
  port.onMessage.addListener((m: TranslatePortOut) => {
    if (m.kind === "delta") {
      full += m.text;
      onDelta(full);
    } else if (m.kind === "done") {
      finished = true;
      onDone(m.text);
      port.disconnect();
    } else {
      finished = true;
      onError(m.error);
      port.disconnect();
    }
  });
  port.onDisconnect.addListener(() => {
    if (!finished) onError(chrome.runtime.lastError?.message ?? "Connection closed");
  });
  port.postMessage({ text, target, source: state.settings.translateSource } satisfies TranslatePortIn);
  return () => {
    finished = true;
    try {
      port.disconnect();
    } catch {
      /* already closed */
    }
  };
}

/** If the source text is already in the target language, pick a sensible other one. */
function smartTarget(text: string): Target {
  const t = state.settings.translateTarget;
  const rtl = hasRTL(text);
  if (!rtl && t === "en") return "iq";
  if (rtl && t !== "en") {
    // Arabic-script source: if it looks Kurdish (Sorani-specific letters) and target is ckb, go to English
    const kurdish = /[ڕڵۆێەپچژگڤ]/.test(text);
    if (kurdish && t === "ckb") return "en";
    if (!kurdish && t === "iq") return "en";
  }
  return t;
}

interface ReplaceTarget {
  ed: Editable;
  start: number;
  end: number;
}

/** Popover with live translation, language tabs, copy / replace. */
export function showTranslatePopover(text: string, anchor: DOMRect, replace: ReplaceTarget | null, initial?: Target) {
  let target: Target = initial ?? smartTarget(text);
  let cancel: (() => void) | null = null;
  let result = "";
  let done = false;

  const out = h("div", { class: "out", dir: "auto" });
  const status = h("span", { class: "muted dots" }, "Translating");
  const tabs = h("div", { class: "row" });
  const actions = h("div", { class: "row" });

  const renderTabs = () => {
    tabs.replaceChildren(
      ...TARGETS.map((t, i) =>
        h(
          "button",
          { class: `btn${t.id === target ? " on" : ""}`, onmousedown: (e) => (e.preventDefault(), run(t.id)) },
          `${i + 1} · ${t.short}`,
        ),
      ),
    );
  };

  const copy = async () => {
    if (!result) return;
    await copyText(result);
    toast("Copied");
  };
  const doReplace = () => {
    if (!replace || !done || !result) return;
    hidePopover();
    suppressHints();
    const r = replace;
    void r.ed.replaceRange(r.start, r.end, result).then(async (ok) => {
      if (ok) return toast("Replaced · Ctrl/Cmd+Z to undo");
      await copyText(result);
      toast("Couldn't edit this box — translation copied, paste it with Ctrl/⌘+V", "error");
    });
  };

  actions.append(
    h("button", { class: "btn", onmousedown: (e) => (e.preventDefault(), void copy()) }, "Copy ", h("kbd", {}, "Ctrl+C")),
    ...(replace ? [h("button", { class: "btn", onmousedown: (e) => (e.preventDefault(), doReplace()) }, "Replace ", h("kbd", {}, "Ctrl+↵"))] : []),
    h("button", { class: "btn ghosty", onmousedown: (e) => (e.preventDefault(), swap()) }, "Swap ", h("kbd", {}, "Ctrl+S")),
    h("button", { class: "btn ghosty", onmousedown: (e) => (e.preventDefault(), hidePopover()) }, "Close ", h("kbd", {}, "Esc")),
  );

  const run = (t: Target) => {
    cancel?.();
    target = t;
    void saveSettings({ translateTarget: t });
    result = "";
    done = false;
    out.textContent = "";
    out.className = "out";
    status.className = "muted dots";
    status.textContent = "Translating";
    renderTabs();
    cancel = stream(
      text,
      t,
      (full) => {
        result = full;
        out.textContent = full;
        placePopover(anchor);
      },
      (full) => {
        result = full;
        done = true;
        out.textContent = full;
        status.className = "muted";
        status.textContent = "Done";
        placePopover(anchor);
      },
      (err) => {
        out.className = "err";
        out.textContent = err;
        status.className = "muted";
        status.textContent = "";
      },
    );
  };

  const swap = () => {
    const i = TARGETS.findIndex((t) => t.id === target);
    run(TARGETS[(i + 1) % TARGETS.length].id);
  };

  showPopover(anchor, [h("div", { class: "label" }, h("span", {}, "Translate"), status), tabs, out, actions]);
  setKeyHandler((e) => {
    if (e.key === "Escape") return consume(e), hidePopover(), true;
    if (!e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2", "3"].includes(e.key)) return consume(e), run(TARGETS[+e.key - 1].id), true;
    if (ctrlOnly(e) && e.code === "KeyC") return consume(e), void copy(), true;
    if (ctrlOnly(e) && e.code === "KeyS") return consume(e), swap(), true;
    if (ctrlOnly(e) && e.key === "Enter") return consume(e), doReplace(), true;
    // any other typing closes the card and lets the key through
    if (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter") hidePopover();
    return false;
  });
  setPopoverCloseHandler(() => {
    cancel?.();
    setKeyHandler(null);
  });
  run(target);
}

/** Translate the whole focused field in place (chat drafts, inputs). */
export function translateFieldInPlace(ed: Editable, target?: Target) {
  const text = ed.getText();
  if (!text.trim()) return toast("Nothing to translate");
  const t = target ?? smartTarget(text);
  const name = TARGETS.find((x) => x.id === t)!.short;
  const preview = h("div", { class: "out", dir: "auto" });
  const fr = ed.el.getBoundingClientRect();
  const anchor = new DOMRect(fr.left, fr.top, fr.width, fr.height);
  const status = h("span", { class: "muted dots" }, `Translating to ${name}`);
  showPopover(anchor, [h("div", { class: "label" }, status, h("span", { class: "muted" }, "Esc to cancel")), preview], { above: true });
  let cancel: () => void = () => {};
  setKeyHandler((e) => (e.key === "Escape" ? (consume(e), hidePopover(), true) : false));
  setPopoverCloseHandler(() => {
    cancel();
    setKeyHandler(null);
  });
  cancel = stream(
    text,
    t,
    (full) => {
      preview.textContent = full;
      placePopover(anchor);
    },
    (full) => {
      setPopoverCloseHandler(() => setKeyHandler(null));
      hidePopover();
      if (ed.getText() !== text) return toast("Text changed while translating — not replaced", "error");
      suppressHints();
      void ed.replaceAll(full).then(async (ok) => {
        if (ok) return toast(`Translated to ${name} · Ctrl/Cmd+Z to undo`);
        await copyText(full);
        toast("Couldn't edit this box — translation copied, paste it with Ctrl/⌘+V", "error");
      });
    },
    (err) => {
      hidePopover();
      toast(err, "error");
    },
  );
}

/** Ctrl+Shift+T: selection → card; else the message under the mouse → card; else the focused field in place. */
export function translateCommand() {
  const ed = state.active;
  // selection inside a field
  if (ed) {
    const sel = ed.getSelection();
    if (sel && sel[1] > sel[0]) {
      const text = ed.getText().slice(sel[0], sel[1]);
      const rects = ed.rectsFor(sel[0], sel[1]);
      const anchor = rects.length ? unionRect(rects) : ed.el.getBoundingClientRect();
      return showTranslatePopover(text, anchor, { ed, start: sel[0], end: sel[1] });
    }
  }
  // selection on the page (incoming chat messages, articles)
  const pageSel = window.getSelection();
  const text = pageSel?.toString().trim();
  if (pageSel && text && pageSel.rangeCount) {
    return showTranslatePopover(text, pageSel.getRangeAt(0).getBoundingClientRect(), null);
  }
  // typing in a box: translate the draft (the easy path for chats)
  if (ed && ed.getSelection() && ed.getText().trim()) return translateFieldInPlace(ed);
  // whole message / post / comment under the mouse — no selection needed
  const msg = messageAt(hoveredElement());
  if (msg) return showTranslatePopover(msg.text, msg.rect, null);
  if (ed) return translateFieldInPlace(ed);
  toast("Hover over a message, select text, or focus a text field to translate");
}

/** Context menu: translate the given selection text to a fixed target. */
export function translateFromMenu(text: string, target: Target) {
  if (!text.trim()) {
    // right-clicked a message without selecting anything: translate the whole message
    const msg = messageAt(rightClickedElement());
    if (msg) return showTranslatePopover(msg.text, msg.rect, null, target);
    const ed = state.active;
    if (ed?.getText().trim()) return translateFieldInPlace(ed, target);
    return toast("Couldn't find a message here — select the text and try again");
  }
  const ed = state.active;
  const sel = ed?.getSelection();
  if (ed && sel && sel[1] > sel[0]) {
    const rects = ed.rectsFor(sel[0], sel[1]);
    return showTranslatePopover(text, rects.length ? unionRect(rects) : ed.el.getBoundingClientRect(), { ed, start: sel[0], end: sel[1] }, target);
  }
  const pageSel = window.getSelection();
  const rect =
    pageSel && pageSel.rangeCount ? pageSel.getRangeAt(0).getBoundingClientRect() : new DOMRect(window.innerWidth / 2 - 150, 80, 300, 0);
  showTranslatePopover(text, rect, null, target);
}


/** Translate icon inside the focused box: click → pick English / عراقي / کوردی → the draft is translated in place. */
export function paintTranslateChip() {
  const ed = state.active;
  if (!ed || state.disabled) return hideChip();
  if (!/\p{L}/u.test(ed.getText())) return hideChip();
  const fr = ed.el.getBoundingClientRect();
  const badge = state.settings.grammarEnabled && fr.width > 120;
  showChip(fr, badge ? 1 : 0, "Translate my text (Ctrl+Shift+T)", () => openLanguageMenu(ed));
}

let menuOpen = false;

/** Small menu above the icon: choose the language; the choice is remembered as the default. */
export function openLanguageMenu(ed: Editable) {
  if (menuOpen && popoverOpen()) return hidePopover();
  const text = ed.getText();
  if (!text.trim()) return;
  const suggested = smartTarget(text);
  const anchor = chipRect() ?? ed.el.getBoundingClientRect();
  const pick = (t: Target) => {
    hidePopover();
    void saveSettings({ translateTarget: t });
    translateFieldInPlace(ed, t);
  };
  showPopover(
    anchor,
    [
      h("div", { class: "label" }, h("span", {}, "Translate my text to"), h("span", { class: "muted" }, "1–3 · Esc")),
      ...TARGETS.map((t, i) =>
        h(
          "button",
          { class: `item lang${t.id === suggested ? " sel" : ""}`, onmousedown: (e) => (e.preventDefault(), pick(t.id)) },
          h("span", { class: "n" }, String(i + 1)),
          t.short,
          t.id === state.settings.translateTarget ? h("span", { class: "check", title: "Default" }, "✓") : null,
        ),
      ),
    ],
    { above: true },
  );
  menuOpen = true;
  setChipOpen(true);
  setKeyHandler((e) => {
    if (e.key === "Escape") return consume(e), hidePopover(), true;
    if (!e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2", "3"].includes(e.key)) return consume(e), pick(TARGETS[+e.key - 1].id), true;
    if (e.key === "Enter") return consume(e), pick(suggested), true;
    if (e.key.length === 1 || e.key === "Backspace") hidePopover();
    return false;
  });
  setPopoverCloseHandler(() => {
    menuOpen = false;
    setChipOpen(false);
    setKeyHandler(null);
  });
}
