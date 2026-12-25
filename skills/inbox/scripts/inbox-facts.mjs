#!/usr/bin/env node
// The GitHub and git facts behind an inbox: your open PRs (review state, threads awaiting your reply,
// failing checks, conflicts), open PRs that request your review, and, in each repo you name, worktrees
// with uncommitted work, branches with commits no live remote branch has, and stashes.
// Read-only with no fetch: three paged GitHub searches, a lookup per list of over 100 threads or checks, a
// second read of PRs whose mergeable state GitHub hadn't worked out, one ls-remote per remote, and one GitHub lookup per repo for branches that look unpushed, so a merged PR's
// deleted branch isn't reported as unpushed.
// Exits 0 when nothing needs you, 1 when something does, 2 when a fact couldn't be read.
//
//   node inbox-facts.mjs [repo…] [--no-gh]
//
// Repos default to `repos` in ~/.agents/inbox.json, then the current repo. That file's `ignoreChecks`
// lists check names (regexes) that never make a PR red:
//   { "repos": ["~/src/api", "~/src/web"], "ignoreChecks": ["^Vercel$"] }
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";

// Exit 1 means findings, so a bad flag or settings file must not end that way
process.on("uncaughtException", (error) => {
  console.error(`inbox-facts: ${error.message}`);
  process.exit(2);
});

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { "no-gh": { type: "boolean", default: false } },
});

const PARALLEL_COMMANDS = 6;
const COLLAPSE = 10;
const MERGEABLE_WAIT_MS = 3000;
const FAILED = ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"];
const PENDING = ["PENDING", "EXPECTED", "QUEUED", "IN_PROGRESS", "WAITING", "REQUESTED"];
const THREAD_FIELDS = "isResolved comments(last: 1) { nodes { author { login } } }";
const CHECK_FIELDS = `__typename
  ... on CheckRun { name status conclusion startedAt checkSuite { workflowRun { workflow { name } } } }
  ... on StatusContext { context state }`;

// A credential prompt would hang the script, and status shouldn't take the index lock
const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" };

const settingsPath = join(homedir(), ".agents", "inbox.json");
let settings = {};
if (existsSync(settingsPath)) {
  try {
    settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  } catch {
    console.error(`inbox-facts: ${settingsPath} isn't valid JSON`);
    process.exit(2);
  }
}
const ignoreChecks = (settings.ignoreChecks ?? []).map((pattern) => new RegExp(pattern, "i"));
const expand = (path) => (path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);
const tilde = (path) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

let incomplete = false;
let needsYou = 0;
function unknown(out, message) {
  incomplete = true;
  out.push(`  UNKNOWN: ${message}`);
}

const execute = promisify(execFile);
let running = 0;
const queued = [];
async function run(command, args, input, cwd) {
  if (running < PARALLEL_COMMANDS) running++;
  else await new Promise((start) => queued.push(start));
  try {
    const finished = execute(command, args, { env, cwd, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
    // A command that exits before reading its input raises EPIPE here, and its exit code already says it failed
    finished.child.stdin.on("error", () => {}).end(input);
    return (await finished).stdout.trimEnd();
  } catch {
    return undefined;
  } finally {
    // A finished command hands its place to the next one waiting
    if (queued.length > 0) queued.shift()();
    else running--;
  }
}
const lines = (text) => (text ?? "").split("\n").filter(Boolean);
const short = (sha) => sha.slice(0, 10);

let repos = positionals.length ? positionals : (settings.repos ?? []);
if (repos.length === 0 && (await run("git", ["rev-parse", "--show-toplevel"]))) repos = ["."];
if (options["no-gh"] && repos.length === 0) {
  console.error(`inbox-facts: nothing to check (name repos, list them in ${settingsPath}, or drop --no-gh)`);
  process.exit(2);
}

// Each section collects its own lines, so they print in this order whichever finishes first
const [githubSections, repoSections] = await Promise.all([options["no-gh"] ? [] : github().then((out) => [out]), locals()]);
for (const out of [...githubSections, ...repoSections]) console.log(out.join("\n"));

process.exitCode = incomplete ? 2 : needsYou > 0 ? 1 : 0;

async function locals() {
  const paths = repos.map((repo) => resolve(expand(repo)));
  const commons = await Promise.all(paths.map((path) => run("git", ["-C", path, "rev-parse", "--path-format=absolute", "--git-common-dir"])));
  return Promise.all(paths.map((path, index) => local(path, commons[index], commons.indexOf(commons[index]) < index)));
}

async function github() {
  const viewer = await run("gh", ["api", "user", "--jq", ".login"]);
  const out = [`github${viewer ? ` (as ${viewer})` : ""}`];
  if (!viewer) {
    unknown(out, "couldn't reach GitHub with gh (log in, or pass --no-gh)");
    return out;
  }

  const [authored, requested] = await Promise.all([
    searchByDraft("is:pr is:open author:@me archived:false"),
    search("is:pr is:open review-requested:@me archived:false"),
  ]);
  for (const { query, prs, total } of [authored, requested]) {
    if (!prs) unknown(out, `GitHub search failed: ${query}`);
    else if (prs.length < total) out.push(`  (search returned ${prs.length} of ${total} for "${query}"; GitHub stops at 1000)`);
  }
  if (!authored.prs || !requested.prs) return out;
  await retryMergeable(authored.prs.filter((pr) => pr.mergeable === "UNKNOWN"));
  const lists = await Promise.all(authored.prs.map(async (pr) => {
    const rollup = pr.commits.nodes[0]?.commit.statusCheckRollup;
    const [threads, contexts] = await Promise.all([
      allNodes(pr.reviewThreads, "PullRequest", pr.id, "reviewThreads", THREAD_FIELDS),
      rollup ? allNodes(rollup.contexts, "StatusCheckRollup", rollup.id, "contexts", CHECK_FIELDS) : [],
    ]);
    return { rollup, threads, contexts };
  }));

  const needs = [];
  const waiting = [];
  const drafts = [];
  for (const pr of requested.prs) needs.push({ rank: 0, verb: "review", pr, why: `by ${pr.author?.login ?? "ghost"}` });
  for (const [index, pr] of authored.prs.entries()) {
    const reasons = [];
    let rank = Infinity;
    const flag = (level, reason) => {
      reasons.push(reason);
      rank = Math.min(rank, level);
    };
    const { rollup, threads, contexts } = lists[index];
    const doubts = [];
    if (!threads) doubts.push("only the first 100 threads read");
    if (!contexts) doubts.push("only the first 100 checks read");
    if (pr.mergeable === "UNKNOWN") doubts.push("mergeable unknown");
    if (doubts.length) unknown(out, `${pr.url}: ${doubts.join(", ")}`);

    const awaiting = (threads ?? pr.reviewThreads.nodes).filter(
      (thread) => !thread.isResolved && thread.comments.nodes[0]?.author?.login !== viewer,
    );
    const askers = [...new Set(awaiting.map((thread) => thread.comments.nodes[0]?.author?.login ?? "ghost"))].join(", ");
    const checks = checkState(contexts ?? rollup.contexts.nodes);
    if (pr.reviewDecision === "CHANGES_REQUESTED") flag(1, "changes requested");
    if (awaiting.length > 0) flag(1, `${awaiting.length} ${awaiting.length === 1 ? "thread awaits" : "threads await"} your reply (${askers})`);
    if (checks.failed.length) flag(2, `checks failing: ${checks.failed.join(", ")}`);
    if (pr.mergeable === "CONFLICTING") flag(2, "conflicts with its base");

    if (reasons.length && pr.isDraft) reasons.unshift("draft");
    if (reasons.length) needs.push({ rank, verb: rank === 1 ? "reply" : "fix", pr, why: [...reasons, ...doubts].join(", ") });
    else if (pr.isDraft) drafts.push({ pr, why: ["draft", `checks ${checks.summary}`, ...doubts].join(", ") });
    else if (pr.reviewDecision === "APPROVED" && checks.pending === 0 && doubts.length === 0)
      needs.push({ rank: 3, verb: "merge", pr, why: `approved, checks ${checks.summary}` });
    else {
      const review = pr.reviewDecision ? pr.reviewDecision.toLowerCase().replaceAll("_", " ") : "no review required";
      waiting.push({ pr, why: [review, `checks ${checks.summary}`, ...doubts].join(", ") });
    }
  }

  needs.sort((a, b) => a.rank - b.rank || Date.parse(a.pr.updatedAt) - Date.parse(b.pr.updatedAt));
  needsYou += needs.length;
  out.push(
    `  needs you: ${needs.length}`,
    ...needs.map(({ verb, pr, why }) => `    ${verb.padEnd(6)} ${line(pr, why)}`),
    ...group("waiting", waiting, "-draft:true"),
    ...group("drafts", drafts, "draft:true"),
  );
  return out;
}

/** The same as search, but faster on many PRs: a search's pages load one after another, and its halves don't */
async function searchByDraft(query) {
  const halves = await Promise.all([search(`${query} draft:true`), search(`${query} draft:false`)]);
  if (halves.some(({ prs }) => !prs)) return { query };
  // GitHub lists the newest PR first
  const prs = halves.flatMap((half) => half.prs).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { query, prs, total: halves[0].total + halves[1].total };
}

/** A search's PRs and GitHub's count of them, with no prs when it failed */
async function search(query) {
  const gql = `query($q: String!, $endCursor: String) {
    search(query: $q, type: ISSUE, first: 50, after: $endCursor) {
      issueCount
      pageInfo { hasNextPage endCursor }
      nodes { ... on PullRequest {
        id number title url isDraft reviewDecision mergeable createdAt updatedAt
        author { login }
        repository { nameWithOwner }
        reviewThreads(first: 100) { totalCount nodes { ${THREAD_FIELDS} } }
        commits(last: 1) { nodes { commit { statusCheckRollup { id contexts(first: 100) { totalCount nodes { ${CHECK_FIELDS} } } } } } }
      } }
    }
  }`;
  const json = await run("gh", ["api", "graphql", "--paginate", "--slurp", "-f", `query=${gql}`, "-f", `q=${query}`]);
  let pages;
  try {
    pages = JSON.parse(json);
  } catch {
    return { query };
  }
  const total = pages[0]?.data?.search?.issueCount ?? 0;
  const prs = pages.flatMap((page) => page.data?.search?.nodes ?? []).filter((pr) => pr.number);
  return { query, prs, total };
}

// GitHub works out mergeable only once someone asks, so the first read of an idle PR says UNKNOWN
async function retryMergeable(prs) {
  if (prs.length === 0) return;
  await sleep(MERGEABLE_WAIT_MS);
  for (let start = 0; start < prs.length; start += 100) {
    const batch = prs.slice(start, start + 100);
    const gql = `{ nodes(ids: ${JSON.stringify(batch.map((pr) => pr.id))}) { ... on PullRequest { mergeable } } }`;
    try {
      const { nodes } = JSON.parse(await run("gh", ["api", "graphql", "-f", `query=${gql}`])).data;
      for (const [index, pr] of batch.entries()) pr.mergeable = nodes[index]?.mergeable ?? pr.mergeable;
    } catch {
      continue;
    }
  }
}

/** Every node of a list the search cut at 100, or undefined when the rest couldn't be read */
async function allNodes(listed, type, id, field, fields) {
  if (listed.nodes.length >= listed.totalCount) return listed.nodes;
  const gql = `query($id: ID!, $endCursor: String) {
    node(id: $id) { ... on ${type} { ${field}(first: 100, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes { ${fields} } } } }
  }`;
  const json = await run("gh", ["api", "graphql", "--paginate", "--slurp", "-f", `query=${gql}`, "-f", `id=${id}`]);
  try {
    return JSON.parse(json).flatMap((page) => page.data.node[field].nodes);
  } catch {
    return undefined;
  }
}

function checkState(contexts) {
  // A rerun leaves the earlier run in the rollup, so keep only the latest run of each check
  const latest = new Map();
  for (const check of contexts) {
    const name = check.__typename === "CheckRun" ? check.name : check.context;
    if (ignoreChecks.some((pattern) => pattern.test(name))) continue;
    const key = `${check.checkSuite?.workflowRun?.workflow.name ?? ""} ${name}`;
    const previous = latest.get(key);
    if (!previous || Date.parse(check.startedAt ?? 0) >= Date.parse(previous.startedAt ?? 0)) latest.set(key, check);
  }
  const failed = [];
  let pending = 0;
  for (const [key, check] of latest) {
    const result = check.__typename === "CheckRun" ? (check.status === "COMPLETED" ? check.conclusion : check.status) : check.state;
    if (FAILED.includes(result)) failed.push(key.trim());
    else if (PENDING.includes(result)) pending++;
  }
  const summary = latest.size === 0 ? "none" : failed.length ? `${failed.length} failing` : pending ? `${pending} pending` : "green";
  return { failed, pending, summary };
}

function line(pr, why) {
  return `${pr.repository.nameWithOwner}#${pr.number} "${pr.title}": ${why}, updated ${age(pr.updatedAt)}  ${pr.url}`;
}

function group(label, items, filter) {
  const out = [`  ${label}: ${items.length}`];
  // Map.groupBy needs Node 21
  const byRepo = new Map();
  for (const item of items) byRepo.set(item.pr.repository.nameWithOwner, [...(byRepo.get(item.pr.repository.nameWithOwner) ?? []), item]);
  for (const [repo, prs] of byRepo) {
    if (prs.length <= COLLAPSE) {
      for (const { pr, why } of prs) out.push(`    ${line(pr, why)}`);
      continue;
    }
    const oldest = prs.reduce((a, b) => (Date.parse(a.pr.updatedAt) < Date.parse(b.pr.updatedAt) ? a : b));
    const query = encodeURIComponent(`is:pr is:open author:@me ${filter}`);
    out.push(`    ${repo}: ${prs.length} PRs, oldest updated ${age(oldest.pr.updatedAt)}  https://github.com/${repo}/pulls?q=${query}`);
  }
  return out;
}

function age(timestamp) {
  const hours = Math.floor((Date.now() - Date.parse(timestamp)) / 3_600_000);
  return hours < 1 ? "just now" : hours < 48 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

async function local(path, common, repeated) {
  const git = (...args) => run("git", ["-C", path, ...args]);
  const out = [`\nrepo ${tilde(path)}`];
  if (!common) {
    unknown(out, "not a git repo");
    return out;
  }
  if (repeated) return [...out, "  (same repo as above)"];

  let clean = 0;
  let worktree;
  const worktrees = [];
  const listed = await git("worktree", "list", "--porcelain");
  if (listed === undefined) unknown(out, "git worktree list failed");
  for (const entry of lines(listed)) {
    if (entry.startsWith("worktree ")) worktrees.push((worktree = { path: entry.slice(9) }));
    else if (entry.startsWith("branch refs/heads/")) worktree.branch = entry.slice(18);
    else if (entry === "detached") worktree.detached = true;
    else if (entry === "bare") worktree.bare = true;
    else if (entry.startsWith("prunable")) worktree.prunable = true;
  }
  const remotes = lines(await git("remote"));
  // Tracking refs outlive deleted remote branches, so only the heads ls-remote lists right now count
  const [remoteHeads, statuses] = await Promise.all([
    Promise.all(remotes.map((remote) => git("ls-remote", "--heads", remote))),
    Promise.all(worktrees.map((tree) => (tree.bare || tree.prunable ? undefined : run("git", ["-C", tree.path, "status", "--porcelain", "--untracked-files=normal"])))),
  ]);
  for (const [index, tree] of worktrees.entries()) {
    if (tree.bare) continue;
    const label = `worktree ${tilde(tree.path)} [${tree.branch ?? "detached"}]`;
    if (tree.prunable) {
      out.push(`  ${label}: missing on disk (prunable)`);
      continue;
    }
    const status = statuses[index];
    if (status === undefined) unknown(out, `${label}: git status failed`);
    else if (status) {
      needsYou++;
      out.push(`  ${label}: ${lines(status).length} uncommitted`);
    } else clean++;
  }

  const tips = [];
  for (const [index, remote] of remotes.entries()) {
    const heads = remoteHeads[index];
    if (heads === undefined) unknown(out, `couldn't reach ${remote}, so unpushed counts may be wrong`);
    else tips.push(...lines(heads).map((head) => head.split("\t")[0]));
  }
  const types = await run("git", ["-C", path, "cat-file", "--batch-check=%(objectname) %(objecttype)"], `${tips.join("\n")}\n`);
  if (types === undefined) {
    unknown(out, "git cat-file failed");
    return out;
  }
  const known = new Set(lines(types).filter((entry) => entry.endsWith(" commit")).map((entry) => entry.split(" ")[0]));
  const unfetched = new Set(tips).size - known.size;

  const checkedOut = new Set(worktrees.map((tree) => tree.branch).filter(Boolean));
  const refs = lines(await git("for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads"));
  for (const tree of worktrees.filter((tree) => tree.detached && !tree.prunable)) {
    const head = await run("git", ["-C", tree.path, "rev-parse", "HEAD"]);
    if (head) refs.push(`(detached in ${tilde(tree.path)}) ${head}`);
  }
  let saved = 0;
  let landed = 0;
  if (remotes.length === 0) {
    needsYou++;
    out.push("  no remotes: every commit exists only here");
  } else {
    const branches = refs.map((ref) => {
      const split = ref.lastIndexOf(" ");
      return { name: ref.slice(0, split), sha: ref.slice(split + 1) };
    });
    const parents = await unpushedParents(path, branches.map(({ sha }) => sha), known);
    const unpushed = [];
    for (const { name, sha } of branches) {
      // One unreadable branch fails the shared walk, so then each branch gets its own
      const walked = parents ?? (await unpushedParents(path, [sha], known));
      if (!walked) {
        unknown(out, `${name}: git rev-list failed`);
        continue;
      }
      const count = countFrom(sha, walked);
      if (count === 0) saved++;
      else unpushed.push({ name, sha, count });
    }
    const merged = await mergedCommits(path, unpushed.map((ref) => ref.name).filter((name) => !name.startsWith("(")));
    for (const { name, sha, count } of unpushed) {
      if (merged.get(name)?.includes(sha)) {
        landed++;
        continue;
      }
      needsYou++;
      const where = name.startsWith("(") || checkedOut.has(name) ? "" : ", not checked out";
      out.push(`  branch ${name} at ${short(sha)}: ${count} ${count === 1 ? "commit" : "commits"} on no live remote branch${where}`);
    }
  }
  if (unfetched > 0) out.push(`  (${unfetched} live remote heads aren't fetched and might hold some of these commits)`);

  for (const stash of lines(await git("stash", "list", "--format=%gd %cr: %gs"))) {
    needsYou++;
    out.push(`  ${stash}`);
  }
  const pushed = remotes.length ? `, ${saved} ${saved === 1 ? "branch" : "branches"} with every commit on a remote` : "";
  const merged = landed ? `, ${landed} in a merged PR whose remote branch is gone` : "";
  out.push(`  ${clean} clean ${clean === 1 ? "worktree" : "worktrees"}${pushed}${merged}`);
  return out;
}

/** Every commit the tips reach that no pushed commit does, with its parents, from one git call */
async function unpushedParents(path, tips, pushed) {
  if (tips.length === 0) return new Map();
  const revisions = [...tips, ...[...pushed].map((sha) => `^${sha}`)];
  const listed = await run("git", ["-C", path, "rev-list", "--parents", "--stdin"], `${revisions.join("\n")}\n`);
  if (listed === undefined) return undefined;
  return new Map(lines(listed).map((entry) => {
    const [sha, ...above] = entry.split(" ");
    return [sha, above];
  }));
}

function countFrom(tip, parents) {
  const reached = new Set(parents.has(tip) ? [tip] : []);
  for (const sha of reached) {
    for (const parent of parents.get(sha)) if (parents.has(parent)) reached.add(parent);
  }
  return reached.size;
}

// A squash merge that deletes its branch leaves the local one on no live head. Only a merged PR that
// holds the local tip counts, so a lookup that fails reports the branch as unpushed. The tip isn't always the
// PR's head: the PR can gain commits, like a merge of its base, after the last pull.
async function mergedCommits(path, names) {
  const commits = new Map();
  if (options["no-gh"]) return commits;
  for (let start = 0; start < names.length; start += 50) {
    const batch = names.slice(start, start + 50);
    const fields = batch.map((name, index) => `b${index}: pullRequests(headRefName: ${JSON.stringify(name)}, states: MERGED, last: 5) { nodes { headRefOid commits(last: 100) { nodes { commit { oid } } } } }`);
    const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields.join(" ")} } }`;
    const json = await run("gh", ["api", "graphql", "-F", "owner={owner}", "-F", "name={repo}", "-f", `query=${query}`], undefined, path);
    try {
      const repository = JSON.parse(json).data.repository;
      batch.forEach((name, index) => commits.set(name, repository[`b${index}`].nodes.flatMap((pr) => [pr.headRefOid, ...pr.commits.nodes.map(({ commit }) => commit.oid)])));
    } catch {
      continue;
    }
  }
  return commits;
}
