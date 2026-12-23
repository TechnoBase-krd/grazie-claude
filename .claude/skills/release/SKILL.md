---
name: release
description: Build and package this Chrome extension for the Chrome Web Store — bump the version, type-check, build, check the manifest, and produce the upload ZIP in release/. Use when the user asks to release, publish, package, zip, ship or upload the extension, or to bump its version.
---

# Release the extension

This project is a Manifest V3 Chrome/Edge extension (TypeScript + Vite + @crxjs). The release script does all the mechanical work; your job is to run it, read its output, and tell the user what to do next.

## Steps

1. **Pick the bump.** Default `patch`. Use `minor` for new features, `major` for breaking changes, or an exact `x.y.z` if the user names one. Use `--no-bump` only to re-package a version that was never uploaded: the Web Store refuses a version number it has already received.

2. **Check the working state first.** If `npm run dev` is running (Vite dev server), stop it only if you started it; otherwise tell the user to stop it, because a dev build points the manifest at localhost.

3. **Run the script** from the project root:
   ```bash
   node scripts/release.mjs patch
   ```
   It: raises `version` in `manifest.config.ts` and `package.json` → `tsc --noEmit` → clean `vite build` → checks `dist/manifest.json` → zips `dist/` to `release/<name>-<version>.zip`.

4. **Read the summary.**
   - `✗` lines are blockers: fix them (type errors, wrong version, missing icon, description > 132 chars, dev-server URLs) and run again with `--no-bump`.
   - `⚠` lines are review risks to pass on to the user (the "Grazie" trademark name, `<all_urls>` review).

5. **Report to the user**, briefly:
   - the ZIP path and version,
   - any warnings,
   - next step: Chrome Web Store Developer Console → the item → **Package → Upload new package** → choose the ZIP → **Submit for review**. For a first release: **New item**, then fill Store listing, Privacy (single purpose, permission justifications, data usage, privacy policy URL) and Distribution.

## Permission justifications (for the Privacy tab)

- `storage` — saves the user's settings and their Claude API key on the device.
- `contextMenus` — right-click "Translate this message" / "Fix grammar".
- `activeTab` — the popup reads the current site to turn the assistant on/off there.
- `https://api.anthropic.com/*` — sends the user's text to Claude for grammar, hints, translation and replies.
- Content script on all sites — the assistant works in any text box the user types in.

Data disclosure: text the user types or selects in fields where the assistant is active is sent to Anthropic's Claude API; the API key is stored locally and never synced or sent anywhere else.

## Don'ts

- Don't upload or submit anything yourself — the user does that in their Developer Console.
- Don't commit `release/` (it's build output) or `.env`.
- Don't edit `dist/` by hand; change the source and rebuild.
