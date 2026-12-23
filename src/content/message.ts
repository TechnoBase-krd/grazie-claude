/**
 * Finds the whole message (chat bubble, post, comment, paragraph) under the pointer,
 * so it can be translated without selecting it first.
 */
import { isOverlayEvent } from "./ui/overlay";

let hovered: Element | null = null;
let rightClicked: Element | null = null;

document.addEventListener(
  "mouseover",
  (e) => {
    if (!isOverlayEvent(e)) hovered = e.target as Element;
  },
  { capture: true, passive: true },
);
document.addEventListener("mouseleave", () => (hovered = null));
document.addEventListener(
  "contextmenu",
  (e) => {
    if (!isOverlayEvent(e)) rightClicked = e.target as Element;
  },
  true,
);

export const hoveredElement = () => (hovered?.isConnected ? hovered : null);
export const rightClickedElement = () => (rightClicked?.isConnected ? rightClicked : null);

const MAX = 4000;
const textOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? "").trim();
const isEditableEl = (el: Element) => (el as HTMLElement).isContentEditable || el.matches("input, textarea");

/** Post bodies on common sites (Facebook, X/Twitter, Reddit, LinkedIn, Telegram, WhatsApp). */
const BODY_SELECTORS = [
  '[data-ad-preview="message"]',
  '[data-ad-comet-preview="message"]',
  '[data-testid="tweetText"]',
  '[data-testid="post-content"]',
  ".feed-shared-update-v2__description",
  ".text-content",
  ".copyable-text",
].join(",");

/** Containers that hold exactly one message/post/comment. */
const UNIT = '[role="row"], [role="article"], [role="listitem"], article, li, blockquote, [data-testid="msg-container"]';

export function messageAt(start: Element | null): { text: string; rect: DOMRect } | null {
  if (!start || isEditableEl(start) || start.closest("[contenteditable=true], textarea, input")) return null;
  const unit = start.closest(UNIT);

  // 1) a known post/comment body around or inside the unit
  const body = start.closest(BODY_SELECTORS) ?? unit?.querySelector(BODY_SELECTORS);
  if (body && textOf(body)) return pack(body);

  // 2) the outermost dir="auto" text block inside the unit (Facebook/Messenger/WhatsApp message text)
  let best: Element | null = null;
  for (let el: Element | null = start; el && el !== unit?.parentElement && el !== document.body; el = el.parentElement) {
    if (el.getAttribute("dir") === "auto" && textOf(el) && textOf(el).length <= MAX) best = el;
  }
  if (best) return pack(best);

  // 3) generic: grow from the hovered node to the nearest text block of reasonable size
  let el: Element | null = start;
  while (el && el !== document.body) {
    const t = textOf(el);
    const display = getComputedStyle(el).display;
    if (t.length >= 2 && display !== "inline" && display !== "contents") {
      if (t.length > 1500 || el === document.querySelector("[role=main]")) return null;
      return pack(el);
    }
    if (el === unit) break;
    el = el.parentElement;
  }
  return null;
}

function pack(el: Element) {
  const text = textOf(el).slice(0, MAX);
  return text ? { text, rect: el.getBoundingClientRect() } : null;
}
