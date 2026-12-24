import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const scratch = mkdtempSync(join(tmpdir(), "false-clean-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

// The user's git config and ~/.agents settings would change what the scripts print
const env = {
  ...process.env,
  HOME: scratch,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};
const script = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const run = (cwd, path, ...args) => spawnSync(process.execPath, [script(path), ...args], { cwd, env, encoding: "utf8" });

function commit(repo, path) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), `${path}\n`);
  git(repo, "add", ".");
  git(repo, "commit", "-qm", `add ${path}`);
}

function newRepo(name) {
  const repo = join(scratch, name);
  git(scratch, "init", "-q", "-b", "main", repo);
  commit(repo, "README.md");
  return repo;
}

const CHECK_DIFF = "skills/self-review/scripts/check-diff.mjs";
const server = newRepo("server");
git(server, "switch", "-qc", "feat/x");
commit(server, "feature.txt");
git(server, "switch", "-q", "main");

function clone(name, ...args) {
  git(scratch, "clone", "-q", ...args, `file://${server}`, name);
  return join(scratch, name);
}

for (const [name, checkout] of [
  ["checkout", ["checkout", "-q", "feat/x"]],
  ["checkout-track", ["checkout", "-qb", "feat/x", "--track", "origin/feat/x"]],
]) {
  test(`check-diff compares a pushed branch with main, not its own remote copy (${name})`, () => {
    const repo = clone(name);
    git(repo, ...checkout);
    const { stdout } = run(repo, CHECK_DIFF);
    assert.match(stdout, /^base: (origin\/)?main /m);
    assert.match(stdout, /^files: 1 changed/m);
  });
}

test("check-diff exits 2 when a branch's own remote copy is the only base left", () => {
  const repo = clone("single", "--single-branch", "--branch", "feat/x");
  const { status, stderr } = run(repo, CHECK_DIFF);
  assert.equal(status, 2);
  assert.match(stderr, /--base/);
});

test("check-diff compares main with its remote copy when no remote HEAD is set", () => {
  const remote = join(scratch, "remote.git");
  git(scratch, "init", "-q", "--bare", remote);
  const repo = newRepo("no-remote-head");
  git(repo, "remote", "add", "origin", remote);
  git(repo, "push", "-q", "-u", "origin", "main");
  commit(repo, "unpushed.txt");
  git(repo, "branch", "next");
  const { stdout } = run(repo, CHECK_DIFF);
  assert.match(stdout, /^base: origin\/main /m);
  assert.match(stdout, /^files: 1 changed/m);
});

test("check-diff asks for a base when it can't tell that this is the default branch", () => {
  const remote = join(scratch, "trunk.git");
  git(scratch, "init", "-q", "--bare", remote);
  const repo = newRepo("trunk");
  git(repo, "branch", "-m", "trunk");
  git(repo, "remote", "add", "origin", remote);
  git(repo, "push", "-q", "-u", "origin", "trunk");
  commit(repo, "unpushed.txt");
  git(repo, "branch", "next");
  const { status, stderr } = run(repo, CHECK_DIFF);
  assert.equal(status, 2);
  assert.match(stderr, /--base/);
});

test("check-diff finds the main checkout's uncommitted settings from a linked worktree", () => {
  const repo = newRepo("settings");
  mkdirSync(join(repo, ".agents"));
  writeFileSync(join(repo, ".agents/self-review.json"), JSON.stringify({ deny: [{ pattern: "linked" }] }));
  const linked = join(scratch, "linked");
  git(repo, "worktree", "add", "-q", "-b", "feat/linked", linked);
  commit(linked, "linked.txt");
  const { status, stdout } = run(linked, CHECK_DIFF, "--base", "main");
  assert.equal(status, 1);
  assert.match(stdout, /^ERROR\s+linked\.txt:1/m);
});

test("check-diff still compares the default branch with its remote copy", () => {
  const repo = clone("default", "--single-branch");
  commit(repo, "unpushed.txt");
  const { stdout } = run(repo, CHECK_DIFF);
  assert.match(stdout, /^base: origin\/main /m);
  assert.match(stdout, /^files: 1 changed/m);
});
