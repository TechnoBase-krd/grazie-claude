#!/usr/bin/env node
// Renders the logo into extension icons and the Chrome Web Store images using headless Chrome.
// Output: public/icons/icon{16,32,48,128}.png and store-assets/out/*.png
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

const CHROME =
  process.env.CHROME_PATH ||
  ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) throw new Error("Chrome not found; set CHROME_PATH");

const dir = resolve("store-assets");
const out = resolve("store-assets/out");
mkdirSync(out, { recursive: true });
mkdirSync("public/icons", { recursive: true });

// 16px icon: same logo without the sparkle, so it stays crisp
const svg = readFileSync(`${dir}/logo.svg`, "utf8");
writeFileSync(`${dir}/logo-small.svg`, svg.replace(/\s*<!-- AI sparkle -->\s*<path class="spark"[^>]*\/>/, ""));

function shot(page, file, w, h, transparent = false) {
  execFileSync(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--allow-file-access-from-files",
    "--virtual-time-budget=1500",
    ...(transparent ? ["--default-background-color=00000000"] : []),
    `--window-size=${w},${h}`,
    `--screenshot=${file}`,
    `file://${dir}/${page}`,
  ], { stdio: "pipe" });
  console.log(`✓ ${file.replace(resolve(".") + "/", "")}  ${w}×${h}  ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

// Icons: render once at 512px (headless Chrome has a minimum window size), then shrink with macOS `sips`.
const big = `${out}/logo-512.png`;
const bigSmall = `${out}/logo-512-small.png`;
const bigPadded = `${out}/logo-512-padded.png`;
shot("icon.html?size=512", big, 512, 512, true);
shot("icon.html?size=512&small=1", bigSmall, 512, 512, true);
shot("icon.html?size=512&pad=64", bigPadded, 512, 512, true); // 96/128 artwork + 16/128 padding, store guideline
const resize = (src, size, dest) => {
  execFileSync("sips", ["-z", String(size), String(size), src, "--out", dest], { stdio: "pipe" });
  console.log(`✓ ${dest.replace(resolve(".") + "/", "")}  ${size}×${size}`);
};
resize(bigSmall, 16, resolve("public/icons/icon16.png"));
for (const s of [32, 48, 128]) resize(big, s, resolve(`public/icons/icon${s}.png`));
resize(bigPadded, 128, `${out}/store-icon-128.png`);

// screenshots 1280×800
for (let i = 1; i <= 5; i++) shot(`scenes.html?s=${i}`, `${out}/screenshot-${i}.png`, 1280, 800);
// small promo tile 440×280
shot("scenes.html?s=promo", `${out}/promo-small-440x280.png`, 440, 280);
