#!/usr/bin/env node
// Collects what reviewers said on your open PRs in the current GitHub repo that still needs an answer, so
// fixes and replies can be drafted. Read-only on GitHub: gh queries only. Locally it fetches each waiting
// PR's head into refs/pr/<n> and writes the state files. It never posts, resolves, reacts or requests a review.
//
//   node review-threads.mjs [<pr>...] [--author <login>]
//
// Without PR numbers it checks every open PR by --author (default "author" in .agents/review-replies.json,
// else @me). For each PR with something waiting it writes .agents/review-replies/<n>.threads.md,
// regenerated every run: unresolved review threads whose last word isn't the PR author's, and reviews and
// top-level comments from others since the author last wrote, each with the diff hunk and the PR's commits
// since. Bots are skipped, even as a thread's last word, unless their login is in "reviewBots" in .agents/review-replies.json.
// It removes the file of a checked PR with nothing waiting, and on a run without PR numbers, the file of
// any PR that's no longer open.
// Exits 0 when nothing is waiting, 1 when something is, 2 when gh or git failed.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { parseArgs, promisify } from "node:util";
import { execFile, spawnSync } from "node:child_process";

const PARALLEL_QUERIES = 6;
const run = promisify(execFile);

// Exit 1 means findings, so a bad flag or settings file must not end that way
process.on("uncaughtException", (error) => {
  console.error(`review-threads: ${error.message}`);
  process.exit(2);
});

const sh = (command, args) => {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 256 << 20 });
  if (result.status !== 0) {
    console.error(`review-threads: ${command} ${args.slice(0, 3).join(" ")} failed: ${(result.stderr || result.error?.message || "").trim()}`);
    process.exit(2);
  }
  return result.stdout;
};

const root = sh("git", ["rev-parse", "--show-toplevel"]).trim();
// The main checkout's .agents holds the settings and state, so every worktree shares them and they outlive it
const common = sh("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim();
const home = basename(common) === ".git" ? dirname(common) : root;
const configPath = [root, home].map((folder) => join(folder, ".agents", "review-replies.json")).find((path) => existsSync(path)) ?? "";
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")) : {};
const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { author: { type: "string", default: config.author ?? "@me" } },
});
const login = (name) => name.replace(/\[bot\]$/, "").toLowerCase();
const reviewBots = new Set((config.reviewBots ?? []).map(login));

const repo = sh("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"]).trim();
const [owner, name] = repo.split("/");
// PR heads live on the base repo, which isn't origin when you work from a fork
const remote =
  sh("git", ["-C", root, "remote", "-v"])
    .split("\n")
    .map((line) => line.split(/\s+/))
    .find(([, url]) => new RegExp(`[/:]${repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\.git)?/?$`, "i").test(url ?? ""))?.[0] ?? "origin";
const dir = join(home, ".agents", "review-replies");

const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number title url headRefName headRefOid isCrossRepository headRepository { nameWithOwner } author { login }
      reviews(last: 100) { nodes { author { login __typename } state body submittedAt url } }
      comments(last: 100) { nodes { author { login __typename } body createdAt url } }
      reviewThreads(last: 100) {
        nodes {
          isResolved isOutdated path line originalLine subjectType
          comments(first: 50) { nodes { author { login __typename } body createdAt url diffHunk } }
        }
      }
      timelineItems(last: 50, itemTypes: [REVIEW_REQUESTED_EVENT]) {
        nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on User { login } ... on Bot { login } } } }
      }
    }
  }
}`;

if (positionals.some((n) => !/^#?\d+$/.test(n))) throw new Error("pass PR numbers, or none for every open PR");
const numbers =
  positionals.length > 0
    ? positionals.map((n) => Number(n.replace("#", "")))
    : JSON.parse(sh("gh", ["pr", "list", "--repo", repo, "--author", opts.author, "--state", "open", "--limit", "200", "--json", "number"])).map((pr) => pr.number);

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, ".gitignore"), "*\n");
if (positionals.length === 0)
  for (const name of readdirSync(dir)) {
    const match = name.match(/^(\d+)\.threads\.md$/);
    if (match && !numbers.includes(Number(match[1]))) rmSync(join(dir, name));
  }
const isBot = (author) => !author || ((author.__typename === "Bot" || author.login.endsWith("[bot]")) && !reviewBots.has(login(author.login)));
const list = (log) => {
  const commits = log ? log.split("\n") : [];
  if (commits.length === 0) return " none";
  const shown = [...commits.slice(0, 6), ...(commits.length > 6 ? [`… ${commits.length - 6} more`] : [])];
  return `\n\n${shown.map((commit) => `- ${commit}`).join("\n")}`;
};
const quote = (text) => text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");
const day = (iso) => iso.slice(0, 10);
const prs = new Map();
const queue = [...new Set(numbers)];
const queryNext = async () => {
  while (queue.length > 0) {
    const number = queue.shift();
    const { stdout } = await run("gh", ["api", "graphql", "-f", `query=${QUERY}`, "-F", `owner=${owner}`, "-F", `name=${name}`, "-F", `number=${number}`], { maxBuffer: 256 << 20 }).catch((error) => {
      throw new Error(`can't read #${number}: ${(error.stderr || error.message).trim()}`);
    });
    prs.set(number, JSON.parse(stdout).data.repository.pullRequest);
  }
};
await Promise.all(Array.from({ length: PARALLEL_QUERIES }, queryNext));

const waitingOnAuthor = (pr) => {
  const me = pr.author.login;
  // A bot can answer the reviewer within seconds, and that doesn't change whose turn it is
  const open = pr.reviewThreads.nodes
    .filter((thread) => !thread.isResolved)
    .map((thread) => ({ ...thread, last: thread.comments.nodes.findLast(({ author }) => author?.login === me || !isBot(author)) }))
    .filter(({ last }) => last);
  const threads = open.filter(({ last }) => last.author.login !== me);
  const waitingOnReviewer = open.length - threads.length;

  // The author's last written word anywhere on the PR; reviews and comments before it count as answered
  const mine =
    [
      ...pr.comments.nodes.filter((c) => c.author?.login === me).map((c) => c.createdAt),
      ...pr.reviews.nodes.filter((r) => r.author?.login === me && r.body.trim()).map((r) => r.submittedAt),
      ...pr.reviewThreads.nodes.flatMap((t) => t.comments.nodes).filter((c) => c.author?.login === me).map((c) => c.createdAt),
    ]
      .toSorted()
      .at(-1) ?? "";
  // Re-requesting a review hands it back to the reviewer, even with "changes requested" still showing
  const rerequested = (review) =>
    pr.timelineItems.nodes.some((event) => event.requestedReviewer?.login === review.author.login && event.createdAt > review.submittedAt);
  const approvedLater = (review) => pr.reviews.nodes.some((r) => r.state === "APPROVED" && r.author?.login === review.author.login && r.submittedAt > review.submittedAt);
  const reviews = pr.reviews.nodes.filter(
    (r) =>
      r.author?.login !== me && !isBot(r.author) && r.submittedAt > mine && (r.body.trim() || r.state === "CHANGES_REQUESTED") && !rerequested(r) && !approvedLater(r),
  );
  const comments = pr.comments.nodes.filter((c) => c.author?.login !== me && !isBot(c.author) && c.createdAt > mine);
  return { threads, waitingOnReviewer, reviews, comments, count: threads.length + reviews.length + comments.length };
};

const found = new Map([...prs].map(([number, pr]) => [number, waitingOnAuthor(pr)]));
const fetchArgs = (numbers) => ["-C", root, "fetch", "-q", remote, ...numbers.map((number) => `+refs/pull/${number}/head:refs/pr/${number}`)];
const toFetch = [...found.keys()].filter((number) => found.get(number).count > 0);
// One missing ref fails the whole fetch, so then the loop fetches each PR alone and stops only at the missing one
const fetchedTogether = toFetch.length > 1 && spawnSync("git", fetchArgs(toFetch)).status === 0;

let waiting = 0;
for (const number of numbers) {
  const pr = prs.get(number);
  const { threads, waitingOnReviewer, reviews, comments, count } = found.get(number);
  const file = join(dir, `${number}.threads.md`);
  if (count === 0) {
    rmSync(file, { force: true });
    continue;
  }
  waiting++;

  if (!fetchedTogether) sh("git", fetchArgs([number]));
  const since = (iso, path) => sh("git", ["-C", root, "log", `--since=${iso}`, "--format=%h %s", `refs/pr/${number}`, "--", ...(path ? [path] : [])]).trim();

  const head = pr.isCrossRepository ? `${pr.headRepository?.nameWithOwner ?? "a fork"}:${pr.headRefName}` : pr.headRefName;
  const lines = [
    `# #${number} ${pr.title}`,
    "",
    `${pr.url} · branch \`${head}\` · head ${pr.headRefOid.slice(0, 9)} · fetched to refs/pr/${number}${waitingOnReviewer ? ` · ${waitingOnReviewer} thread(s) waiting on the reviewer` : ""}`,
    "",
  ];

  threads.forEach((thread, i) => {
    const { last } = thread;
    const [first] = thread.comments.nodes;
    const where = thread.subjectType === "FILE" ? `\`${thread.path}\` (the whole file)` : `\`${thread.path}:${thread.line ?? thread.originalLine}\``;
    lines.push(
      `## T${i + 1} ${where}${thread.isOutdated ? " (outdated: the code moved since)" : ""}`,
      "",
      first.url,
      "",
      ...(first.diffHunk.trim() ? ["```diff", ...first.diffHunk.split("\n").slice(-8), "```", ""] : []),
      ...thread.comments.nodes.flatMap((c) => [`**${c.author?.login ?? "ghost"}**, ${day(c.createdAt)}:`, "", quote(c.body), ""]),
      `Commits to this file since ${last.author.login} last commented:${list(since(last.createdAt, thread.path))}`,
      "",
    );
  });

  for (const review of reviews) {
    lines.push(
      `## Review: ${review.state.toLowerCase().replace("_", " ")} by ${review.author.login}, ${day(review.submittedAt)}`,
      "",
      review.url,
      "",
      review.body.trim() ? quote(review.body) : "(no summary; see its threads above)",
      "",
      `Commits since:${list(since(review.submittedAt))}`,
      "",
    );
  }

  for (const comment of comments) {
    lines.push(`## Comment by ${comment.author.login}, ${day(comment.createdAt)}`, "", comment.url, "", quote(comment.body), "", `Commits since:${list(since(comment.createdAt))}`, "");
  }

  writeFileSync(file, lines.join("\n"));
  console.log(`#${number} ${pr.title}: ${threads.length} thread(s), ${reviews.length} review(s), ${comments.length} comment(s) → ${relative(process.cwd(), file)}`);
}

const who = positionals.length > 0 ? "the PR authors" : opts.author;
console.log(waiting ? `${waiting} of ${numbers.length} PR(s) have something waiting on ${who}.` : `Nothing waiting on ${who} across ${numbers.length} PR(s).`);
process.exit(waiting ? 1 : 0);
