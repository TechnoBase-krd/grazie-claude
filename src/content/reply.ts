import { send, type ReplyResult } from "../shared/messages";
import type { Editable } from "./editable";
import { consume, copyText, ctrlOnly, setKeyHandler, state } from "./state";
import { h, hidePopover, placePopover, setPopoverCloseHandler, showPopover, toast } from "./ui/overlay";

/** Selectors for message lists in common web chat apps (best effort; falls back to a DOM walk). */
const CHAT_CONTAINERS = [
  '[role="log"]', // Slack, Teams, many chats
  '[data-testid="conversation-panel-messages"]', // WhatsApp Web
  '#main [role="application"]', // WhatsApp Web (older)
  '[aria-label^="Messages in conversation"]', // Messenger
  '[role="main"] [role="grid"]', // Messenger / Instagram
  ".messages-container, .bubbles, .MessageList", // Telegram Web
  '[data-qa="message_pane"]',
];

function visibleText(el: Element): string {
  return ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

export function gatherConversation(field: HTMLElement | null): string {
  const sel = window.getSelection()?.toString().trim();
  if (sel && sel.length > 2) return sel;
  for (const q of CHAT_CONTAINERS) {
    const el = document.querySelector(q);
    if (el && !el.contains(field)) {
      const t = visibleText(el);
      if (t.length > 20) return t.slice(-5000);
    }
  }
  // Walk up from the input until an ancestor holds a meaningful amount of other text.
  let node: HTMLElement | null = field?.parentElement ?? null;
  const own = field ? visibleText(field).length : 0;
  while (node && node !== document.body) {
    const t = visibleText(node);
    if (t.length - own > 300) return t.slice(-5000);
    node = node.parentElement;
  }
  // Email/forum pages: use the main content
  const main = document.querySelector("main, article, [role='main']") ?? document.body;
  return visibleText(main).slice(-5000);
}

export async function replyCommand() {
  const ed: Editable | null = state.active;
  if (!ed) return toast("Click into the message box first, then press Ctrl+Shift+R");
  const conversation = gatherConversation(ed.el);
  if (!conversation) return toast("Couldn't find a conversation — select the messages and try again");
  const draft = ed.getText();
  const fr = ed.el.getBoundingClientRect();
  const anchor = new DOMRect(fr.left, fr.top, Math.min(fr.width, 420), fr.height);
  const list = h("div", {}, h("div", { class: "out muted dots" }, "Thinking of replies"));
  showPopover(anchor, [h("div", { class: "label" }, h("span", {}, "Reply suggestions"), h("span", { class: "muted" }, "1–3 insert · Ctrl+C copy · Esc")), list], { above: true });
  placePopover(anchor);
  let alive = true;
  setKeyHandler((e) => (e.key === "Escape" ? (consume(e), hidePopover(), true) : false));
  setPopoverCloseHandler(() => {
    alive = false;
    setKeyHandler(null);
  });

  const res = await send<ReplyResult>({ type: "reply", conversation, draft });
  if (!alive) return;
  if (!res.ok) {
    list.replaceChildren(h("div", { class: "err" }, res.error));
    return;
  }
  const suggestions = res.data.suggestions;
  let sel = 0;
  const insert = (i: number) => {
    const s = suggestions[i];
    if (!s) return;
    hidePopover();
    void ed.replaceAll(s).then(async (ok) => {
      if (ok) return toast("Inserted — edit or press Enter to send");
      await copyText(s);
      toast("Couldn't edit this box — reply copied, paste it with Ctrl/⌘+V", "error");
    });
  };
  const render = () =>
    list.replaceChildren(
      ...suggestions.map((s, i) =>
        h(
          "button",
          { class: `item${i === sel ? " sel" : ""}`, dir: "auto", onmousedown: (e) => (e.preventDefault(), insert(i)) },
          h("span", { class: "n" }, `${i + 1}`),
          s,
        ),
      ),
    );
  render();
  placePopover(anchor);
  setKeyHandler((e) => {
    if (e.key === "Escape") return consume(e), hidePopover(), true;
    if (!e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key) && +e.key <= suggestions.length)
      return consume(e), insert(+e.key - 1), true;
    if (e.key === "ArrowDown") return consume(e), (sel = (sel + 1) % suggestions.length), render(), true;
    if (e.key === "ArrowUp") return consume(e), (sel = (sel - 1 + suggestions.length) % suggestions.length), render(), true;
    if (e.key === "Enter" && !e.shiftKey) return consume(e), insert(sel), true;
    if (ctrlOnly(e) && e.code === "KeyC") return consume(e), void copyText(suggestions[sel]).then(() => toast("Copied")), true;
    if (e.key.length === 1 || e.key === "Backspace") hidePopover();
    return false;
  });
}
