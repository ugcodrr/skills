#!/usr/bin/env node
// Fills references/reviewer-prompt.md for each PR from GitHub and its ledger row, and writes it to
// .agents/maintainer-bar/briefs/<n>.md, ready to send as the reviewer's task. The scope is
// <reviewed>..<head> when the head moved on from the ledger's, else the whole PR. It prints each scope's
// size for picking the reviewer's effort; a delta counts only the PR's own commits, not merges from its base.
//
//   node brief.mjs <n>... [--full | --fresh] [--out <dir>] [--repo <owner/name>]
//
//   --full   the whole PR, whatever the ledger says
//   --fresh  the whole PR as a fresh polish pass, which reads the old report only at the end
//   --out    write the briefs here instead
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { cells, row } from "./ledger.mjs";
import { baseRefspecs, fail, gh, remoteFor, repoName, sh, stateDir, stateFolder } from "./repo.mjs";

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    full: { type: "boolean", default: false },
    fresh: { type: "boolean", default: false },
    out: { type: "string" },
    repo: { type: "string" },
  },
});

if (positionals.length === 0 || !positionals.every((n) => /^\d+$/.test(n)) || (opts.full && opts.fresh))
  fail("usage: brief.mjs <n>... [--full | --fresh] [--out <dir>] [--repo <owner/name>]");

const repo = repoName(opts.repo);
const remote = remoteFor(repo) ?? fail(`no git remote points at ${repo}; add one (git remote add upstream <url>)`);
const state = stateDir();
if (!existsSync(`${state}.md`)) fail(`no bar at ${state}.md; write it first, as references/bar-template.md describes`);
const out = opts.out ?? stateFolder("briefs");
const git = (...args) => sh("git", args, { allowFail: true });

const promptFile = join(dirname(fileURLToPath(import.meta.url)), "../references/reviewer-prompt.md");
const template = readFileSync(promptFile, "utf8").match(/```\n([\s\S]*?)\n```/)?.[1] ?? fail(`no prompt block in ${promptFile}`);
const SCOPE = /<"the whole PR" \| [\s\S]*?">/;
const [whole, fresh, delta] = [...(template.match(SCOPE)?.[0] ?? fail(`no scope choices in ${promptFile}`)).matchAll(/"([^"]*)"/g)].map((m) => m[1]);

const prs = positionals.map((n) => ({ n, ...gh("pr", "view", n, "--repo", repo, "--json", "title,headRefName,baseRefName,headRefOid,isDraft") }));
const fetched = git("fetch", "-q", remote, ...baseRefspecs(remote, prs.map((pr) => pr.baseRefName)), ...prs.map((pr) => `pull/${pr.n}/head`));
if (fetched.status !== 0) fail(`git fetch ${remote} failed: ${fetched.stderr.trim()}`);
mkdirSync(out, { recursive: true });

for (const pr of prs) {
  const { n, headRefOid: head } = pr;
  const base = `${remote}/${pr.baseRefName}`;
  const report = join(state, "reports", `${n}.md`);
  const ledger = row(n);
  const [, reviewed, , date, note] = ledger ? cells(ledger.line) : [];
  const isDelta = !opts.full && !opts.fresh && reviewed && !head.startsWith(reviewed) && git("merge-base", "--is-ancestor", reviewed, head).status === 0;

  let scope = whole;
  if (opts.fresh) scope = fresh.replaceAll("<report path>", report);
  if (isDelta) scope = delta.replaceAll("<reviewed sha>", reviewed).replaceAll("<head sha>", head).replaceAll("<date>", date).replaceAll("<report path>", report);

  let text = template
    .replace(SCOPE, () => scope)
    .replaceAll("<n>", n)
    .replaceAll("<title>", () => pr.title)
    .replaceAll("<owner/repo>", repo)
    .replaceAll("<branch>", pr.headRefName)
    .replaceAll("<base>", pr.baseRefName)
    .replaceAll("<head sha>", head)
    .replaceAll("<remote>", remote)
    .replaceAll("<absolute path to .agents/maintainer-bar.md>", `${state}.md`)
    .replaceAll('<the ledger note, or "none">', () => note || "none")
    .replaceAll("<absolute draft path>", join(state, "drafts", `${n}.md`))
    .replaceAll("<absolute report path>", report);
  if (isDelta) text = text.replaceAll("<reviewed sha>", reviewed);
  if (pr.isDraft) text += "\n\nIt's a draft PR: keep it a draft.";

  const stat = isDelta
    ? git("log", "--no-merges", "--format=", "--numstat", `${reviewed}..${head}`, `^${base}`)
    : git("diff", "--numstat", `${base}...${head}`);
  let [added, deleted] = [0, 0];
  for (const [plus, minus] of stat.stdout.split("\n").map((line) => line.split("\t")).filter((cols) => cols.length === 3)) {
    added += Number(plus) || 0;
    deleted += Number(minus) || 0;
  }

  const file = join(out, `${n}.md`);
  writeFileSync(file, `${text}\n`);
  console.log(`#${n} ${isDelta ? `delta ${reviewed}..${head.slice(0, 10)}` : opts.fresh ? "fresh" : "full"} +${added}/-${deleted}: ${file}`);
}
