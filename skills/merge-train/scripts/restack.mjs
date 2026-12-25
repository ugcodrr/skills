#!/usr/bin/env node
// Prints the commands that move a stacked PR onto its parent's base after the parent squash-merged. Prints
// only: the force-push rewrites a pushed branch, so the user approves it before anything runs.
//
//   node restack.mjs <child pr>
//
// It finds the parent in .agents/merge-train/state.json (from a merge-train.mjs run made while the parent was
// open), or from the child's base branch, the one before GitHub retargeted it included. The squash commit doesn't contain
// the parent's own commits, so the rebase needs the parent's old tip, which GitHub keeps on the merged PR.
// Exits 0 when it printed the restack or there's nothing to do, 2 when it couldn't check.
import { fail, gh, git, isAncestor, login, readState, remoteHeads, repoContext, scratchWorktree, sh, short } from "./lib.mjs";

const child = Number(process.argv[2]?.replace(/^#/, ""));
if (!Number.isInteger(child) || child <= 0) fail("usage: restack.mjs <child pr>");

const { repo, remote, defaultBranch, settings, stateDir } = repoContext();
const state = readState(stateDir);
const now = gh("pr", "view", String(child), "--repo", repo, "--json", "number,headRefName,headRefOid,baseRefName,state,author,isCrossRepository");
if (now.state !== "OPEN") {
  console.log(`#${child} is ${now.state.toLowerCase()}, so there's nothing to restack.`);
  process.exit(0);
}

const [owner, name] = repo.split("/");
const timeline = (number, types, fields) => {
  const query = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){timelineItems(last:100,itemTypes:[${types}]){nodes{${fields}}}}}}`;
  return gh("api", "graphql", "-f", `query=${query}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${number}`).data.repository.pullRequest.timelineItems.nodes;
};
const earlierBase = () =>
  timeline(child, "AUTOMATIC_BASE_CHANGE_SUCCEEDED_EVENT,BASE_REF_CHANGED_EVENT", "... on AutomaticBaseChangeSucceededEvent{oldBase} ... on BaseRefChangedEvent{previousRefName}")
    .map((change) => change.oldBase ?? change.previousRefName)
    .findLast((base) => base !== defaultBranch);

let parentNumber = state?.prs[child]?.parent;
const findParentBranch = () => (now.baseRefName === defaultBranch ? earlierBase() : now.baseRefName);
const parentBranch = parentNumber ? undefined : findParentBranch();
if (parentBranch) {
  // A branch name can have older closed PRs and same-named fork PRs: the live parent is the open one, else the newest merged
  const candidates = gh("pr", "list", "--repo", repo, "--state", "all", "--head", parentBranch, "--limit", "20", "--json", "number,state,isCrossRepository").filter((pr) => !pr.isCrossRepository);
  parentNumber = (candidates.find((pr) => pr.state === "OPEN") ?? candidates.find((pr) => pr.state === "MERGED"))?.number;
}
if (!parentNumber) fail(`#${child} has no stack parent in ${state ? `state.json (${state.generatedAt})` : "state.json (none yet)"} or in its base branches, now ${now.baseRefName}`);

const parent = gh("pr", "view", String(parentNumber), "--repo", repo, "--json", "number,state,mergedAt,mergeCommit,headRefOid,baseRefName");
if (parent.state !== "MERGED") {
  console.log(`#${parentNumber} (the parent) is ${parent.state.toLowerCase()}, not merged. Nothing to restack yet.`);
  process.exit(0);
}

const oldTip = parent.headRefOid ?? state?.prs[parentNumber]?.head;
const branch = now.headRefName;
// A parent low in a taller stack merged into the PR below it. Once that branch is gone too, only the default is left
const target = remoteHeads(remote).has(parent.baseRefName) ? parent.baseRefName : defaultBranch;
const base = `${remote}/${target}`;
sh("git", ["fetch", "--quiet", remote, `+refs/heads/${target}:refs/remotes/${base}`, `+refs/pull/${child}/head:refs/pr/${child}`, `+refs/pull/${parentNumber}/head:refs/pr/${parentNumber}`]);
const head = `refs/pr/${child}`;

if (isAncestor(oldTip, base)) {
  console.log(`#${parentNumber} merged with its commits kept (a merge commit), so #${child} needs no rebase.`);
  if (now.baseRefName !== target) console.log(`Retarget it, with the user's OK: gh pr edit ${child} --repo ${repo} --base ${target}`);
  process.exit(0);
}

// Restacked: it sits on the squash commit or the base's tip, and shares nothing with the parent that the base lacks.
// A merge means it may have only merged the base, and still carry commits the parent has since rewritten
const onBase = [parent.mergeCommit?.oid, base].some((commit) => commit && isAncestor(commit, head));
const hasMerges = git("rev-list", "--count", "--merges", `${base}..${head}`) !== "0";
if (onBase && !hasMerges && isAncestor(git("merge-base", oldTip, head), base)) {
  console.log(`#${child} is already restacked onto ${base}, so there's nothing to push. Its commits, which should all be its own:\n${git("log", "--oneline", `${base}..${head}`).replace(/^/gm, "  ")}`);
  if (now.baseRefName !== target) console.log(`Retarget it, with the user's OK: gh pr edit ${child} --repo ${repo} --base ${target}`);
  process.exit(0);
}

// A child cut before the parent was force-pushed still holds the commits that push replaced, and moving them
// would bring back what the parent dropped
const pushes = timeline(parentNumber, "HEAD_REF_FORCE_PUSHED_EVENT", "... on HeadRefForcePushedEvent{beforeCommit{oid}}");
const hasCommit = (sha) => sh("git", ["cat-file", "-e", `${sha}^{commit}`], { allowFail: true }).status === 0;
const replacedTips = [];
for (const sha of pushes.map((push) => push.beforeCommit?.oid).filter(Boolean)) {
  if (hasCommit(sha) || sh("git", ["fetch", "--quiet", remote, sha], { allowFail: true }).status === 0) replacedTips.push(sha);
  else console.log(`Couldn't fetch ${short(sha)}, which a force-push replaced on #${parentNumber}. Check the list below for commits that #${parentNumber} dropped.`);
}
const inherited = [`${oldTip}..${head}`, `^${base}`];
const own = [...inherited, ...replacedTips.map((sha) => `^${sha}`)];

// The rebase drops merge commits (the parent merged up into the child), so list only what it replays
const ownCommits = git("log", "--oneline", "--no-merges", ...own);
const ownShas = new Set(git("rev-list", "--no-merges", ...own).split("\n"));
const replacedCommits = git("log", "--format=%H %h %s", "--no-merges", ...inherited).split("\n").filter((line) => line && !ownShas.has(line.split(" ")[0])).map((line) => line.slice(line.indexOf(" ") + 1));
// A child that merged the base itself carries base commits a rebase would replay, so pick its own instead
const mergedBase = git("rev-list", "--count", "--no-merges", `${oldTip}..${head}`) !== git("rev-list", "--count", "--no-merges", `${oldTip}..${head}`, `^${base}`);
const picks = git("rev-list", "--reverse", "--topo-order", "--no-merges", ...own).split("\n").map(short).join(" ");
const verify = settings.verify ?? "<the project's verify command>";
const temp = scratchWorktree(`restack-${repo.replace("/", "-")}-${child}`);
const mine = now.author.login === login() && !now.isCrossRepository;

console.log(`#${child} (${branch}) sits on #${parentNumber}, which merged ${parent.mergedAt.slice(0, 10)}. Old parent tip: ${short(oldTip)}.`);
console.log(`Its own commits, which the restack keeps:\n${(ownCommits || "(none)").replace(/^/gm, "  ")}\n`);
if (replacedCommits.length > 0) {
  console.log(`Left out, because a force-push took them off #${parentNumber} after this PR branched. If one was moved here on purpose, add it to the cherry-pick:\n${replacedCommits.join("\n").replace(/^/gm, "  ")}\n`);
}
if (!picks) fail(`#${child} has no commits of its own, so moving it would leave an empty PR. If it needs a commit from the list above, cherry-pick that onto ${base}. Otherwise the user can close it`);
if (!mine) {
  console.log(`#${child} is ${now.author.login}'s${now.isCrossRepository ? ", from a fork" : ""}: report the restack to them, don't push it.`);
  process.exit(0);
}
console.log("Ask the user before running these: the push rewrites a pushed branch.\n");
console.log(
  [
    ...(mergedBase || replacedCommits.length > 0
      ? [`git worktree add --detach ${temp} ${base}`, `git -C ${temp} cherry-pick ${picks}`]
      : [`git worktree add --detach ${temp} ${now.headRefOid}`, `git -C ${temp} rebase --onto ${base} ${oldTip}`]),
    `git -C ${temp} log --oneline ${base}..HEAD   # should list only the commits above`,
    `(cd ${temp} && ${verify})`,
    `git -C ${temp} push --force-with-lease=refs/heads/${branch}:${now.headRefOid} ${remote} HEAD:refs/heads/${branch}`,
    ...(now.baseRefName === target ? [] : [`gh pr edit ${child} --repo ${repo} --base ${target}`]),
    `git worktree remove ${temp}`,
  ].join("\n"),
);
if (sh("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { allowFail: true }).status === 0) {
  console.log(`\nThe local branch ${branch} still has the old commits. After the push, in its checkout: git rebase --onto ${remote}/${branch} ${now.headRefOid}`);
}

const upper = gh("pr", "list", "--repo", repo, "--state", "open", "--base", branch, "--json", "number,headRefName");
if (upper.length > 0) {
  console.log(`\nStacked on #${child}, and needing the same move once it's pushed (each its own OK):`);
  for (const pr of upper) console.log(`  #${pr.number} ${pr.headRefName}: git rebase --onto ${remote}/${branch} ${now.headRefOid}, then push --force-with-lease the same way`);
}
