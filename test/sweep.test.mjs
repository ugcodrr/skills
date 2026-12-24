import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const SWEEP = fileURLToPath(new URL("../skills/worktree-sweep/scripts/sweep.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "sweep-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

// The user's git config could ask for signed commits
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: scratch, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

test("sweep offers to delete only the refs whose commit is kept elsewhere", () => {
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "on main");
  git("update-ref", "refs/backup/kept", "HEAD");
  git("switch", "-q", "--detach");
  git("commit", "-q", "--allow-empty", "-m", "only here");
  git("update-ref", "refs/backup/alone", "HEAD");
  git("tag", "-a", "-m", "tag", "v1");
  git("update-ref", "refs/backup/alone-tag", "refs/tags/v1");
  git("tag", "-d", "v1");
  git("switch", "-q", "main");
  const { stdout, stderr } = spawnSync(process.execPath, [SWEEP, "--list", "refs/backup"], { cwd: scratch, encoding: "utf8" });
  assert.equal(stdout, "refs/backup/kept\n", stderr);
});
