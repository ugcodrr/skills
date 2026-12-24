#!/usr/bin/env node
// Lists, finds, numbers and re-sights hiccup entries: one markdown file per hiccup, with front matter. No fetch.
//
//   node hiccups.mjs list [--all]          open entries ranked by seen × cost ÷ fix size (--all: every status)
//   node hiccups.mjs find <words…>         entries and history.md lines that mention every word
//   node hiccups.mjs next-id               the next free id and the file to write it to
//   node hiccups.mjs again <id> <note…>    writes: adds a sighting to that entry and reopens it if it was fixed
//
// Entries live in .agents/hiccups/entries/ of the repo's main checkout, so every worktree shares one log,
// or in the folder ~/.agents/hiccups.json names: { "entries": "~/notes/hiccups/entries" }. Closed entries
// can fold into history.md beside that folder, one line each, starting with the id.
// Exits 0, or 2 when the settings or an entry can't be read.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";

const SIZE_WEIGHT = { XS: 1, S: 2, M: 4, L: 8 };
const USAGE = "usage: hiccups.mjs list [--all] | find <words…> | next-id | again <id> <note…>";

function fail(message) {
  console.error(`hiccups: ${message}`);
  process.exit(2);
}

function git(cwd, ...args) {
  try {
    return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

function entriesDir() {
  const settings = join(homedir(), ".agents", "hiccups.json");
  if (existsSync(settings)) {
    let entries;
    try {
      entries = JSON.parse(readFileSync(settings, "utf8")).entries;
    } catch (error) {
      fail(`can't read ${settings}: ${error.message}`);
    }
    if (typeof entries !== "string") fail(`${settings} has no "entries" folder`);
    return resolve(entries.replace(/^~(?=$|\/)/, homedir()));
  }
  // --git-common-dir is the main checkout's .git from every linked worktree
  const common = git(".", "rev-parse", "--path-format=absolute", "--git-common-dir");
  const root = common && basename(common) === ".git" ? dirname(common) : git(".", "rev-parse", "--show-toplevel");
  return join(root ?? process.cwd(), ".agents", "hiccups", "entries");
}

function readEntries(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => {
      const text = readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n");
      const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      if (!match) fail(`${join(dir, file)} has no front matter`);
      const fields = Object.fromEntries(
        match[1]
          .split("\n")
          .map((line) => line.match(/^(\w+):\s*(.*)$/))
          .filter(Boolean)
          .map(([, key, value]) => [key, value.trim()]),
      );
      const seen = Number(fields.seen) || 1;
      const cost = Number(fields.cost) || 1;
      const weight = SIZE_WEIGHT[fields.fix_size] ?? 4;
      return { file, ...fields, body: match[2], score: (seen * cost) / weight };
    });
}

function idNumber(id) {
  const number = Number(/^H(\d+)$/.exec(id ?? "")?.[1]);
  return Number.isFinite(number) ? number : undefined;
}

// Ids committed on any local ref (branches, remote-tracking refs from the last fetch), including deleted entries
function committedIds(dir) {
  let existing = dir;
  while (!existsSync(existing)) existing = dirname(existing);
  const paths = git(existing, "log", "--all", "--no-renames", "--format=", "--name-only", "--", relative(existing, dir) || ".") ?? "";
  return paths.split("\n").map((path) => idNumber(basename(path).match(/^H\d+/)?.[0]));
}

function duplicates(entries) {
  const byId = new Map();
  for (const entry of entries) byId.set(entry.id, [...(byId.get(entry.id) ?? []), entry]);
  return [...byId].filter(([id, group]) => id && group.length > 1);
}

function readHistory(dir) {
  const path = join(dirname(dir), "history.md");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split(/\r?\n/).flatMap((text) => {
    const id = /\bH\d+\b/.exec(text)?.[0];
    return id ? [{ id, text }] : [];
  });
}

function addSighting(id, note) {
  const matches = entries.filter((entry) => entry.id === id);
  if (matches.length !== 1) fail(matches.length > 1 ? `${id} is a duplicate id; edit the right file by hand` : `no entry ${id} in ${dir}`);
  const [entry] = matches;
  const path = join(dir, entry.file);
  const text = readFileSync(path, "utf8");
  if (!/^\*\*Sightings:\*\*/m.test(text)) fail(`${path} has no **Sightings:** list`);
  const today = new Date().toLocaleDateString("en-CA");
  const reopened = entry.status === "fixed";
  const fields = { seen: Number(entry.seen ?? 1) + 1, last_seen: today, ...(reopened ? { status: "open" } : {}) };
  const [oldFrontMatter] = text.match(/^---\r?\n[\s\S]*?(?=\r?\n---)/);
  let frontMatter = oldFrontMatter;
  for (const [key, value] of Object.entries(fields)) {
    const line = new RegExp(`^${key}:.*$`, "m");
    frontMatter = line.test(frontMatter) ? frontMatter.replace(line, `${key}: ${value}`) : `${frontMatter}\n${key}: ${value}`;
  }
  const lines = `${frontMatter}${text.slice(oldFrontMatter.length)}`.trimEnd().split("\n");
  let end = lines.findIndex((line) => line.startsWith("**Sightings:**")) + 1;
  while (lines[end]?.startsWith("- ")) end++;
  writeFileSync(path, `${lines.toSpliced(end, 0, `- ${today}, ${note}`).join("\n")}\n`);
  console.log(`${id} seen ${fields.seen}${reopened ? ", reopened: the fix didn't hold" : ""}  ${path}`);
}

const [command, ...args] = process.argv.slice(2);
const unknownFlag = args.find((arg) => arg.startsWith("--") && !(command === "list" && arg === "--all"));
if (unknownFlag && command !== "again") fail(`unknown option ${unknownFlag}\n${USAGE}`);
const dir = entriesDir();
const entries = readEntries(dir);
const history = readHistory(dir);

if (command === "list") {
  const shown = args.includes("--all") ? entries : entries.filter((entry) => entry.status === "open");
  shown.sort((a, b) => b.score - a.score);
  for (const entry of shown) {
    console.log(
      `${entry.score.toFixed(1).padStart(5)}  ${(entry.id ?? "?").padEnd(5)} ${(entry.status ?? "?").padEnd(9)} ` +
        `seen ${String(entry.seen ?? 1).padStart(2)}  cost ${entry.cost ?? "?"}  ${(entry.fix_size ?? "?").padEnd(2)}  ${entry.title ?? entry.file}`,
    );
  }
  console.log(`${shown.length} of ${entries.length} entries in ${dir}`);
  for (const [id, group] of duplicates(entries)) {
    console.log(`duplicate id ${id}: ${group.map((entry) => entry.file).join(", ")}`);
  }
} else if (command === "find" && args.length) {
  const words = args.flatMap((arg) => arg.toLowerCase().split(/\s+/)).filter(Boolean);
  const mentions = (text) => words.every((word) => text.toLowerCase().includes(word));
  const found = [
    ...entries
      .filter((entry) => mentions(`${entry.id} ${entry.title} ${entry.body}`))
      .map((entry) => `${entry.id}  ${entry.status}  ${entry.title}  (${join(dir, entry.file)})`),
    ...history.filter((line) => mentions(line.text)).map((line) => `history  ${line.text}`),
  ];
  console.log(found.length > 0 ? found.join("\n") : `no entry mentions ${words.join(" + ")}`);
} else if (command === "next-id") {
  const numbers = [...[...entries, ...history].map((entry) => idNumber(entry.id)), ...committedIds(dir)].filter(Number.isFinite);
  const id = `H${Math.max(0, ...numbers) + 1}`;
  console.log(`${id}  ${join(dir, `${id}-<slug>.md`)}`);
} else if (command === "again" && args.length > 1) {
  const [id, ...note] = args;
  addSighting(id, note.join(" "));
} else {
  fail(USAGE);
}
