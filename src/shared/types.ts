export type Lang = "auto" | "en" | "iq" | "ckb";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Task = "grammar" | "hint" | "translate" | "reply";

export const LANG_LABELS: Record<Lang, string> = {
  auto: "Auto-detect",
  en: "English",
  iq: "عراقي (Iraqi Arabic)",
  ckb: "کوردی سۆرانی (Kurdish Sorani)",
};

export const LANG_PROMPT_NAMES: Record<Exclude<Lang, "auto">, string> = {
  en: "English",
  iq: "Iraqi Arabic (اللهجة العراقية, Baghdadi colloquial dialect) written in Arabic script, exactly as Iraqis text each other — NOT Modern Standard Arabic and NOT another dialect. Use everyday Iraqi words and grammar, e.g. شلونك، شكو ماكو، اكو / ماكو، هواية، هسه، شنو، ليش، وين، شوكت، زين، خوش، كلش، يمعود، حچي، چا، گال / يگول، أريد، راح / رح + verb for the future, دـ for the ongoing present (دأكتب، دنروح)، مو / ما for negation, and چ / گ / پ where Iraqis use them. Keep it natural and fluent, never a word-for-word MSA translation; no Latin-letter Arabizi",
  ckb: "Central Kurdish / Sorani (کوردی سۆرانی), written in the Sorani Arabic-based script — NOT Kurmanji, NOT Latin script",
};

export interface GrammarIssue {
  original: string;
  replacement: string;
  start: number;
  end: number;
  kind: "spelling" | "grammar" | "punctuation" | "style";
  message: string;
}

export interface TaskConfig {
  maxTokens: number;
  effort: Effort;
}

export interface Usage {
  input: number;
  output: number;
  model: string;
  task: Task;
  at: number;
}
