import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const SKILL_LINT = fileURLToPath(new URL("../skills/skill-lint/scripts/skill-lint.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "skill-lint-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

// The user's git config could ask for signed commits
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, env, stdio: "ignore" });
const lint = (cwd, ...args) => spawnSync(process.execPath, [SKILL_LINT, ...args], { cwd, encoding: "utf8" });

function writeSkill(repo, folder = "skills") {
  mkdirSync(join(repo, folder, "greet"), { recursive: true });
  writeFileSync(join(repo, folder, "greet", "SKILL.md"), '---\nname: greet\ndescription: Greet someone. Use it for "say hi".\n---\n\nSay hi to Acme.\n');
}

test("skill-lint uses the main checkout's deny list from a worktree", () => {
  const repo = join(scratch, "repo");
  writeSkill(repo);
  git(repo, "init", "-q");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "add a skill");
  mkdirSync(join(repo, ".agents"));
  writeFileSync(join(repo, ".agents", "skill-lint.json"), '{ "deny": ["acme"] }');
  const worktree = join(scratch, "worktree");
  git(repo, "worktree", "add", "-q", worktree);
  for (const checkout of [repo, worktree]) {
    const { status, stdout } = lint(checkout);
    assert.equal(status, 1, stdout);
    assert.match(stdout, /acme/i);
  }
});

test("skill-lint expects a README row for a plugin's skill but not for a project's own", () => {
  for (const [folder, warnings] of [["plugins/p/skills", 1], [".claude/skills", 0]]) {
    const repo = join(scratch, folder.replaceAll("/", "-"));
    writeSkill(repo, folder);
    git(repo, "init", "-q");
    writeFileSync(join(repo, "README.md"), "# Skills\n");
    const { stdout } = lint(repo, folder);
    assert.match(stdout, new RegExp(`${warnings} warning`), stdout);
  }
});

test("skill-lint says when there is no deny list, in a repo or outside one", () => {
  const folder = join(scratch, "plain");
  writeSkill(folder);
  const { status, stdout } = lint(folder);
  assert.equal(status, 0, stdout);
  assert.match(stdout, /^deny list: none/m);
});
