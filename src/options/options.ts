import { send, type ModelsResult } from "../shared/messages";
import { DEFAULT_MODELS, getApiKey, getSettings, saveSettings, setApiKey, type Settings } from "../shared/settings";
import { LANG_LABELS, type Effort, type Task } from "../shared/types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let s: Settings;

let savedTimer = 0;
async function save(patch: Partial<Settings>) {
  s = await saveSettings(patch);
  $("saved").textContent = "Saved ✓";
  clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => ($("saved").textContent = ""), 1500);
}

function status(id: string, msg: string, ok: boolean) {
  const el = $(id);
  el.textContent = msg;
  el.className = `status ${ok ? "ok" : "err"}`;
}

function fillModels(models: { id: string; name: string }[]) {
  for (const id of ["fastModel", "qualityModel"] as const) {
    const sel = $<HTMLSelectElement>(id);
    const list = [...models];
    if (!list.some((m) => m.id === s[id])) list.unshift({ id: s[id], name: s[id] });
    sel.replaceChildren(...list.map((m) => new Option(m.name === m.id ? m.id : `${m.name} — ${m.id}`, m.id)));
    sel.value = s[id];
  }
}

async function refreshModels() {
  $("modelStatus").textContent = "Loading…";
  const r = await send<ModelsResult>({ type: "list-models" });
  const models = r.ok ? r.data.models.filter((m) => m.id.startsWith("claude")) : DEFAULT_MODELS;
  fillModels(models.length ? models : DEFAULT_MODELS);
  $("modelStatus").textContent = r.ok ? `${models.length} models available` : r.error;
}

const TASK_LABELS: Record<Task, string> = {
  hint: "Hints",
  grammar: "Grammar",
  translate: "Translation",
  reply: "Replies",
};

function renderTasks() {
  const box = $("tasks");
  box.replaceChildren();
  for (const t of Object.keys(TASK_LABELS) as Task[]) {
    const row = document.createElement("div");
    row.className = "task";
    const label = document.createElement("b");
    label.textContent = TASK_LABELS[t];
    const max = document.createElement("input");
    max.type = "number";
    max.min = "32";
    max.max = "64000";
    max.step = "64";
    max.value = String(s.tasks[t].maxTokens);
    const eff = document.createElement("select");
    for (const e of ["low", "medium", "high", "xhigh", "max"]) eff.add(new Option(e, e));
    eff.value = s.tasks[t].effort;
    const update = () =>
      save({
        tasks: {
          ...s.tasks,
          [t]: { maxTokens: Math.max(32, Math.min(64000, Number(max.value) || 256)), effort: eff.value as Effort },
        },
      });
    max.addEventListener("change", update);
    eff.addEventListener("change", update);
    row.append(label, max, eff);
    box.append(row);
  }
}

async function init() {
  s = await getSettings();
  const key = await getApiKey();
  const keyInput = $<HTMLInputElement>("apiKey");
  if (key) keyInput.placeholder = `Saved (…${key.slice(-4)}) — paste a new key to replace`;

  $("saveKey").addEventListener("click", async () => {
    const v = keyInput.value.trim();
    if (!v) return status("keyStatus", "Paste a key first", false);
    if (!v.startsWith("sk-ant-")) return status("keyStatus", "That doesn't look like a Claude API key (sk-ant-…)", false);
    await setApiKey(v);
    keyInput.value = "";
    keyInput.placeholder = `Saved (…${v.slice(-4)})`;
    status("keyStatus", "Key saved. Testing…", true);
    await test();
    void refreshModels();
  });
  const test = async () => {
    $<HTMLButtonElement>("test").disabled = true;
    const r = await send<{ message: string }>({ type: "test-connection" });
    $<HTMLButtonElement>("test").disabled = false;
    status("keyStatus", r.ok ? r.data.message : r.error, r.ok);
  };
  $("test").addEventListener("click", test);

  fillModels(DEFAULT_MODELS);
  if (key) void refreshModels();
  $("refreshModels").addEventListener("click", refreshModels);
  for (const id of ["fastModel", "qualityModel"] as const) {
    $<HTMLSelectElement>(id).addEventListener("change", (e) => save({ [id]: (e.target as HTMLSelectElement).value }));
  }

  renderTasks();

  for (const k of ["enabled", "grammarEnabled", "hintsEnabled", "chatTranslateMode"] as const) {
    const el = $<HTMLInputElement>(k);
    el.checked = s[k];
    el.addEventListener("change", () => save({ [k]: el.checked }));
  }

  const langSelect = (id: "writingLang" | "translateSource" | "translateTarget", withAuto: boolean) => {
    const sel = $<HTMLSelectElement>(id);
    for (const [v, label] of Object.entries(LANG_LABELS)) if (withAuto || v !== "auto") sel.add(new Option(label, v));
    sel.value = s[id];
    sel.addEventListener("change", () => save({ [id]: sel.value }));
  };
  langSelect("writingLang", true);
  langSelect("translateSource", true);
  langSelect("translateTarget", false);

  const tone = $<HTMLSelectElement>("replyTone");
  tone.value = s.replyTone;
  tone.addEventListener("change", () => save({ replyTone: tone.value as Settings["replyTone"] }));

  for (const id of ["hintDebounceMs", "grammarDebounceMs"] as const) {
    const el = $<HTMLInputElement>(id);
    el.value = String(s[id]);
    el.addEventListener("change", () => save({ [id]: Math.max(200, Number(el.value) || s[id]) }));
  }

  const sites = $<HTMLTextAreaElement>("disabledSites");
  sites.value = s.disabledSites.join("\n");
  sites.addEventListener("change", () =>
    save({ disabledSites: sites.value.split(/\s+/).map((x) => x.trim()).filter(Boolean) }),
  );

  $("shortcutsLink").addEventListener("click", (e) => {
    e.preventDefault();
    void chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });
  // show the user's actual bindings
  const cmds = await chrome.commands.getAll();
  for (const c of cmds) {
    const el = document.getElementById(`k-${c.name}`);
    if (el) el.textContent = c.shortcut || "not set";
  }
}

void init();
