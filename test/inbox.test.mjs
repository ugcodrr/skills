import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const INBOX = fileURLToPath(new URL("../skills/inbox/scripts/inbox-facts.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "inbox-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const bin = join(scratch, "bin");
const repo = join(scratch, "repo");
const env = { ...process.env, HOME: scratch, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function commitOn(branch) {
  git("switch", "-qc", branch, "main");
  git("commit", "-q", "--allow-empty", "-m", branch);
  return git("rev-parse", "HEAD");
}

test("inbox counts a branch as merged when its PR gained commits after the last pull", () => {
  mkdirSync(repo);
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "main");
  git("init", "-q", "--bare", "../remote.git");
  git("remote", "add", "origin", "../remote.git");
  git("push", "-q", "origin", "main");
  const pushed = commitOn("updated-on-github");
  commitOn("never-pushed");

  const headRefOid = "f".repeat(40);
  const commits = { nodes: [pushed, headRefOid].map((oid) => ({ commit: { oid } })) };
  const merged = { data: { repository: { b0: { nodes: [{ headRefOid, commits }] }, b1: { nodes: [{ headRefOid, commits }] } } } };
  mkdirSync(bin);
  // Only the merged-PR lookup gets an answer, since the PR searches aren't under test
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env node
if (!process.argv.some((arg) => arg.includes("states: MERGED"))) process.exit(1);
console.log(${JSON.stringify(JSON.stringify(merged))});
`,
    { mode: 0o755 },
  );
  const { stdout, stderr } = spawnSync(process.execPath, [INBOX, repo], { cwd: repo, env, encoding: "utf8" });
  assert.match(stdout, /branch never-pushed at \w+: 1 commit on no live remote branch/, stderr);
  assert.doesNotMatch(stdout, /branch updated-on-github/);
});
