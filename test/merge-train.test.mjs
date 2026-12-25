import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const MERGE_TRAIN = fileURLToPath(new URL("../skills/merge-train/scripts/merge-train.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "merge-train-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const bin = join(scratch, "bin");
const repo = join(scratch, "repo");
const remote = join(scratch, "acme/api.git");
const env = { ...process.env, HOME: scratch, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

mkdirSync(repo);
mkdirSync(bin);
git("init", "-q", "-b", "main");
git("commit", "-q", "--allow-empty", "-m", "main");
git("init", "-q", "--bare", remote);
git("remote", "add", "origin", remote);
for (const branch of ["parent", "child"]) {
  git("switch", "-qc", branch);
  git("commit", "-q", "--allow-empty", "-m", branch);
}
git("push", "-q", "origin", "main", "parent", "child", "child:refs/pull/2/head", "parent:refs/pull/9/head");
const parentTip = git("rev-parse", "parent");

/** What merge-train says about #2, whose base branch had `merged` as the heads of its merged PRs and took in `mergedInto` PRs */
function planFor({ base, merged = [], mergedInto = 0, openParent = false, listedChecks = [], checks = listedChecks }) {
  const pr = { number: 2, title: "feat", author: { login: "me" }, headRefName: "child", baseRefName: base, headRefOid: git("rev-parse", "child"), isDraft: false, isCrossRepository: false, statusCheckRollup: listedChecks };
  const parent = { ...pr, number: 9, headRefName: "parent", baseRefName: "main", headRefOid: parentTip };
  const nodes = merged.map((headRefOid, i) => ({ number: i + 1, headRefOid, isCrossRepository: false }));
  const answers = {
    "repo view": { nameWithOwner: "acme/api", defaultBranchRef: { name: "main" } },
    "pr list": openParent ? [pr, parent] : [pr],
    "api graphql": { data: { repository: { from0: { nodes }, into0: { totalCount: mergedInto } } } },
    "pr view": { statusCheckRollup: checks },
  };
  writeFileSync(join(bin, "gh"), `#!/usr/bin/env node\nconsole.log(JSON.stringify(${JSON.stringify(answers)}[process.argv.slice(2, 4).join(" ")]));\n`, { mode: 0o755 });
  const { stdout, stderr } = spawnSync(process.execPath, [MERGE_TRAIN, "--only", "2"], { cwd: repo, env, encoding: "utf8" });
  return stdout || stderr;
}

test("merge-train sees a failed check past the 100 that gh pr list returns", () => {
  const checks = Array.from({ length: 101 }, (_, i) => ({ name: `check ${i + 1}`, status: "COMPLETED", conclusion: i === 100 ? "FAILURE" : "SUCCESS" }));
  assert.match(planFor({ base: "main", listedChecks: checks.slice(0, 100), checks }), /failing: check 101/);
});

test("merge-train doesn't send a PR into a branch that already merged", () => {
  assert.match(planFor({ base: "parent", merged: [parentTip] }), /parent already merged in #1/);
  // It moved on after the merge, or has merged before, like a develop branch
  assert.match(planFor({ base: "parent", merged: ["1".repeat(40)] }), /merges into parent/);
  assert.match(planFor({ base: "parent", merged: ["1".repeat(40), parentTip] }), /merges into parent/);
});

test("merge-train stacks a PR on its base's open PR, but not on a long-lived branch's release PR", () => {
  assert.match(planFor({ base: "parent", openParent: true }), /stacked on #9; merges into main/);
  assert.match(planFor({ base: "parent", openParent: true, merged: ["1".repeat(40)], mergedInto: 3 }), /^#2 feat: merges into parent/);
  // A feature branch used for a second PR
  assert.match(planFor({ base: "parent", openParent: true, merged: ["1".repeat(40)] }), /stacked on #9; merges into main/);
});
