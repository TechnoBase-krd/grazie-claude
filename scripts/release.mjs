#!/usr/bin/env node
// Release helper: bump version → typecheck → build → check manifest → zip for the Chrome Web Store.
// Usage: node scripts/release.mjs [patch|minor|major|x.y.z] [--no-bump]
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

const arg = process.argv[2] ?? "patch";
const noBump = process.argv.includes("--no-bump") || arg === "--no-bump";
const run = (cmd) => execSync(cmd, { stdio: "inherit" });
const fail = (msg) => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};

// 1) version
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const manifestSrc = readFileSync("manifest.config.ts", "utf8");
const current = /version:\s*"(\d+\.\d+\.\d+)"/.exec(manifestSrc)?.[1];
if (!current) fail("Couldn't find version in manifest.config.ts");
let next = current;
if (!noBump) {
  const [ma, mi, pa] = current.split(".").map(Number);
  if (/^\d+\.\d+\.\d+$/.test(arg)) next = arg;
  else if (arg === "major") next = `${ma + 1}.0.0`;
  else if (arg === "minor") next = `${ma}.${mi + 1}.0`;
  else if (arg === "patch") next = `${ma}.${mi}.${pa + 1}`;
  else fail(`Unknown bump "${arg}" (use patch, minor, major or x.y.z)`);
  writeFileSync("manifest.config.ts", manifestSrc.replace(/version:\s*"\d+\.\d+\.\d+"/, `version: "${next}"`));
  pkg.version = next;
  writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
}
console.log(`• version ${current}${next !== current ? ` → ${next}` : " (unchanged)"}`);

// 2) typecheck + clean build
run("npx tsc --noEmit");
rmSync("dist", { recursive: true, force: true });
run("npx vite build");

// 3) manifest checks (things the Web Store rejects or reviewers flag)
const m = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
const problems = [];
const warnings = [];
if (m.version !== next) problems.push(`dist/manifest.json version is ${m.version}, expected ${next}`);
if (m.manifest_version !== 3) problems.push("manifest_version must be 3");
if (!m.icons?.["128"] || !existsSync(`dist/${m.icons["128"]}`)) problems.push("128×128 icon missing");
if ((m.name ?? "").length > 75) problems.push("name longer than 75 characters");
if ((m.description ?? "").length > 132) problems.push(`description is ${m.description.length} chars (max 132)`);
const raw = JSON.stringify(m);
if (/localhost|127\.0\.0\.1|ws:\/\//.test(raw)) problems.push("manifest references localhost/dev server — this is a dev build (run without `npm run dev`)");
if (/grazie/i.test(m.name ?? "")) warnings.push(`name "${m.name}" uses "Grazie" (a JetBrains product name) — likely trademark rejection; rename before public release`);
if (m.content_scripts?.some((c) => c.matches?.includes("<all_urls>"))) warnings.push("content script runs on <all_urls> → expect in-depth review; justify it in the Privacy tab");
const files = execSync("cd dist && find . -type f", { encoding: "utf8" }).trim().split("\n");
const maps = files.filter((f) => f.endsWith(".map"));
if (maps.length) warnings.push(`${maps.length} source map(s) included`);

// 4) zip
mkdirSync("release", { recursive: true });
const slug = (m.short_name || m.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const zipPath = `release/${slug}-${next}.zip`;
rmSync(zipPath, { force: true });
run(`cd dist && zip -qr -X ../${zipPath} .`);
const kb = (statSync(zipPath).size / 1024).toFixed(0);

console.log("\n──────── release summary ────────");
console.log(`name:     ${m.name}`);
console.log(`version:  ${m.version}`);
console.log(`zip:      ${zipPath} (${kb} KB, ${files.length} files)`);
console.log(`perms:    ${(m.permissions ?? []).join(", ")} | hosts: ${(m.host_permissions ?? []).join(", ")}`);
for (const w of warnings) console.log(`⚠ ${w}`);
if (problems.length) {
  for (const p of problems) console.log(`✗ ${p}`);
  process.exit(1);
}
console.log("✓ ready to upload at https://chrome.google.com/webstore/devconsole");
