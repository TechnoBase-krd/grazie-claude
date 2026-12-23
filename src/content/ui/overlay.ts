/** Shadow-DOM overlay: the page's CSS can't touch it and ours can't leak out. */

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; }
.ul { position: fixed; pointer-events: none; border-bottom: 2px solid #e5484d; background: rgba(229,72,77,.12); border-radius: 2px; }
.ul.grammar { border-color: #e5484d; }
.ul.punctuation { border-color: #f5a524; background: rgba(245,165,36,.12); }
.ul.style { border-color: #6e56cf; background: rgba(110,86,207,.10); }
.ul.active { background: rgba(229,72,77,.28); }
.ghost { position: fixed; pointer-events: none; color: #9aa0b4; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.ghost kbd { font: 600 10px/1 system-ui, sans-serif; color: #5a67f2; border: 1px solid #b9c0fb; border-radius: 4px; padding: 2px 4px; margin-inline-start: 6px; background: #fff; vertical-align: middle; }
.pop { position: fixed; pointer-events: auto; min-width: 220px; max-width: 420px; background: #fff; color: #1c2024;
  border-radius: 12px; box-shadow: 0 8px 28px rgba(16,24,40,.18), 0 0 0 1px rgba(16,24,40,.06);
  font: 14px/1.45 Inter, system-ui, -apple-system, "Segoe UI", "Noto Sans Arabic", Tahoma, sans-serif; padding: 8px; animation: in .12s ease-out; }
@keyframes in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.pop .label { color: #8b93a7; font-size: 12px; padding: 4px 8px 2px; display: flex; align-items: center; gap: 6px; justify-content: space-between; }
.pop .item { display: block; width: 100%; text-align: start; border: 0; background: transparent; padding: 8px; border-radius: 8px; cursor: pointer; font: inherit; color: #3e4ccf; }
.pop .item:hover, .pop .item.sel { background: #eef0ff; }
.pop .item .n { display: inline-block; min-width: 18px; color: #8b93a7; font-size: 12px; }
.pop .orig { text-decoration: line-through; color: #b4535a; margin-inline-end: 6px; }
.pop .row { display: flex; gap: 6px; padding: 6px 4px 2px; flex-wrap: wrap; }
.pop .btn { border: 1px solid #d6dafc; background: #fff; color: #3e4ccf; border-radius: 8px; padding: 5px 10px; font: 600 12px/1.2 system-ui, sans-serif; cursor: pointer; }
.pop .btn:hover { background: #eef0ff; }
.pop .btn.on { background: #4b5bf5; color: #fff; border-color: #4b5bf5; }
.pop .btn.ghosty { border-color: transparent; color: #6b7280; }
.pop .out { padding: 8px; white-space: pre-wrap; max-height: 260px; overflow: auto; font-size: 15px; unicode-bidi: plaintext; }
.pop .muted { color: #8b93a7; font-size: 12px; }
.pop .err { color: #c0353d; padding: 8px; }
.pop kbd { font: 600 10px/1 system-ui, sans-serif; color: #6b7280; border: 1px solid #e3e5ea; border-bottom-width: 2px; border-radius: 4px; padding: 1px 4px; }
.pop .dots::after { content: "…"; animation: blink 1s infinite; }
@keyframes blink { 50% { opacity: .2; } }
.toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); pointer-events: none; background: #1c2024; color: #fff;
  padding: 8px 14px; border-radius: 10px; font: 13px/1.4 system-ui, sans-serif; box-shadow: 0 6px 20px rgba(0,0,0,.25); animation: in .15s ease-out; }
.toast.error { background: #c0353d; }
.badge { position: fixed; pointer-events: auto; width: 22px; height: 22px; border-radius: 50%; background: #4b5bf5; color: #fff;
  font: 700 11px/22px system-ui, sans-serif; text-align: center; cursor: pointer; box-shadow: 0 2px 8px rgba(75,91,245,.4); }
.chip { position: fixed; pointer-events: auto; width: 22px; height: 22px; border-radius: 50%; background: #fff; color: #4b5bf5;
  border: 1px solid #c9cefb; display: grid; place-items: center; cursor: pointer; opacity: .9;
  box-shadow: 0 2px 6px rgba(75,91,245,.18); transition: opacity .12s, background .12s; }
.chip:hover, .chip.open { opacity: 1; background: #4b5bf5; color: #fff; border-color: #4b5bf5; }
.chip svg { width: 14px; height: 14px; display: block; }
.pop .lang { display: flex; align-items: center; gap: 8px; }
.pop .lang .check { margin-inline-start: auto; color: #30a46c; font-weight: 700; }
.badge.ok { background: #30a46c; }
.badge.busy { background: #8b93a7; }
`;

let host: HTMLElement | null = null;
let shadow: ShadowRoot | null = null;
let layer: HTMLDivElement;
let ulLayer: HTMLDivElement;
let ghostEl: HTMLDivElement | null = null;
let popEl: HTMLDivElement | null = null;
let badgeEl: HTMLDivElement | null = null;
let chipEl: HTMLDivElement | null = null;
let onChipClick: (() => void) | null = null;

export function ensureOverlay(): ShadowRoot {
  if (shadow && host?.isConnected) return shadow;
  host = document.createElement("grazie-claude-overlay");
  host.style.cssText = "all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483646;";
  shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = CSS;
  layer = document.createElement("div");
  layer.className = "layer";
  ulLayer = document.createElement("div");
  layer.appendChild(ulLayer);
  shadow.append(style, layer);
  document.documentElement.appendChild(host);
  return shadow;
}

export function isOverlayEvent(e: Event): boolean {
  return !!host && e.composedPath().includes(host);
}

export function destroyOverlay() {
  host?.remove();
  host = null;
  shadow = null;
  ghostEl = popEl = badgeEl = chipEl = null;
}

// ---------- tiny DOM helper ----------
type Attrs = Record<string, string | ((e: MouseEvent) => void) | undefined>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | false)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v as EventListener);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v);
  }
  for (const k of kids) if (k !== null && k !== false) el.append(k);
  return el;
}

// ---------- underlines ----------
export function setUnderlines(items: { rect: DOMRect; kind: string; active?: boolean }[]) {
  ensureOverlay();
  ulLayer.replaceChildren(
    ...items.map(({ rect, kind, active }) => {
      const d = document.createElement("div");
      d.className = `ul ${kind}${active ? " active" : ""}`;
      d.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
      return d;
    }),
  );
}

// ---------- ghost text ----------
export function showGhost(caret: DOMRect, text: string, font: CSSStyleDeclaration, rtl: boolean, maxWidth: number) {
  ensureOverlay();
  if (!ghostEl) {
    ghostEl = document.createElement("div");
    ghostEl.className = "ghost";
    layer.appendChild(ghostEl);
  }
  ghostEl.replaceChildren(text, h("kbd", {}, "Tab"));
  ghostEl.style.font = font.font;
  ghostEl.style.letterSpacing = font.letterSpacing;
  ghostEl.style.lineHeight = `${caret.height}px`;
  ghostEl.style.top = `${caret.top}px`;
  ghostEl.style.height = `${caret.height}px`;
  ghostEl.style.maxWidth = `${Math.max(80, maxWidth)}px`;
  ghostEl.style.direction = rtl ? "rtl" : "ltr";
  if (rtl) {
    ghostEl.style.left = "";
    ghostEl.style.right = `${window.innerWidth - caret.left}px`;
  } else {
    ghostEl.style.right = "";
    ghostEl.style.left = `${caret.left}px`;
  }
}

export function hideGhost() {
  ghostEl?.remove();
  ghostEl = null;
}

// ---------- popover ----------
let preferAbove = false;
export function showPopover(anchor: DOMRect, content: Node[], opts: { rtl?: boolean; above?: boolean } = {}): HTMLDivElement {
  ensureOverlay();
  hidePopover();
  popEl = h("div", { class: "pop", dir: opts.rtl ? "rtl" : "auto" }) as HTMLDivElement;
  popEl.append(...content);
  preferAbove = !!opts.above;
  layer.appendChild(popEl);
  placePopover(anchor);
  return popEl;
}

export function placePopover(anchor: DOMRect) {
  if (!popEl) return;
  const pw = popEl.offsetWidth;
  const ph = popEl.offsetHeight;
  const left = Math.min(Math.max(8, anchor.left), window.innerWidth - pw - 8);
  const above = anchor.top - ph - 6;
  const below = anchor.bottom + 6;
  let top: number;
  if (preferAbove) top = above >= 8 ? above : below;
  else top = below + ph <= window.innerHeight - 8 ? below : Math.max(8, above);
  popEl.style.left = `${left}px`;
  popEl.style.top = `${top}px`;
}

export function popoverOpen() {
  return !!popEl;
}

let onPopoverClose: (() => void) | null = null;
export function setPopoverCloseHandler(fn: (() => void) | null) {
  onPopoverClose = fn;
}

export function hidePopover() {
  if (popEl) {
    popEl.remove();
    popEl = null;
    const fn = onPopoverClose;
    onPopoverClose = null;
    fn?.();
  }
}

// ---------- icon placement ----------
/**
 * Where icon number `slot` (0 = rightmost) goes. Small boxes (chat inputs like Messenger,
 * WhatsApp, Telegram) get the icons just ABOVE the box so they never cover the text;
 * big text areas keep them inside the bottom-right corner.
 */
export function iconSlot(fieldRect: DOMRect, slot: number): { left: number; top: number } {
  const size = 22;
  const gap = 4;
  const compact = fieldRect.height < 120; // chat boxes stay compact even when they grow to a few lines
  const right = Math.min(fieldRect.right, window.innerWidth - 4) - (compact ? 2 : 6);
  const left = right - (slot + 1) * size - slot * gap;
  let top = compact ? fieldRect.top - size - 4 : fieldRect.bottom - size - 6;
  if (compact && top < 4) top = fieldRect.bottom + 4; // no room above: go below
  top = Math.min(top, window.innerHeight - size - 4);
  return { left: Math.max(4, left), top: Math.max(4, top) };
}

// ---------- status badge ----------
export function showBadge(fieldRect: DOMRect, count: number, busy: boolean, onClick: () => void) {
  ensureOverlay();
  if (!badgeEl) {
    badgeEl = document.createElement("div");
    badgeEl.className = "badge";
    badgeEl.title = "Grazie Claude — Ctrl+Shift+G to jump to the next issue";
    badgeEl.addEventListener("mousedown", (e) => {
      e.preventDefault(); // keep focus in the field
      onBadgeClick?.();
    });
    layer.appendChild(badgeEl);
  }
  onBadgeClick = onClick;
  badgeEl.className = `badge${busy ? " busy" : count === 0 ? " ok" : ""}`;
  badgeEl.textContent = busy ? "…" : count === 0 ? "✓" : String(count);
  const { left, top } = iconSlot(fieldRect, 0);
  badgeEl.style.left = `${left}px`;
  badgeEl.style.top = `${top}px`;
}
let onBadgeClick: (() => void) | null = null;

export function hideBadge() {
  badgeEl?.remove();
  badgeEl = null;
}

// ---------- translate icon (next to the badge) ----------
const TRANSLATE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 5h9M8.5 3v2M6 5c.6 3.4 3 6.3 6 7.6"/><path d="M11 5c-.6 3.6-3.1 6.6-6.5 8"/>' +
  '<path d="M13 21l4-9 4 9M14.4 18h5.2"/></svg>';

export function showChip(fieldRect: DOMRect, slot: number, title: string, onClick: () => void) {
  ensureOverlay();
  if (!chipEl) {
    chipEl = document.createElement("div");
    chipEl.className = "chip";
    chipEl.innerHTML = TRANSLATE_ICON; // static markup inside our closed shadow root
    chipEl.addEventListener("mousedown", (e) => {
      e.preventDefault(); // keep focus and caret in the field
      e.stopPropagation();
      onChipClick?.();
    });
    layer.appendChild(chipEl);
  }
  onChipClick = onClick;
  chipEl.title = title;
  const { left, top } = iconSlot(fieldRect, slot);
  chipEl.style.left = `${left}px`;
  chipEl.style.top = `${top}px`;
}

export function chipRect(): DOMRect | null {
  return chipEl?.getBoundingClientRect() ?? null;
}

export function setChipOpen(open: boolean) {
  chipEl?.classList.toggle("open", open);
}

export function hideChip() {
  chipEl?.remove();
  chipEl = null;
}

// ---------- toast ----------
let toastTimer = 0;
export function toast(msg: string, kind: "info" | "error" = "info", ms = 2600) {
  ensureOverlay();
  shadow!.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div", { class: `toast ${kind}`, dir: "auto" }, msg);
  layer.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.remove(), ms);
}

export function unionRect(rects: DOMRect[]): DOMRect {
  const l = Math.min(...rects.map((r) => r.left));
  const t = Math.min(...rects.map((r) => r.top));
  const r = Math.max(...rects.map((x) => x.right));
  const b = Math.max(...rects.map((x) => x.bottom));
  return new DOMRect(l, t, r - l, b - t);
}
