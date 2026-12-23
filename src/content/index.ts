import type { ContentCommand } from "../shared/messages";
import { getSettings, onSettingsChanged, saveSettings, siteDisabled, type Settings } from "../shared/settings";
import { adapterFor, editingHost, isEditable } from "./editable";
import { attachGrammar, checkGrammarNow, detachGrammar, fixSelectionText, nextIssue, onGrammarClick, onGrammarInput, paint } from "./grammar";
import { attachHints, clearHint, detachHints, hintKeydown, onHintInput, onSelectionChange, render as renderHint, setComposing } from "./hints";
import { replyCommand } from "./reply";
import { getKeyHandler, state } from "./state";
import { paintTranslateChip, translateCommand, translateFieldInPlace, translateFromMenu } from "./translate";
import { destroyOverlay, hideChip, hidePopover, isOverlayEvent, popoverOpen, toast } from "./ui/overlay";

const host = location.hostname;

function applySettings(s: Settings) {
  state.settings = s;
  const wasDisabled = state.disabled;
  state.disabled = siteDisabled(s, host);
  if (state.disabled) {
    detach();
    destroyOverlay();
  } else if (wasDisabled) {
    focusChanged(document.activeElement);
  } else if (state.active) {
    if (!s.grammarEnabled) detachGrammar();
    else attachGrammar(state.active);
    if (!s.hintsEnabled) clearHint();
  }
}

function detach() {
  detachGrammar();
  detachHints();
  hidePopover();
  hideChip();
  state.active = null;
}

function focusChanged(target: EventTarget | null) {
  if (state.disabled) return;
  const el = editingHost(deepActive(target));
  if (!el || !isEditable(el)) {
    if (state.active) {
      detachHints();
      detachGrammar();
      hideChip();
      state.active = null;
    }
    return;
  }
  if (state.active?.el === el) return;
  const ed = adapterFor(el);
  state.active = ed;
  attachHints(ed);
  if (state.settings.grammarEnabled) attachGrammar(ed);
  paintTranslateChip();
}

/** Follow focus into open shadow roots (many web components). */
function deepActive(t: EventTarget | null): Element | null {
  let el = (t instanceof Element ? t : document.activeElement) as Element | null;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

// ---------- events ----------
document.addEventListener("focusin", (e) => focusChanged(e.composedPath()[0] ?? e.target), true);
document.addEventListener(
  "focusout",
  () => {
    // wait: focus may move into our popover (which keeps focus in the field anyway)
    setTimeout(() => {
      if (!document.hasFocus()) return;
      focusChanged(document.activeElement);
    }, 0);
  },
  true,
);

document.addEventListener(
  "input",
  (e) => {
    if (!state.active || state.disabled) return;
    const el = editingHost(e.composedPath()[0] ?? e.target);
    if (el !== state.active.el) return;
    onHintInput();
    onGrammarInput();
    paintTranslateChip();
  },
  true,
);

document.addEventListener("compositionstart", () => setComposing(true), true);
document.addEventListener("compositionend", () => setComposing(false), true);
document.addEventListener("selectionchange", () => onSelectionChange());

document.addEventListener(
  "mouseup",
  (e) => {
    if (!state.active || isOverlayEvent(e)) return;
    if (!state.active.el.contains(e.target as Node) && e.target !== state.active.el) return;
    setTimeout(onGrammarClick, 0);
  },
  true,
);

document.addEventListener(
  "mousedown",
  (e) => {
    if (popoverOpen() && !isOverlayEvent(e)) hidePopover();
  },
  true,
);

// window + capture runs before page and most other extensions' document-level handlers
window.addEventListener(
  "keydown",
  (e) => {
    if (e.isComposing) return;
    // 0) global shortcuts, in case Chrome didn't register them (Chrome consumes them when it did)
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey) {
      const cmd = ({ KeyT: "translate", KeyR: "reply", KeyG: "grammar", KeyE: "toggle-site" } as const)[e.code as "KeyT"];
      if (cmd) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        runCommand({ type: "cmd", command: cmd });
        return;
      }
    }
    if (state.disabled) return;
    // 1) an open card (grammar / translate / reply) gets first pick
    const kh = getKeyHandler();
    if (kh && popoverOpen() && kh(e)) return;
    if (!state.active) return;
    // 2) ghost-text hint keys
    if (hintKeydown(e)) return;
    // 3) chat mode: Ctrl/Cmd+Enter translates the draft in place (never sends)
    if (state.settings.chatTranslateMode && e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      translateFieldInPlace(state.active, state.settings.translateTarget);
    }
  },
  true,
);

let raf = 0;
const repaint = () => {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (!state.active || state.disabled) return;
    paint();
    renderHint();
    paintTranslateChip();
  });
};
window.addEventListener("scroll", repaint, true);
window.addEventListener("resize", repaint);
new ResizeObserver(repaint).observe(document.documentElement);

// ---------- commands from the background ----------
let lastCmd = { key: "", at: 0 };
function runCommand(msg: ContentCommand) {
  // de-dupe if both Chrome's command and the in-page handler fire
  const key = msg.type === "cmd" ? msg.command : msg.type;
  if (lastCmd.key === key && Date.now() - lastCmd.at < 400) return;
  lastCmd = { key, at: Date.now() };
  handleCommand(msg);
}

chrome.runtime.onMessage.addListener((msg: ContentCommand) => runCommand(msg));

function handleCommand(msg: ContentCommand) {
  if (msg.type === "cmd" && msg.command === "toggle-site") return void toggleSite();
  if (state.disabled) {
    toast("Grazie Claude is off on this site — Ctrl+Shift+E to turn it on");
    return;
  }
  if (msg.type === "cmd") {
    // command may arrive while focus is in a field we haven't attached yet
    if (!state.active) focusChanged(document.activeElement);
    if (msg.command === "translate") translateCommand();
    else if (msg.command === "reply") void replyCommand();
    else if (msg.command === "grammar") {
      if (!state.active) toast("Focus a text field to check grammar");
      else if (!state.settings.grammarEnabled) void checkGrammarNow();
      else nextIssue();
    }
  } else if (msg.type === "ctx-translate") {
    if (!state.active) focusChanged(document.activeElement);
    translateFromMenu(msg.text, msg.target);
  } else if (msg.type === "ctx-grammar") {
    if (!state.active) focusChanged(document.activeElement);
    void fixSelectionText(msg.text);
  }
}

async function toggleSite() {
  const s = await getSettings();
  const off = s.disabledSites.includes(host);
  const disabledSites = off ? s.disabledSites.filter((x) => x !== host) : [...s.disabledSites, host];
  await saveSettings({ disabledSites });
  // applySettings runs via onSettingsChanged; toast after so the overlay exists
  setTimeout(() => toast(off ? `Grazie Claude on for ${host}` : `Grazie Claude off for ${host}`), 50);
}

// ---------- boot ----------
void getSettings().then((s) => {
  applySettings(s);
  focusChanged(document.activeElement);
});
onSettingsChanged(applySettings);
