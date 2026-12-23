/**
 * A single adapter over <textarea>, <input> and contenteditable so the features
 * can work with plain-text offsets. All rects are viewport (client) coordinates.
 */
export interface Editable {
  el: HTMLElement;
  getText(): string;
  /** [start, end] of the selection in text offsets, or null if focus is elsewhere. */
  getSelection(): [number, number] | null;
  /** Resolves true when the field really contains the new text (chat editors update asynchronously). */
  replaceRange(start: number, end: number, text: string): Promise<boolean>;
  replaceAll(text: string): Promise<boolean>;
  insertAtCaret(text: string): void;
  rectsFor(start: number, end: number): DOMRect[];
  caretRect(): DOMRect | null;
  isRTL(): boolean;
}

const TEXT_INPUT_TYPES = new Set(["text", "search", ""]);

export function isEditable(node: EventTarget | null): node is HTMLElement {
  if (!(node instanceof HTMLElement)) return false;
  if (node instanceof HTMLTextAreaElement) return !node.readOnly && !node.disabled;
  if (node instanceof HTMLInputElement) {
    if (node.readOnly || node.disabled) return false;
    if (!TEXT_INPUT_TYPES.has(node.type)) return false;
    const ac = (node.autocomplete || "").toLowerCase();
    if (ac.startsWith("cc-") || ac.includes("password") || ac === "one-time-code") return false;
    return true;
  }
  return node.isContentEditable;
}

/** For contenteditable, events fire on inner nodes; climb to the editing host. */
export function editingHost(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) return isEditable(node) ? node : null;
  if (!node.isContentEditable) return null;
  let host: HTMLElement = node;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

export function adapterFor(el: HTMLElement): Editable {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return new FieldAdapter(el);
  return new RichAdapter(el);
}

const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
export const hasRTL = (s: string) => RTL_RE.test(s);

// ---------------------------------------------------------------------------
// <textarea> / <input>
// ---------------------------------------------------------------------------
const MIRROR_PROPS = [
  "boxSizing", "width", "height", "overflowX", "overflowY",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "borderStyle",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "fontStyle", "fontVariant", "fontWeight", "fontStretch", "fontSize", "fontSizeAdjust", "lineHeight", "fontFamily",
  "textAlign", "textTransform", "textIndent", "textDecoration", "letterSpacing", "wordSpacing", "tabSize", "direction",
] as const;

class FieldAdapter implements Editable {
  constructor(public el: HTMLTextAreaElement | HTMLInputElement) {}

  getText() {
    return this.el.value;
  }

  getSelection(): [number, number] | null {
    if (document.activeElement !== this.el) return null;
    return [this.el.selectionStart ?? 0, this.el.selectionEnd ?? 0];
  }

  async replaceRange(start: number, end: number, text: string): Promise<boolean> {
    this.el.focus();
    this.el.setSelectionRange(start, end);
    // execCommand keeps undo history and fires the input events frameworks listen to.
    if (!document.execCommand("insertText", false, text)) {
      this.el.setRangeText(text, start, end, "end");
      this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    return true;
  }

  replaceAll(text: string) {
    return this.replaceRange(0, this.el.value.length, text);
  }

  insertAtCaret(text: string) {
    const s = this.getSelection() ?? [this.el.value.length, this.el.value.length];
    void this.replaceRange(s[0], s[1], text);
  }

  private measure<T>(fn: (mirror: HTMLDivElement, span: HTMLSpanElement) => T, start: number, end: number, zeroWidth = false): T {
    const el = this.el;
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const m = document.createElement("div");
    const st = m.style;
    for (const p of MIRROR_PROPS) (st as unknown as Record<string, string>)[p] = cs[p] as string;
    const isInput = el instanceof HTMLInputElement;
    st.position = "fixed";
    st.left = `${rect.left}px`;
    st.top = `${rect.top}px`;
    st.visibility = "hidden";
    st.pointerEvents = "none";
    st.whiteSpace = isInput ? "pre" : "pre-wrap";
    st.overflowWrap = isInput ? "normal" : "break-word";
    st.overflow = "hidden";
    st.zIndex = "-1";
    const v = el.value;
    m.appendChild(document.createTextNode(v.slice(0, start)));
    const span = document.createElement("span");
    span.textContent = zeroWidth ? "\u200b" : v.slice(start, end) || "\u200b";
    m.appendChild(span);
    m.appendChild(document.createTextNode(v.slice(end) || " "));
    document.documentElement.appendChild(m);
    // emulate the field's scroll
    m.scrollTop = el.scrollTop;
    m.scrollLeft = el.scrollLeft;
    try {
      return fn(m, span);
    } finally {
      m.remove();
    }
  }

  rectsFor(start: number, end: number): DOMRect[] {
    const box = this.el.getBoundingClientRect();
    return this.measure(
      (_m, span) =>
        Array.from(span.getClientRects()).filter(
          (r) => r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right,
        ),
      start,
      end,
    );
  }

  caretRect(): DOMRect | null {
    const sel = this.getSelection();
    if (!sel) return null;
    return this.measure((_m, span) => span.getClientRects()[0] ?? null, sel[1], sel[1], true);
  }

  isRTL() {
    return getComputedStyle(this.el).direction === "rtl" || hasRTL(this.el.value.slice(0, 200));
  }
}

// ---------------------------------------------------------------------------
// contenteditable (incl. Lexical / Draft.js chat editors)
// ---------------------------------------------------------------------------
interface Seg {
  node: Text | null; // null = virtual newline
  start: number;
  len: number;
}

const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TR|SECTION|ARTICLE)$/;

class RichAdapter implements Editable {
  constructor(public el: HTMLElement) {}

  private segments(): { segs: Seg[]; text: string } {
    const segs: Seg[] = [];
    let text = "";
    const push = (node: Text | null, s: string) => {
      segs.push({ node, start: text.length, len: s.length });
      text += s;
    };
    const walk = (n: Node) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === Node.TEXT_NODE) {
          const t = c as Text;
          if (t.data) push(t, t.data);
        } else if (c instanceof HTMLElement) {
          if (c.tagName === "BR") {
            push(null, "\n");
            continue;
          }
          if (c.getAttribute("contenteditable") === "false") continue;
          const block = BLOCK.test(c.tagName);
          if (block && text && !text.endsWith("\n")) push(null, "\n");
          walk(c);
        }
      }
    };
    walk(this.el);
    return { segs, text };
  }

  getText() {
    return this.segments().text;
  }

  private offsetOf(node: Node, offset: number, segs: Seg[], total: number): number {
    if (node.nodeType === Node.TEXT_NODE) {
      const s = segs.find((x) => x.node === node);
      if (s) return s.start + Math.min(offset, s.len);
    }
    // element container: find first text segment at/after child[offset]
    const range = document.createRange();
    range.setStart(node, offset);
    for (const s of segs) {
      if (!s.node) continue;
      const cmp = range.comparePoint(s.node, 0);
      if (cmp >= 0) return s.start;
    }
    return total;
  }

  private pointAt(offset: number, segs: Seg[]): [Node, number] {
    for (const s of segs) {
      if (s.node && offset <= s.start + s.len && offset >= s.start) return [s.node, offset - s.start];
    }
    // inside a virtual newline or past the end: next text node start, or end of element
    const next = segs.find((s) => s.node && s.start >= offset);
    if (next?.node) return [next.node, 0];
    return [this.el, this.el.childNodes.length];
  }

  private rangeFor(start: number, end: number): Range {
    const { segs } = this.segments();
    const r = document.createRange();
    const [sn, so] = this.pointAt(start, segs);
    const [en, eo] = this.pointAt(end, segs);
    r.setStart(sn, so);
    r.setEnd(en, eo);
    return r;
  }

  getSelection(): [number, number] | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!this.el.contains(r.startContainer)) return null;
    const { segs, text } = this.segments();
    const a = this.offsetOf(r.startContainer, r.startOffset, segs, text.length);
    const b = this.offsetOf(r.endContainer, r.endOffset, segs, text.length);
    return [Math.min(a, b), Math.max(a, b)];
  }

  /**
   * Chat editors (Lexical in Messenger/WhatsApp, Draft.js, ProseMirror, Slate) keep their own model of the
   * text and selection and sync it asynchronously, so: focus → wait → select → wait → paste → wait → verify.
   * A synthetic paste is the one input those editors all handle correctly, including line breaks.
   */
  private async replaceWith(selectFn: () => void, text: string, expected: string): Promise<boolean> {
    this.el.focus();
    await nextFrame();
    selectFn();
    await nextFrame();
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    const handled = !this.el.dispatchEvent(ev); // editor called preventDefault → it inserted the text itself
    if (!handled) document.execCommand("insertText", false, text); // plain contenteditable
    await nextFrame();
    await nextFrame();
    if (same(this.getText(), expected)) return true;
    // Retry once with the browser's own text insertion.
    this.el.focus();
    selectFn();
    await nextFrame();
    document.execCommand("insertText", false, text);
    await nextFrame();
    await nextFrame();
    return same(this.getText(), expected);
  }

  replaceRange(start: number, end: number, text: string): Promise<boolean> {
    const before = this.getText();
    const expected = before.slice(0, start) + text + before.slice(end);
    return this.replaceWith(() => {
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(this.rangeFor(start, end));
    }, text, expected);
  }

  replaceAll(text: string): Promise<boolean> {
    return this.replaceWith(() => window.getSelection()!.selectAllChildren(this.el), text, text);
  }

  insertAtCaret(text: string) {
    // single-line hint text at the caret: native insertText is synchronous and safe here
    this.el.focus();
    document.execCommand("insertText", false, text);
  }

  rectsFor(start: number, end: number): DOMRect[] {
    return Array.from(this.rangeFor(start, end).getClientRects()).filter((r) => r.width > 0);
  }

  caretRect(): DOMRect | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.el.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0).cloneRange();
    r.collapse(false);
    const rect = r.getClientRects()[0];
    if (rect && (rect.height > 0 || rect.left > 0)) return rect;
    // empty line: fall back to the container element's box
    const c = r.startContainer instanceof HTMLElement ? r.startContainer : r.startContainer.parentElement;
    const b = (c ?? this.el).getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(c ?? this.el).lineHeight) || b.height;
    return new DOMRect(this.isRTL() ? b.right : b.left, b.top, 0, Math.min(lh, b.height || lh));
  }

  isRTL() {
    return getComputedStyle(this.el).direction === "rtl" || hasRTL(this.getText().slice(0, 200));
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Compare ignoring whitespace/line-break differences (editors normalize them). */
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
