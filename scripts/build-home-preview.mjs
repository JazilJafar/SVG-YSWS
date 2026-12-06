#!/usr/bin/env node
// Builds home-preview.html from home.html.
//
// The preview is the dashboard page with the Hack Club Auth session check and
// the Hackatime request swapped for local stubs, so it opens with no server.
// Editing the generated file is pointless: re-run this script instead.

import { readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = path.join(root, "home.html");
const targetPath = path.join(root, "home-preview.html");

const banner =
  "<!-- Generated from home.html by scripts/build-home-preview.mjs. Do not edit by hand. -->";

const dashboardStub = `    // Preview build: no auth server here, so open the dashboard directly.
    function openPreviewDashboard() {
      document.getElementById('auth-gate').hidden = true;
      document.getElementById('dashboard-app').hidden = false;
      initializeDashboard();
    }

`;

const patches = [
  {
    name: "hide the auth gate",
    find: '<main class="auth-gate" id="auth-gate">',
    replace: '<main class="auth-gate" id="auth-gate" hidden>',
  },
  {
    name: "reveal the dashboard",
    find: '<div id="dashboard-app" hidden>',
    replace: '<div id="dashboard-app">',
  },
  {
    name: "replace the session check with the stub",
    find: /(\n[ \t]*)checkDashboardAccess\(\);/,
    replace: (_, indent) => `\n${dashboardStub}${indent}openPreviewDashboard();`,
  },
  {
    name: "skip the Hackatime request",
    find: /([ \t]*)checkHackatimeStatus\(\);/,
    replace: (_, indent) =>
      [
        `${indent}// Preview build: no Hackatime server here either.`,
        `${indent}hackatimeConfigured = false;`,
        `${indent}hackatimeLinked = false;`,
        `${indent}updateHackatimeControls();`,
        `${indent}setHackatimeMessage('Link Hackatime to import your projects and tracked hours.');`,
      ].join("\n"),
  },
];

let html = await readFile(sourcePath, "utf8");

const countMatches = (text, find) => {
  if (typeof find === "string") return text.split(find).length - 1;
  const global = new RegExp(find.source, find.flags.replace("g", "") + "g");
  return (text.match(global) || []).length;
};

for (const { name, find, replace } of patches) {
  const matches = countMatches(html, find);
  if (matches !== 1) {
    console.error(
      `build-home-preview: expected exactly one match to ${name}, found ${matches}. ` +
        "home.html changed; update scripts/build-home-preview.mjs."
    );
    process.exit(1);
  }
  html = html.replace(find, replace);
}

if (html.includes("checkDashboardAccess();") || html.includes("checkHackatimeStatus();")) {
  console.error("build-home-preview: an API call survived the rewrite; refusing to write.");
  process.exit(1);
}

html = html.replace(/(<!DOCTYPE html>)/i, `$1\n${banner}`);

await writeFile(targetPath, html);
console.log(`Wrote ${path.relative(root, targetPath)} from ${path.relative(root, sourcePath)}.`);

// Guard the script itself: the generated file must keep its bypass.
const written = readFileSync(targetPath, "utf8");
if (!written.includes("openPreviewDashboard();") || !written.includes('id="auth-gate" hidden')) {
  console.error("build-home-preview: generated file is missing the auth bypass.");
  process.exit(1);
}
