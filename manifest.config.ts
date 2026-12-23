import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "Grazie Claude — Grammar, Hints & Translate",
  short_name: "Grazie Claude",
  version: "1.0.0",
  description:
    "Fix grammar and typos, get hints as you type, translate English, Iraqi Arabic and Kurdish Sorani, and get reply ideas. Uses Claude.",
  icons: { 16: "icons/icon16.png", 32: "icons/icon32.png", 48: "icons/icon48.png", 128: "icons/icon128.png" },
  action: {
    default_popup: "src/popup/index.html",
    default_title: "Grazie Claude",
    default_icon: { 16: "icons/icon16.png", 32: "icons/icon32.png", 48: "icons/icon48.png" },
  },
  options_page: "src/options/index.html",
  background: { service_worker: "src/background/index.ts", type: "module" },
  permissions: ["storage", "contextMenus", "activeTab"],
  host_permissions: ["https://api.anthropic.com/*"],
  content_scripts: [
    {
      matches: ["<all_urls>"],
      js: ["src/content/index.ts" as string as "src/background/index.ts"], // crxjs path typing only knows a subset of files
      run_at: "document_idle",
      all_frames: false,
    },
  ],
  commands: {
    translate: {
      suggested_key: { default: "Ctrl+Shift+T", mac: "MacCtrl+Shift+T" },
      description: "Translate selection, or the focused field in place",
    },
    reply: {
      suggested_key: { default: "Ctrl+Shift+R", mac: "MacCtrl+Shift+R" },
      description: "Suggest replies for the current chat",
    },
    grammar: {
      suggested_key: { default: "Ctrl+Shift+G", mac: "MacCtrl+Shift+G" },
      description: "Check grammar now / jump to next issue",
    },
    "toggle-site": {
      suggested_key: { default: "Ctrl+Shift+E", mac: "MacCtrl+Shift+E" },
      description: "Turn the assistant on/off for this site",
    },
  },
});
