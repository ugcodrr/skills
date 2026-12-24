#!/usr/bin/env node
// The maintainer-bar ledger (.agents/maintainer-bar/ledger.md in the main checkout): one row per open PR of
// yours a sweep reviewed, with the head it finished with, the verdict, the date and a short note of your
// calls and open items. Details go in reports/<n>.md, so the table stays small enough to read every sweep.
//
//   node ledger.mjs archive [--repo <owner/name>]   move rows of merged and closed PRs to ledger-archive.md
//   node ledger.mjs <n>                             print a PR's row
//   node ledger.mjs note <n>... --note <text> [--head <sha> | --live] [--verdict <v>] [--replace]
//       put <text> in front of each row's note, dropping the old note's oldest sentences to fit.
//       --head (one PR) or --live (each PR's open head) also moves the row to that head and today's date.
//       --replace drops the old note
//
// triage.mjs reads rows and pr-apply.mjs updates them through the exports below.
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fail, gh, repoName, stateDir, stateFolder } from "./repo.mjs";

export const NOTE_LIMIT = 250;
export const VERDICTS = ["ready as is", "cleaned up", "needs you"];
const NOTE_USAGE = "ledger.mjs note <n>... --note <text> [--head <sha> | --live] [--verdict <v>] [--replace]";

const TABLE = "| PR | Head reviewed | Verdict | Date | Notes |\n| --- | --- | --- | --- | --- |\n";
const HEADER = `# Maintainer bar ledger

Read before each sweep. "Head reviewed" is the PR head the sweep last finished with; triage.mjs skips a PR whose head, base and comments haven't changed since. Notes are the user's calls on a PR and its open items, which override the bar, in at most ${NOTE_LIMIT} characters. Details go in reports/<n>.md.

${TABLE}`;
const ARCHIVE_HEADER = `# Maintainer bar ledger archive

Rows \`ledger.mjs archive\` moved out of ledger.md once their PR merged or closed, newest first.

${TABLE}`;

const TABLE_HEAD = /^\| PR +\| Head reviewed +\|/;
const ROW = /^\| #(\d+) \|/;

const paths = () => ({ ledger: join(stateDir(), "ledger.md"), archive: join(stateDir(), "ledger-archive.md") });
const escape = (text) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

function rows(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => ROW.test(line))
    .map((line) => ({ pr: Number(line.match(ROW)[1]), line }));
}

// Changes rows in place, because anything else in the file is the user's own writing. `edit` returns a row's
// new line, or undefined to drop it. `added` lines go on top of the table.
function updateRows(file, header, edit, added = []) {
  stateFolder();
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = (text.trim() ? text : header).split("\n");
  if (added.length > 0 && !lines.some((line) => TABLE_HEAD.test(line))) lines.push("", ...TABLE.split("\n"));
  const updated = lines.flatMap((line) => (ROW.test(line) ? (edit(line) ?? []) : [line]));
  const top = updated.findIndex((line) => TABLE_HEAD.test(line)) + 2;
  writeFileSync(file, updated.toSpliced(top, 0, ...added).join("\n"));
}

// PR, head, verdict, date and note. A pipe in a note is stored as \|, which " | " never matches
export function cells(line) {
  const parts = line.slice(2, -2).split(" | ");
  return [...parts.slice(0, 4), parts.slice(4).join(" | ").replace(/\\\|/g, "|")];
}

export function row(pr) {
  return rows(paths().ledger).find((r) => r.pr === Number(pr));
}

// Earlier notes hold calls the reviewer still needs, so a new note goes in front and only the oldest
// sentences are dropped to fit
function prependNote(note, old) {
  let kept = old;
  let next = `${note} ${kept}`.trim();
  while (next.length > NOTE_LIMIT && kept) {
    const cut = kept.lastIndexOf(". ", kept.length - 2);
    kept = cut === -1 ? "" : kept.slice(0, cut + 1);
    next = `${note} ${kept}`.trim();
  }
  return next;
}

// Sets a PR's row, keeping its verdict and note when they're not given. A given note goes in front of the
// old one unless replace is set. New rows go on top.
export function upsert({ pr, head, verdict, note, replace = false, date = new Date().toLocaleDateString("en-CA") /* YYYY-MM-DD, local */ }) {
  if (note !== undefined && note.length > NOTE_LIMIT)
    throw new Error(`the note is ${note.length} characters. Keep it under ${NOTE_LIMIT} and put the rest in reports/${pr}.md`);
  const { ledger } = paths();
  const list = rows(ledger);
  const old = list.find((r) => r.pr === Number(pr));
  const [, , oldVerdict = "", , oldNote = ""] = old ? cells(old.line) : [];
  const text = note === undefined ? oldNote : replace ? note : prependNote(note, oldNote);
  const line = `| #${pr} | ${head.slice(0, 10)} | ${verdict ?? oldVerdict} | ${date} | ${escape(text)} |`;
  updateRows(ledger, HEADER, (current) => (current === old?.line ? line : current), old ? [] : [line]);
  return line;
}

function archive(repo) {
  const { ledger, archive: archiveFile } = paths();
  const list = rows(ledger);
  if (list.length === 0) return console.log(`No ledger rows yet (${ledger}).`);
  const open = new Set(gh("pr", "list", "--repo", repo, "--author", "@me", "--state", "open", "--limit", "500", "--json", "number").map((pr) => pr.number));
  const done = list.filter((r) => !open.has(r.pr));
  if (done.length === 0) return console.log(`Nothing to archive: all ${list.length} rows are open PRs.`);
  const isDone = (line) => done.some((r) => r.pr === Number(line.match(ROW)[1]));
  const dropDone = (line) => (isDone(line) ? undefined : line);
  updateRows(archiveFile, ARCHIVE_HEADER, dropDone, done.map((r) => r.line));
  updateRows(ledger, HEADER, dropDone);
  console.log(`Archived ${done.length} rows of merged or closed PRs (${done.map((r) => `#${r.pr}`).join(" ")}). ${list.length - done.length} rows left.`);
}

function addNote(prs, values) {
  if (!values.note || prs.length === 0 || !prs.every((n) => /^\d+$/.test(n))) fail(`usage: ${NOTE_USAGE}`);
  if (values.head && (values.live || prs.length > 1)) fail("--head moves one PR. Use --live for several");
  if (values.verdict && !VERDICTS.includes(values.verdict)) fail(`--verdict is one of: ${VERDICTS.join(", ")}`);
  if (values.note.length > NOTE_LIMIT) fail(`the note is ${values.note.length} characters. Keep it under ${NOTE_LIMIT} and put the rest in reports/<n>.md`);

  const heads = values.live
    ? new Map(gh("pr", "list", "--repo", repoName(values.repo), "--author", "@me", "--state", "open", "--limit", "500", "--json", "number,headRefOid").map((pr) => [String(pr.number), pr.headRefOid]))
    : new Map();
  const moved = values.head !== undefined || values.live;
  for (const n of prs) {
    if (values.live && !heads.has(n)) fail(`#${n} isn't one of your open PRs`, 1);
    const old = row(n);
    if (!old && !moved) fail(`#${n} has no row. Pass --head <sha> or --live`, 1);
    const [, oldHead, , oldDate] = old ? cells(old.line) : [];
    const head = values.head ?? heads.get(n) ?? oldHead;
    // A note on its own isn't a review, so the row keeps its date
    console.log(upsert({ pr: n, head, verdict: values.verdict, note: values.note, replace: values.replace, date: moved ? undefined : oldDate }));
  }
}

// Node resolves symlinks in import.meta.url but not in argv, and skills are often installed as symlinks
if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      repo: { type: "string" },
      note: { type: "string" },
      head: { type: "string" },
      live: { type: "boolean", default: false },
      verdict: { type: "string" },
      replace: { type: "boolean", default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (command === "archive") archive(repoName(values.repo));
  else if (command === "note") addNote(rest, values);
  else if (/^\d+$/.test(command ?? "")) console.log(row(command)?.line ?? `#${command} has no row`);
  else fail(`usage: ledger.mjs archive | ledger.mjs <pr> | ${NOTE_USAGE}`);
}
