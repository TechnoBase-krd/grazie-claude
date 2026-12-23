import { DEFAULT_SETTINGS, type Settings } from "../shared/settings";
import type { Editable } from "./editable";

export const state: {
  settings: Settings;
  active: Editable | null;
  disabled: boolean;
} = {
  settings: DEFAULT_SETTINGS,
  active: null,
  disabled: false,
};

/** Popover-specific keyboard handler; return true when the key was consumed. */
type KeyHandler = (e: KeyboardEvent) => boolean;
let keyHandler: KeyHandler | null = null;
export const setKeyHandler = (fn: KeyHandler | null) => (keyHandler = fn);
export const getKeyHandler = () => keyHandler;

/** Card shortcuts use the Control key (on Mac too), never Alt/Option. */
export const ctrlOnly = (e: KeyboardEvent) => e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;

export function consume(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}
