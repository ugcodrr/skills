// Loads a page in headless Chromium, runs probe.js, saves a 2x capture with
// the guides drawn and the measurements as JSON, and prints a summary.
// Exits 0 when every row sits on its lines, 1 on any MISS, 2 when it couldn't measure.
//
//   PW_DIR=<dir with playwright> node audit.mjs <url> <outDir> [width=1440] [prep.mjs]
//
// prep.mjs (optional) default-exports async (page) => {} to open a menu,
// switch a tab or sign in before measuring.
//
// Optional environment:
//   CHROMIUM_PATH  use this Chromium build (default: Playwright's, or installed Chrome if it has none)
//   SCHEME         light | dark (default: no preference)
//   SETTLE_MS      wait after load before measuring (default 3000)
//   CONTAINERS     CSS selectors to measure instead of the defaults
//   TAG            suffix for the output file names
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Exit 1 means findings, so a bad flag or settings file must not end that way
process.on("uncaughtException", (error) => {
  console.error(`audit: ${error.message}`);
  process.exit(2);
});

const [, , url, outDir, width = "1440", prepPath] = process.argv;
if (!url || !outDir) {
  console.error("usage: node audit.mjs <url> <outDir> [width] [prep.mjs]");
  process.exit(2);
}

const require = createRequire(join(resolve(process.env.PW_DIR || process.cwd()), "noop.js"));
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("playwright not found: npm i --prefix <scratch> playwright, then set PW_DIR=<scratch>");
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));

const browser = process.env.CHROMIUM_PATH
  ? await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  : await chromium.launch().catch((error) =>
      chromium.launch({ channel: "chrome" }).catch(() => {
        throw error;
      }),
    );
const page = await browser.newPage({
  viewport: { width: +width, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: process.env.SCHEME || "no-preference",
});
// The last page load counts, since prep.mjs can sign in and leave an error page behind
let pageStatus;
page.on("response", (response) => {
  if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) pageStatus = response.status();
});
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 240_000 });
await page.waitForTimeout(+(process.env.SETTLE_MS || 3000));
if (prepPath) {
  const prep = (await import(pathToFileURL(resolve(prepPath)).href)).default;
  await prep(page);
}
if (pageStatus >= 400) {
  console.error(`audit: ${page.url()} returned HTTP ${pageStatus}, so nothing was measured. If your host answers an app route that way, open the root and click through in prep.mjs`);
  await browser.close();
  process.exit(2);
}
// Not addScriptTag, which a page's Content-Security-Policy can block
await page.evaluate(readFileSync(join(here, "probe.js"), "utf8"));
const result = await page.evaluate(
  (containers) => window.__gridlines({ containers: containers || undefined }),
  process.env.CONTAINERS || "",
);

mkdirSync(outDir, { recursive: true });
const { protocol, pathname, search, hash } = new URL(url);
const target = `${protocol === "file:" ? pathname.split("/").pop() : pathname}${search}${hash}`;
const slug = `${target.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "root"}-${width}${process.env.TAG ? `-${process.env.TAG}` : ""}`;
writeFileSync(join(outDir, `${slug}.json`), JSON.stringify(result, null, 1));
await page.screenshot({ path: join(outDir, `${slug}.png`), fullPage: true });
await browser.close();

for (const c of result) {
  const fmt = (v) => (v === undefined ? "-" : `${v}px`);
  const { lead, box, iconCenter, label, trailing, trailCenter } = c.lines;
  console.log(`\n## ${c.container}  x${c.x} w${c.w}`);
  console.log(`   lead ${fmt(lead)}  box ${fmt(box)}  icon center ${fmt(iconCenter)}  label ${fmt(label)}  trailing ${fmt(trailing)}  trailing center ${fmt(trailCenter)}`);
  for (const o of c.outliers)
    console.log(`   MISS y${o.y} ${o.edge}: ${o.px}px vs ${o.line}px  ${o.item}`);
}
console.log(`\ncapture: ${join(outDir, `${slug}.png`)}`);
if (result.every((c) => c.rows.length === 0)) {
  console.error("no container with visible items matched, so nothing was measured: set CONTAINERS to the page's own selectors");
  process.exit(2);
}
process.exit(result.some((c) => c.outliers.length) ? 1 : 0);
