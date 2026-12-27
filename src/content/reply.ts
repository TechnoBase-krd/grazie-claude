import { send, type ReplyResult } from "../shared/messages";
import { adapterFor, editingHost, isEditable, type Editable } from "./editable";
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

function isVisible(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 40 && r.height > 10 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

/** The message box to reply in: the tracked one, the focused one, or the chat composer on screen. */
export function findReplyBox(): Editable | null {
  if (state.active?.el.isConnected) return state.active;
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  const focused = editingHost(el);
  if (focused && isEditable(focused)) return adapterFor(focused);
  const candidates = [
    ...document.querySelectorAll<HTMLElement>('[contenteditable="true"][role="textbox"], [contenteditable="true"], textarea'),
  ].filter((c) => isEditable(c) && isVisible(c));
  if (!candidates.length) return null;
  // Prefer boxes labelled as message composers, then the lowest one on screen (chat boxes sit at the bottom).
  const score = (c: HTMLElement) =>
    (/message|reply|رسالة|نامە|chat|write|type/i.test(`${c.getAttribute("aria-label") ?? ""} ${c.getAttribute("aria-placeholder") ?? ""} ${c.getAttribute("placeholder") ?? ""}`) ? 10000 : 0) +
    c.getBoundingClientRect().bottom;
  const best = candidates.sort((a, b) => score(b) - score(a))[0];
  return adapterFor(best);
}

export function gatherConversation(field: HTMLElement | null): string {
  const sel = window.getSelection()?.toString().trim();
  if (sel && sel.length > 1) return sel;
  // 1) Nearest chat around the box: walk up until an ancestor is tall enough to hold the message list
  //    and has some text besides the draft (works for small chat popups like Messenger's).
  const own = field ? visibleText(field).length : 0;
  let node: HTMLElement | null = field?.parentElement ?? null;
  while (node && node !== document.body) {
    const t = visibleText(node);
    if (node.getBoundingClientRect().height >= 200 && t.length - own >= 12) return t.slice(-5000);
    node = node.parentElement;
  }
  // 2) Known chat containers on the page
  for (const q of CHAT_CONTAINERS) {
    const el = document.querySelector(q);
    if (el && !el.contains(field)) {
      const t = visibleText(el);
      if (t.length > 20) return t.slice(-5000);
    }
  }
  // 3) Email/forum pages: use the main content
  const main = document.querySelector("main, article, [role='main']") ?? document.body;
  return visibleText(main).slice(-5000);
}

export async function replyCommand() {
  const ed: Editable | null = findReplyBox();
  const conversation = gatherConversation(ed?.el ?? null);
  if (!conversation) return toast("Couldn't find a conversation — select the messages and try again");
  const draft = ed?.getText() ?? "";
  const fr = ed ? ed.el.getBoundingClientRect() : new DOMRect(innerWidth / 2 - 210, innerHeight - 80, 420, 40);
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
    if (!ed) return void copyText(s).then(() => toast("No message box found — reply copied, paste it with Ctrl/⌘+V"));
    ed.el.focus();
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
