# Chrome Web Store: copy-paste sheet

Fill each tab of the Developer Console item in this order. The images are in `store-assets/out/`.

---

## Tab 1 · Package
Upload `release/grazie-claude-1.0.0.zip`.

The **name** and the **short description** come from the ZIP's manifest:
- Name: `Grazie Claude — Grammar, Hints & Translate`
- Summary: `Fix grammar and typos, get hints as you type, translate English, Iraqi Arabic and Kurdish Sorani, and get reply ideas. Uses Claude.`

> ⚠ "Grazie" is a JetBrains product name, so the store may reject the listing for trademark reasons. Rename the extension before submitting. The name is set in `manifest.config.ts`; rebuild with `npm run zip` after changing it.

---

## Tab 2 · Store listing

**Description** (paste everything between the lines):

---
Write better and chat in any language — right inside the text boxes you already use: Messenger, WhatsApp Web, Telegram Web, Gmail, Facebook, forms and more.

✍️ FIX GRAMMAR & TYPOS
Mistakes are underlined as you type. Click one (or press Enter) to apply the fix, Ctrl+I to ignore it, ↑/↓ to jump between issues.

💡 HINTS AS YOU TYPE
Smart completions appear after a short pause. Press Tab to accept the next word, Shift+Tab to accept the whole phrase, Esc to dismiss.

🌍 TRANSLATE: ENGLISH ⇄ IRAQI ARABIC ⇄ KURDISH SORANI
• Your message: click the translate icon above the chat box, pick English, عراقي or کوردی, and your draft is replaced with the translation.
• Their message: hover over any message, post or comment and press Ctrl+Shift+T — no selecting or copy-paste.
• Selected text: select anything and press Ctrl+Shift+T, or right-click → Translate.
• Iraqi Arabic is natural Iraqi dialect (شلونك، شكو ماكو، هواية…), not formal Arabic. Kurdish is Sorani in Arabic script.

💬 REPLY SUGGESTIONS
Press Ctrl+Shift+R in a chat to get three ready-to-send replies in the conversation's language and tone. Press 1, 2 or 3 to insert one.

⌨️ KEYBOARD SHORTCUTS (Mac: Control key)
Ctrl+Shift+T — translate (message under the mouse, selection, or your draft)
Ctrl+Shift+R — suggest replies
Ctrl+Shift+G — check grammar / next issue
Ctrl+Shift+E — turn the assistant on/off for the current site

🔑 YOUR OWN CLAUDE API KEY
This extension uses Anthropic's Claude AI. Add your own API key from platform.claude.com in the settings, choose the model (Claude Opus, Sonnet or Haiku) and how many tokens each feature may use. You pay Anthropic directly for what you use.

🔒 PRIVACY
• Your API key is stored only on your device and is never synced.
• Text is sent only to Anthropic's Claude API, and only when a feature runs.
• No accounts, no tracking, no analytics, no ads. Password, email and payment fields are never read.
• Turn the assistant off for any site with one click.
---

**Category:** `Productivity` → `Tools` (or `Communication`)
**Language:** `English`

**Graphic assets**
| Field | File |
|---|---|
| Store icon (128×128) | `store-assets/out/store-icon-128.png` |
| Screenshots (1280×800, up to 5) | `screenshot-1.png` … `screenshot-5.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560) | optional, leave empty |
| Global promo video | optional, leave empty |

**Additional fields**
- Official URL: leave as *None*
- Homepage URL: your GitHub repo or website (optional)
- Support URL: e.g. your repo's Issues page, or a contact page (optional)
- Mature content: **No**

---

## Tab 3 · Privacy

**Single purpose description**
```
A writing assistant for text boxes on web pages: it corrects grammar and typos, suggests word completions as you type, translates between English, Iraqi Arabic and Kurdish Sorani, and suggests chat replies, using the user's own Claude API key.
```

**Permission justifications**

`storage`
```
Saves the user's settings (enabled features, chosen models, languages, disabled sites) and the user's own Claude API key locally on the device.
```

`contextMenus`
```
Adds right-click menu items to translate the selected text or message under the cursor, and to fix the grammar of a selection.
```

`activeTab`
```
When the user opens the toolbar popup, the extension reads the current tab's site so the user can turn the assistant on or off for that site.
```

Host permission `https://api.anthropic.com/*`
```
The extension sends the text the user is checking, completing, translating or replying to, to Anthropic's Claude API (the AI service that performs these features), authenticated with the user's own API key.
```

Content script on all sites (shown as "host permissions" / `<all_urls>`)
```
The writing assistant must work in any text box the user types in, on any website (chat apps, email, social networks, forms). It only reads text boxes the user focuses and text the user selects or hovers to translate; password, email and payment fields are skipped, and the user can disable it per site.
```

**Remote code:** `No, I am not using remote code.` (All JavaScript ships in the package.)

**Data usage: what is collected** (tick these)
- ☑ **Website content**: text the user types in or selects on a page is sent to Anthropic's Claude API to perform the requested feature.
- ☑ **Authentication information**: the user's own Claude API key is stored locally and sent only to api.anthropic.com to authorize requests.
- Leave the rest unticked: personally identifiable info, health, financial, personal communications as a category, location, web history, user activity.
  - If a reviewer pushes back that chat text is "personal communications", tick that one too; it doesn't change anything else.

**Certifications** (tick all three)
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** host `store-assets/privacy.html` somewhere public (GitHub Pages, Netlify, your site) and paste its URL.

---

## Tab 4 · Distribution
- Payments: **Free**
- Visibility: **Public** (or **Unlisted** to test with a link first)
- Regions: **All regions**

---

## Tab 5 · Test instructions (if asked)
```
1. Install, open the extension's options page and paste a Claude API key (get one at https://platform.claude.com/settings/keys), click Test.
2. Open any page with a text box (e.g. https://www.messenger.com or a Gmail draft), type "Be more confedent when writing" → the misspelling is underlined; click it and press Enter.
3. Type English text in a chat box, click the translate icon above it, choose 2 (عراقي) or 3 (کوردی).
4. Hover over any message on a page and press Ctrl+Shift+T to translate it.
```
A reviewer needs a working API key to test the features. If you want to give them one, use a separate key with a low spend limit and delete it after the review.

---

Then click **Submit for review**.
