import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  git("update-ref", "refs/backup/2026-01-02/kept", "HEAD");
  git("update-ref", "refs/tool/live/kept", "HEAD");
  git("update-ref", "refs/tool/tmp/1/kept", "HEAD");
  mkdirSync(join(scratch, ".agents"));
  writeFileSync(join(scratch, ".agents/worktree-sweep.json"), JSON.stringify({ tempRefs: ["refs/tool/tmp/"] }));
  const takes = (group) => {
    const { stdout, stderr } = spawnSync(process.execPath, [SWEEP, "--list", group], { cwd: scratch, encoding: "utf8" });
    return stdout || stderr;
  };
  assert.equal(takes("refs/backup"), "refs/backup/2026-01-02/kept\nrefs/backup/kept\n");
  assert.equal(takes("refs/tool/tmp"), "refs/tool/tmp/1/kept\n");
});
