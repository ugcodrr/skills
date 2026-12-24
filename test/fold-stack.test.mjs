import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../skills/merge-train/scripts/fold-stack.mjs", import.meta.url));

const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Zoë",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

test("fold-stack --apply folds across a merge and keeps messages, the top's tree and a branch at the base", (t) => {
  const repo = mkdtempSync(join(tmpdir(), "fold-stack-test-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();
  const commit = (message, file, text) => {
    writeFileSync(join(repo, file), text);
    git("add", ".");
    git("commit", "-qm", message);
  };

  git("init", "-q", "-b", "main");
  commit("base", "base.txt", "base\n");
  git("branch", "at-base");
  git("switch", "-qc", "parent");
  commit("feat: naïve 日本語\n\nÜnïcode body.", "parent.txt", "wrong\n");
  git("switch", "-qc", "child");
  commit("feat: child 👩‍🚀", "child.txt", "child\n");
  git("switch", "-q", "parent");
  commit("feat: more", "more.txt", "more\n");
  git("switch", "-q", "child");
  git("merge", "-q", "--no-edit", "parent");
  commit("fixup! feat: naïve 日本語", "parent.txt", "right\n");
  const before = { tree: git("rev-parse", "child^{tree}"), message: git("log", "-1", "--format=%an%n%B", "parent~1"), base: git("rev-parse", "at-base") };

  const { status, stderr } = spawnSync(process.execPath, [SCRIPT, "--base", "main", "at-base", "parent", "child", "--apply"], { cwd: repo, env, encoding: "utf8" });

  assert.equal(status, 0, stderr);
  assert.equal(git("show", "parent:parent.txt"), "right");
  assert.equal(git("log", "-1", "--format=%an%n%B", "parent~1"), before.message);
  assert.equal(git("rev-parse", "child^{tree}"), before.tree);
  assert.equal(git("rev-parse", "child^2"), git("rev-parse", "parent"));
  assert.equal(git("log", "-1", "--format=%s", "child^"), "feat: child 👩‍🚀");
  assert.equal(git("rev-parse", "at-base"), before.base);
});
