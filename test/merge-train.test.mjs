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

test("merge-train sees a failed check past the 100 that gh pr list returns", () => {
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "main");
  git("init", "-q", "--bare", remote);
  git("remote", "add", "origin", remote);
  git("switch", "-qc", "feat");
  git("commit", "-q", "--allow-empty", "-m", "feat");
  git("push", "-q", "origin", "main", "feat", "feat:refs/pull/1/head");

  const checks = Array.from({ length: 101 }, (_, i) => ({ name: `check ${i + 1}`, status: "COMPLETED", conclusion: i === 100 ? "FAILURE" : "SUCCESS" }));
  const pr = { number: 1, title: "feat", author: { login: "me" }, headRefName: "feat", baseRefName: "main", headRefOid: git("rev-parse", "HEAD"), isDraft: false, isCrossRepository: false };
  const answers = {
    "repo view": { nameWithOwner: "acme/api", defaultBranchRef: { name: "main" } },
    "pr list": [{ ...pr, statusCheckRollup: checks.slice(0, 100) }],
    "pr view": { statusCheckRollup: checks },
  };
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), `#!/usr/bin/env node\nconsole.log(JSON.stringify(${JSON.stringify(answers)}[process.argv.slice(2, 4).join(" ")]));\n`, { mode: 0o755 });

  const { stdout, stderr } = spawnSync(process.execPath, [MERGE_TRAIN, "--only", "1"], { cwd: repo, env, encoding: "utf8" });
  assert.match(stdout, /failing: check 101/i, stderr);
});
