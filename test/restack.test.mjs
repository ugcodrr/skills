import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const RESTACK = fileURLToPath(new URL("../skills/merge-train/scripts/restack.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "restack-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const repo = join(scratch, "repo");
const bin = join(scratch, "bin");
const env = {
  ...process.env,
  PATH: `${bin}:${process.env.PATH}`,
  XDG_CACHE_HOME: join(scratch, "cache"),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};
const git = (...args) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const add = (...files) => {
  for (const file of files) writeFileSync(join(repo, file), `${file}\n`);
  git("add", ".");
};

/** A gh that answers restack.mjs's calls: #1 is the merged parent and #2 its open child. */
function fakeGh({ parent, child, squash, replaced, base = "parent" }) {
  const author = { login: "me" };
  const answers = {
    "repo view": { nameWithOwner: "acme/api", defaultBranchRef: { name: "main" } },
    "pr view 1": { number: 1, state: "MERGED", mergedAt: "2026-01-02T00:00:00Z", mergeCommit: { oid: squash }, headRefOid: parent, baseRefName: "main" },
    "pr view 2": { number: 2, headRefName: "child", headRefOid: child, baseRefName: base, state: "OPEN", author, isCrossRepository: false },
    "pr list --head": [{ number: 1, state: "MERGED", isCrossRepository: false }],
    "pr list --base": [],
    "force-pushes": replaced.map((oid) => ({ beforeCommit: { oid } })),
    "base changes": [{ previousRefName: "main" }, { oldBase: "parent" }],
  };
  const source = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.join(" ").startsWith("api user")) { console.log("me"); process.exit(); }
let key = args.slice(0, 2).join(" ");
if (key === "pr view") key += " " + args[2];
if (key === "pr list") key += args.includes("--head") ? " --head" : " --base";
const answers = ${JSON.stringify(answers)};
const nodes = answers[args.some((arg) => arg.includes("BASE_REF_CHANGED_EVENT")) ? "base changes" : "force-pushes"];
console.log(JSON.stringify(key === "api graphql" ? { data: { repository: { pullRequest: { timelineItems: { nodes } } } } } : answers[key]));
`;
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "gh"), source);
  chmodSync(join(bin, "gh"), 0o755);
}

const restack = () => spawnSync(process.execPath, [RESTACK, "2"], { cwd: repo, env, encoding: "utf8" });

test("restack leaves out what the parent dropped in a force-push after the child branched", () => {
  execFileSync("git", ["init", "-q", "--bare", join(scratch, "remote.git")], { env });
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", join(scratch, "remote.git"));
  add("base.txt");
  git("commit", "-qm", "base");
  git("switch", "-qc", "parent");
  add("kept.txt", "dropped.txt");
  git("commit", "-qm", "parent work");
  const before = git("rev-parse", "HEAD");
  git("switch", "-qc", "child");
  add("child.txt");
  git("commit", "-qm", "child work");
  const child = git("rev-parse", "HEAD");
  git("switch", "-q", "parent");
  git("rm", "-q", "dropped.txt");
  git("commit", "-q", "--amend", "-m", "parent work, amended");
  const parent = git("rev-parse", "HEAD");
  git("switch", "-q", "main");
  git("merge", "-q", "--squash", "parent");
  git("commit", "-qm", "parent (#1)");
  git("push", "-q", "origin", "main", `${parent}:refs/pull/1/head`, `${child}:refs/pull/2/head`);
  const squash = git("rev-parse", "HEAD");
  fakeGh({ parent, child, squash, replaced: [before] });

  const { status, stdout, stderr } = restack();
  assert.equal(status, 0, stderr);
  assert.match(stdout, /force-push.*\n +\w+ parent work$/m);
  assert.match(stdout, new RegExp(`local branch child .*git rebase --onto origin/child ${child}$`, "m"));

  // GitHub moves the child to main once the parent's branch is deleted, and a new plan then records no parent
  fakeGh({ parent, child, squash, replaced: [before], base: "main" });
  const retargeted = restack();
  assert.equal(retargeted.status, 0, retargeted.stderr);
  assert.match(retargeted.stdout, /^#2 \(child\) sits on #1,/m);

  const move = stdout.split("\n").filter((line) => /^git (worktree add|-C \S+ (rebase|cherry-pick)) /.test(line));
  assert.equal(move.length, 2, stdout);
  for (const line of move) git(...line.split(" ").slice(1));
  const moved = join(env.XDG_CACHE_HOME, "merge-train", "restack-acme-api-2");
  assert.equal(git("-C", moved, "log", "--format=%s", "origin/main..HEAD"), "child work");
  assert.equal(git("-C", moved, "ls-tree", "--name-only", "HEAD"), "base.txt\nchild.txt\nkept.txt");

  // A child with nothing but the replaced commit: the commands would push an empty PR
  git("push", "-q", "-f", "origin", `${before}:refs/pull/2/head`);
  fakeGh({ parent, child: before, squash, replaced: [before, "1".repeat(40)] });
  const empty = restack();
  assert.equal(empty.status, 2, empty.stdout);
  assert.match(empty.stdout, /^Couldn't fetch 111111111,/m);
  assert.match(empty.stdout, /^ +\w+ parent work$/m);
  assert.doesNotMatch(empty.stdout, /git -C/);
});
