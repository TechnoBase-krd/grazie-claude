import type { ContentCommand, Request, Response, TranslatePortIn, TranslatePortOut } from "../shared/messages";
import type { Lang } from "../shared/types";
import {
  cancelHint,
  checkGrammar,
  completeHint,
  friendlyError,
  listModels,
  suggestReplies,
  testConnection,
  translateOnce,
  translateStream,
} from "./claude";

async function handle(req: Request): Promise<unknown> {
  switch (req.type) {
    case "grammar":
      return { issues: await checkGrammar(req.text, req.lang) };
    case "hint":
      return { completion: await completeHint(req.before, req.after, req.lang) };
    case "cancel-hint":
      cancelHint();
      return {};
    case "reply":
      return { suggestions: await suggestReplies(req.conversation, req.draft) };
    case "translate-once":
      return { text: await translateOnce(req.text, req.source, req.target) };
    case "test-connection":
      return { message: await testConnection() };
    case "list-models":
      return { models: await listModels() };
    case "last-usage": {
      const { lastUsage } = await chrome.storage.session.get("lastUsage");
      return { usage: lastUsage ?? null };
    }
  }
}

chrome.runtime.onMessage.addListener((req: Request, sender, sendResponse) => {
  // Only accept messages from our own extension contexts / content scripts.
  if (sender.id !== chrome.runtime.id) return false;
  handle(req).then(
    (data) => sendResponse({ ok: true, data } satisfies Response<unknown>),
    (e) => {
      const err = friendlyError(e);
      sendResponse({ ok: false, error: err.message, code: err.code } satisfies Response<unknown>);
    },
  );
  return true; // async response
});

// Streaming translation over a port.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "translate" || port.sender?.id !== chrome.runtime.id) return;
  const ac = new AbortController();
  port.onDisconnect.addListener(() => ac.abort());
  port.onMessage.addListener(async (msg: TranslatePortIn) => {
    const post = (m: TranslatePortOut) => {
      try {
        port.postMessage(m);
      } catch {
        /* port closed */
      }
    };
    try {
      const text = await translateStream(msg.text, msg.source, msg.target, (t) => post({ kind: "delta", text: t }), ac.signal);
      post({ kind: "done", text });
    } catch (e) {
      const err = friendlyError(e);
      if (err.code !== "aborted") post({ kind: "error", error: err.message });
    }
  });
});

async function toActiveTab(msg: ContentCommand, tabId?: number) {
  const id = tabId ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (id !== undefined) chrome.tabs.sendMessage(id, msg).catch(() => {});
}

chrome.commands.onCommand.addListener((command, tab) => {
  void toActiveTab({ type: "cmd", command: command as "translate" | "reply" | "grammar" | "toggle-site" }, tab?.id);
});

// Context menu
const MENU: { id: string; title: string; target?: Exclude<Lang, "auto">; contexts?: ["selection", "editable"] }[] = [
  { id: "tr-iq", title: "Translate to Iraqi Arabic (عراقي)", target: "iq" },
  { id: "tr-ckb", title: "Translate to Kurdish Sorani (کوردی)", target: "ckb" },
  { id: "tr-en", title: "Translate to English", target: "en" },
  { id: "reply", title: "Suggest replies (Ctrl+Shift+R)" },
  { id: "fix", title: "Fix grammar of selection", contexts: ["selection", "editable"] as ["selection", "editable"] },
];

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "root", title: "Grazie Claude · translate or reply", contexts: ["all"] });
    for (const m of MENU) chrome.contextMenus.create({ id: m.id, parentId: "root", title: m.title, contexts: m.contexts ?? ["all"] });
  });
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const m = MENU.find((x) => x.id === info.menuItemId);
  if (!m || !tab?.id) return;
  const text = info.selectionText ?? "";
  if (m.id === "reply") void toActiveTab({ type: "cmd", command: "reply" }, tab.id);
  else if (m.target) void toActiveTab({ type: "ctx-translate", target: m.target, text }, tab.id);
  else void toActiveTab({ type: "ctx-grammar", text }, tab.id);
});
