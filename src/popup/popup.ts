import type { TranslatePortIn, TranslatePortOut, UsageResult } from "../shared/messages";
import { send } from "../shared/messages";
import { getApiKey, getSettings, saveSettings, type Settings } from "../shared/settings";
import { LANG_LABELS, type Lang } from "../shared/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function init() {
  let s = await getSettings();
  $("keyWarning").hidden = !!(await getApiKey());
  $("openOptions").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  // toggles
  for (const k of ["enabled", "grammarEnabled", "hintsEnabled", "chatTranslateMode"] as const) {
    const el = $<HTMLInputElement>(k);
    el.checked = s[k];
    el.addEventListener("change", async () => (s = await saveSettings({ [k]: el.checked } as Partial<Settings>)));
  }

  // per-site switch
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try {
    host = tab?.url ? new URL(tab.url).hostname : "";
  } catch {
    /* chrome:// pages */
  }
  const siteOn = $<HTMLInputElement>("siteOn");
  $("host").textContent = host || "this page";
  siteOn.disabled = !host;
  siteOn.checked = !!host && !s.disabledSites.includes(host);
  siteOn.addEventListener("change", async () => {
    const list = s.disabledSites.filter((x) => x !== host);
    if (!siteOn.checked) list.push(host);
    s = await saveSettings({ disabledSites: list });
  });

  // translator
  const from = $<HTMLSelectElement>("from");
  const to = $<HTMLSelectElement>("to");
  for (const [id, label] of Object.entries(LANG_LABELS)) {
    from.add(new Option(label, id));
    if (id !== "auto") to.add(new Option(label, id));
  }
  from.value = s.translateSource;
  to.value = s.translateTarget;
  from.addEventListener("change", () => void saveSettings({ translateSource: from.value as Lang }));
  to.addEventListener("change", () => void saveSettings({ translateTarget: to.value as Exclude<Lang, "auto"> }));
  $("swap").addEventListener("click", () => {
    if (from.value === "auto") from.value = to.value === "en" ? "iq" : "en";
    [from.value, to.value] = [to.value, from.value];
    const input = $<HTMLTextAreaElement>("input");
    const out = $("output").textContent ?? "";
    if (out) input.value = out;
    $("output").textContent = "";
    void saveSettings({ translateSource: from.value as Lang, translateTarget: to.value as Exclude<Lang, "auto"> });
  });

  let port: chrome.runtime.Port | null = null;
  const run = () => {
    const text = $<HTMLTextAreaElement>("input").value.trim();
    if (!text) return;
    port?.disconnect();
    const out = $("output");
    const status = $("tstatus");
    out.textContent = "";
    status.textContent = "Translating…";
    $<HTMLButtonElement>("translate").disabled = true;
    port = chrome.runtime.connect({ name: "translate" });
    let full = "";
    port.onMessage.addListener((m: TranslatePortOut) => {
      if (m.kind === "delta") out.textContent = full += m.text;
      else {
        $<HTMLButtonElement>("translate").disabled = false;
        if (m.kind === "done") {
          out.textContent = m.text;
          status.textContent = "";
          void showUsage();
        } else status.textContent = m.error;
      }
    });
    port.postMessage({ text, source: from.value as Lang, target: to.value as Exclude<Lang, "auto"> } satisfies TranslatePortIn);
  };
  $("translate").addEventListener("click", run);
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run();
    }
  });
  $("copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("output").textContent ?? "");
    $("tstatus").textContent = "Copied";
  });
  $("input").focus();
  void showUsage();
}

async function showUsage() {
  const r = await send<UsageResult>({ type: "last-usage" });
  if (r.ok && r.data.usage) {
    const u = r.data.usage;
    $("usage").textContent = `Last request: ${u.task} · ${u.model} · ${u.input} in / ${u.output} out tokens`;
  }
}

void init();
