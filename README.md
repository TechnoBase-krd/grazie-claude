# Grazie Claude: grammar, hints, translation and reply suggestions

A Chrome/Edge (Manifest V3) extension powered by Claude:

- **Fix grammar mistakes and typos.** Underlines appear as you type. Click a word, or press `Ctrl+Shift+G`, to open the fix card.
- **Hints as you type.** Gray ghost text appears after the cursor. `Tab` accepts a word and `Shift+Tab` accepts the whole phrase.
- **Translate between English, Iraqi Arabic and Kurdish Sorani.** Works on selected text, inside text fields, from the toolbar popup, and in chats (Messenger, WhatsApp Web, Telegram Web and others).
- **Suggest replies.** `Ctrl+Shift+R` reads the conversation and offers 3 replies. Press `1`/`2`/`3` to insert one.

You use your own Claude API key and choose the model and the max tokens for each feature.

## Install

```bash
npm install
npm run build        # or: npm run dev  (hot reload)
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist/` folder.
3. The settings page opens. Paste your Claude API key (from https://platform.claude.com/settings/keys), then click **Test**.
4. Pick your models. Hints feel fastest with **Claude Haiku 5.5**. **Claude Opus 5.5** gives the best Iraqi and Sorani translations.

The key is stored only in `chrome.storage.local` on this device and is never synced. Only the background service worker reads it, to call `api.anthropic.com`. Web pages and content scripts never see it.

## Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+Shift+T` | Translate the selection (card), or translate the focused field in place |
| `Ctrl+Shift+R` | Suggest 3 replies for the current chat or email |
| `Ctrl+Shift+G` | Check grammar now / jump to the next issue |
| `Ctrl+Shift+E` | Turn the assistant on/off for this site |
| `Tab` / `Shift+Tab` | Accept the next word / the whole hint (`Ctrl/⌘+→` also accepts a word) |
| `Esc` | Dismiss the hint or close the card |
| `Enter`, `Ctrl+I`, `↑`/`↓` | Grammar card: apply, ignore, previous/next issue |
| `1` `2` `3` | Reply card: insert a suggestion. Translate card: switch to English / Iraqi / Kurdish |
| `Ctrl+C`, `Ctrl+S`, `Ctrl+Enter` | Copy, swap the target language, replace the selection with the translation |
| `Ctrl/⌘+Enter` | In *chat translate mode*: translate your draft in place. You still press Enter to send. |

On Mac, "Ctrl" means the Control (⌃) key, not Command. You can change the global shortcuts at `chrome://extensions/shortcuts`. The context menu (right-click on a selection) also has translate and fix-grammar actions.

## Project layout

```
src/background/   service worker: Claude client (claude.ts), prompts, LRU cache, commands, context menu
src/content/      in-page features: editable adapter, grammar, hints, translate, reply, overlay UI (Shadow DOM)
src/popup/        toolbar popup: toggles, per-site switch, translator
src/options/      settings: API key, models, max tokens and effort per feature, languages, shortcuts
test/playground.html   a page with a textarea, an input, a chat box and text to select, for trying every feature
```

## Notes

- Grammar and reply suggestions use structured JSON outputs. Translation streams token by token.
- Server-side refusal fallback is turned on for models that support it (Opus 5.5, Sonnet 5.5).
- Results are cached in memory, so unchanged text is not billed again.
- Password, email, number and credit-card fields are never read.
