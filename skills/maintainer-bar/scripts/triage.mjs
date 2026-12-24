#!/usr/bin/env node
// What changed on each of your open PRs since its ledger row, so a review can cover only that. Read-only,
// apart from fetching the PR heads and bases (no refs are created for the heads).
//
//   node triage.mjs [<n>...] [--repo <owner/name>]    no numbers: every open PR of yours
//
// For each PR: its head against the reviewed head, the base branch's commits since the review that touch
// the PR's files, a test merge with the base, and comments or reviews by anyone but you and bots since then.
// A delta also lists the PR's own commits since the review (not its base's) and each merge since then whose
// tree differs from a clean auto-merge, which means someone resolved it by hand.
// Scope: full (no row, or the head was rewritten), delta (new commits: review <reviewed>..<head>),
// recheck (same head, but the base touched its files, it conflicts, or someone commented), skip (nothing new).
import { parseArgs } from "node:util";
import { cells, row } from "./ledger.mjs";
import { baseRefspecs, fail, gh, ghPages, isBot, login, remoteFor, repoName, sh } from "./repo.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { repo: { type: "string" } } });
const repo = repoName(values.repo);
const remote = remoteFor(repo) ?? fail(`no git remote points at ${repo}; add one (git remote add upstream <url>)`);
const me = login();
const git = (...args) => sh("git", ["-c", "core.quotePath=false", ...args], { allowFail: true });
const lines = (result) => result.stdout.split("\n").filter(Boolean);

function handResolved(merge) {
  const [first, second] = git("log", "-1", "--format=%P", merge).stdout.trim().split(" ");
  const auto = git("merge-tree", "--write-tree", first, second);
  const tree = auto.stdout.split("\n")[0];
  const actual = git("rev-parse", `${merge}^{tree}`).stdout.trim();
  if (tree === actual) return undefined;
  const files = lines(git("diff", "--name-only", tree, actual)).join(", ");
  return `${merge.slice(0, 10)} (${auto.status === 0 ? "differs from a clean auto-merge" : "conflicted"}): ${files}`;
}

const open = gh("pr", "list", "--repo", repo, "--author", "@me", "--state", "open", "--limit", "300",
  "--json", "number,title,headRefOid,baseRefName,isDraft,additions,deletions");
const wanted = positionals.length ? positionals.map(Number) : open.map((pr) => pr.number).sort((a, b) => b - a);
if (wanted.some((n) => !Number.isInteger(n) || n <= 0)) fail("usage: triage.mjs [<n>...] [--repo <owner/name>]");
if (wanted.length === 0) {
  console.log(`No open PRs by ${me} in ${repo}.`);
  process.exit(0);
}

const bases = baseRefspecs(remote, open.filter((pr) => wanted.includes(pr.number)).map((pr) => pr.baseRefName));
const yours = wanted.filter((n) => open.some((pr) => pr.number === n));
const fetched = git("fetch", "-q", remote, ...bases, ...yours.map((n) => `pull/${n}/head`));
if (fetched.status !== 0) fail(`git fetch ${remote} failed: ${fetched.stderr.trim()}`);

// The ledger holds local dates, and east of UTC a day starts before its UTC midnight
const talkSince = (date) => (date ? new Date(`${date}T00:00:00`).toISOString() : "1970-01-01T00:00:00Z");
const talkLists = await ghPages(yours.flatMap((n) => {
  const ledger = row(n);
  const since = talkSince(ledger && cells(ledger.line)[3]);
  return [
    `repos/${repo}/issues/${n}/comments?since=${since}&per_page=100`,
    `repos/${repo}/pulls/${n}/comments?since=${since}&per_page=100`,
    `repos/${repo}/pulls/${n}/reviews?per_page=100`,
  ];
}));

for (const n of wanted) {
  const pr = open.find((p) => p.number === n);
  if (!pr) {
    console.log(`#${n}: not one of your open PRs`);
    continue;
  }
  const head = pr.headRefOid;
  const base = `${remote}/${pr.baseRefName}`;
  const ledger = row(n);
  const [, reviewed, verdict, date] = ledger ? cells(ledger.line) : [];

  let state;
  let scope;
  let own = [];
  let resolved = [];
  if (!ledger) [state, scope] = ["no ledger row", "full"];
  else if (head.startsWith(reviewed)) state = "same head";
  else if (git("merge-base", "--is-ancestor", reviewed, head).status === 0) {
    const since = [`${reviewed}..${head}`, `^${base}`];
    own = lines(git("log", "--no-merges", "--format=%h %s", ...since));
    resolved = lines(git("log", "--merges", "--format=%H", ...since)).map(handResolved).filter(Boolean);
    state = `${git("rev-list", "--count", `${reviewed}..${head}`).stdout.trim()} new commit(s), ${own.length} of them the PR's own`;
    scope = `delta ${reviewed}..${head.slice(0, 10)}`;
  } else [state, scope] = ["reviewed head isn't an ancestor (rewritten)", "full"];

  const files = git("diff", "--name-only", `${base}...${head}`).stdout.split("\n").filter(Boolean);
  const touching = date && files.length
    ? // A bare date means that day at the current time of day, which hides commits from earlier that day.
      // --first-parent dates a merged branch by its merge, since its commits can be older than the review
      git("log", "--first-parent", "--format=%h %s", `--since=${date}T00:00:00`, base, "--", ...files).stdout.trim().split("\n").filter(Boolean)
    : [];

  // merge-tree exits 1 on conflicts and prints the tree, then the conflicted paths, then a blank line
  const merge = git("merge-tree", "--write-tree", "--name-only", base, head);
  const conflicts = merge.status === 1 ? merge.stdout.split("\n\n")[0].split("\n").slice(1).filter(Boolean) : [];
  const mergeNote = merge.status > 1 ? `couldn't test (${merge.stderr.trim().split("\n")[0]})` : conflicts.length ? `conflicts in ${conflicts.join(", ")}` : "clean";

  const since = talkSince(date);
  const others = (list, at) => list.filter((c) => c.user?.login !== me && !isBot(c.user) && (c[at] ?? "") >= since);
  const [comments, reviewComments, reviews] = talkLists.splice(0, 3);
  const talk = [...others(comments, "created_at"), ...others(reviewComments, "created_at"), ...others(reviews, "submitted_at")];
  const authors = [...new Set(talk.map((c) => c.user.login))];

  scope ??= touching.length || conflicts.length || talk.length ? "recheck" : "skip";
  console.log(`#${n} ${pr.isDraft ? "draft " : ""}+${pr.additions}/-${pr.deletions} base ${pr.baseRefName}: ${pr.title}`);
  console.log(`  ledger: ${ledger ? `${reviewed} ${verdict} ${date}` : "none"}; ${state}; scope ${scope}`);
  if (own.length) console.log(`  own commits since review: ${own.slice(0, 8).join("; ")}${own.length > 8 ? `; and ${own.length - 8} more` : ""}`);
  if (resolved.length) console.log(`  hand-resolved merges since review: ${resolved.join("; ")}`);
  if (touching.length) console.log(`  ${pr.baseRefName} since review, on its files: ${touching.join("; ")}`);
  console.log(`  merge with ${pr.baseRefName}: ${mergeNote}`);
  if (talk.length) console.log(`  new comments or reviews: ${talk.length} (${authors.join(", ")})`);
}
