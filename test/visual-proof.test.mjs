import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "visual-proof-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

const env = {
  ...process.env,
  HOME: scratch,
  XDG_CACHE_HOME: join(scratch, "cache"),
  PATH: `${join(scratch, "bin")}:${process.env.PATH}`,
  PW_DIR: join(scratch, "pw"),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};
const SCRIPTS = { "diff-proof": "diff-proof/scripts/diff-proof.mjs", "pr-visuals": "pr-visuals/scripts/pr-shots.mjs" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const run = (skill, cwd, args, extraEnv) =>
  spawnSync(process.execPath, [fileURLToPath(new URL(`../skills/${SCRIPTS[skill]}`, import.meta.url)), "--out", "out", ...args], { cwd, env: { ...env, ...extraEnv }, encoding: "utf8" });

function write(path, text, mode) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });
}

test("diff-proof compares numbers a double can't hold by their exact value", () => {
  const cases = {
    "long ids": ['{"id":1234567890123456789}', '{"id":1234567890123456780}', "`(whole)` 1234567890123456789 → 1234567890123456780"],
    "one past 2^53": ['{"id":9007199254740993}', '{"id":9007199254740992}', "`(whole)` 9007199254740993 → 9007199254740992"],
    "long decimals": ["[0.1234567890123456789]", "[0.1234567890123456780]", "1 of 1 items differ"],
    overflow: ["[1e400]", "[null]", "1 of 1 items differ"],
    "number to string": ['{"id":1234567890123456789}', '{"id":"1234567890123456789"}', '`(whole)` 1234567890123456789 → "1234567890123456789"'],
    "digits in strings": ['{"s":"\\" 1234567890123456789"}', '{"s":"\\\\ 1234567890123456780"}', '`(whole)` "\\" 1234567890123456789" → "\\\\ 1234567890123456780"'],
    spelling: ["[1e2, 1.50, 1000000000000000000000, 1234567890123456789]", "[100, 1.5, 1e21, 1234567890123456789.0]", "JSON identical (4 items)."],
  };
  const cwd = join(scratch, "json");
  const names = Object.keys(cases);
  names.forEach((name, i) => {
    write(join(cwd, "base", `${i}.json`), cases[name][0]);
    write(join(cwd, "head", `${i}.json`), cases[name][1]);
  });
  const probes = names.map((name, i) => ({ name, kind: "json", run: `cat ${i}.json` }));
  probes.push({ name: "json file", kind: "files", run: 'cp 0.json "$DIFF_PROOF_OUT/ids.json"' });
  write(join(cwd, ".agents/diff-proof.json"), JSON.stringify({ probes }));
  const { stdout, stderr } = run("diff-proof", cwd, ["--base", "base", "--head", "head"]);
  for (const name of names) {
    const section = stdout.split(`## ${name}: `)[1]?.split("\n## ")[0] ?? stderr;
    assert.ok(section.includes(cases[name][2]), `${name}: ${section}`);
  }
  assert.match(stdout, /`ids\.json`: 1 paths differ: `id` 1234567890123456789 → 1234567890123456780/);
});

// Captures fail on purpose: the tests below cover the checkouts and builds, which finish first
write(
  join(scratch, "pw/node_modules/playwright/index.js"),
  `exports.chromium = { launch: async () => ({ newContext: async () => { throw new Error("no browser here"); }, close: async () => {} }) };\n`,
);

function commit(repo, text) {
  write(join(repo, "src.txt"), `${text}\n`);
  git(repo, "add", ".");
  git(repo, "commit", "-qm", text);
  return git(repo, "rev-parse", "HEAD");
}

function writeShots(checkout) {
  write(join(checkout, "out/shots.json"), JSON.stringify({ shots: [{ name: "home", path: "dist.txt" }] }));
}

/** A repo with one commit whose build copies src.txt to dist.txt; its settings aren't committed */
function newRepo(name) {
  const repo = join(scratch, name);
  git(scratch, "init", "-q", "-b", "main", repo);
  write(join(repo, ".gitignore"), ".agents\ndist.txt\nout\n");
  commit(repo, "main");
  const build = "cp src.txt dist.txt";
  write(join(repo, ".agents/diff-proof.json"), JSON.stringify({ build, probes: [{ name: "dist", run: "cat dist.txt" }] }));
  write(join(repo, ".agents/pr-visuals.json"), JSON.stringify({ build }));
  writeShots(repo);
  return repo;
}

/** The file the build left in the head's managed worktree */
function headBuild(skill, repoName) {
  const cache = join(scratch, "cache", skill);
  const folder = readdirSync(cache).find((name) => name.startsWith(`${repoName}-`));
  return join(cache, folder, "head", "dist.txt");
}

for (const skill of Object.keys(SCRIPTS)) {
  test(`${skill} --no-build rebuilds a worktree last built at another commit, and only then`, () => {
    const name = `stale-${skill}`;
    const repo = newRepo(name);
    for (const branch of ["a", "b"]) {
      git(repo, "switch", "-qc", branch, "main");
      commit(repo, `branch ${branch}`);
    }
    const runHead = (...args) => run(skill, repo, ["--base", "main", "--head", ...args]);
    runHead("a");
    runHead("b");
    const { stderr } = runHead("a", "--no-build");
    const built = headBuild(skill, name);
    assert.equal(readFileSync(built, "utf8"), "branch a\n");
    assert.match(stderr, /building head despite --no-build/);
    assert.doesNotMatch(stderr, /building base/);

    writeFileSync(built, "rebuilt by hand\n");
    assert.doesNotMatch(runHead("a", "--no-build").stderr, /building/);
    assert.equal(readFileSync(built, "utf8"), "rebuilt by hand\n");
  });
}

for (const skill of Object.keys(SCRIPTS)) {
  test(`${skill} reads the main checkout's settings from a linked worktree`, () => {
    const repo = newRepo(`linked-${skill}`);
    const linked = join(scratch, `linked-${skill}-worktree`);
    git(repo, "worktree", "add", "-q", "-b", "feat", linked);
    commit(linked, "mine");
    writeShots(linked);
    run(skill, linked, ["--base", "main"]);
    assert.ok(existsSync(join(linked, "dist.txt")), "the settings' build didn't run");
  });
}

write(join(scratch, "bin/gh"), `#!/bin/sh\nprintf '%s' "$FAKE_PR"\n`, 0o755);

/** A clone whose origin is a fork of the upstream repo, on a branch that adds one commit to `start` */
function newFork(name, { origin, upstream, start, upstreamName = "upstream" }) {
  const repo = newRepo(name);
  const commits = { old: git(repo, "rev-parse", "HEAD"), later: commit(repo, "someone else's change") };
  git(repo, "switch", "-qc", "feat", commits[start]);
  const head = commit(repo, "mine");
  for (const [remote, owner, main] of [["origin", "me", origin], [upstreamName, "acme", upstream]]) {
    const bare = join(scratch, owner, `${name}.git`);
    git(scratch, "init", "-q", "--bare", "-b", "main", bare);
    git(repo, "remote", "add", remote, bare);
    git(repo, "push", "-q", remote, `${commits[main]}:refs/heads/main`);
  }
  git(repo, "push", "-q", upstreamName, "feat:refs/pull/1/head");
  const pr = JSON.stringify({ number: 1, url: `https://github.com/Acme/${name}/pull/1`, headRefName: "feat", headRefOid: head, baseRefName: "main" });
  return { repo, later: commits.later, env: { FAKE_PR: pr } };
}

function assertBase(skill, repo, args, expected, extraEnv) {
  const { stdout, stderr } = run(skill, repo, args, extraEnv);
  const readme = join(repo, "out/README.md");
  const report = skill === "diff-proof" ? stdout : existsSync(readme) ? readFileSync(readme, "utf8") : "";
  const base = report.match(/^(?:- base: |Before: \S+ at )(\w+)/m)?.[1];
  assert.ok(base && expected.startsWith(base), `base ${base}, expected ${expected}\n${stderr}`);
}

for (const skill of Object.keys(SCRIPTS)) {
  for (const [name, setup] of [
    ["the fork's main is behind", { origin: "old", upstream: "later", start: "later" }],
    ["the fork's main is ahead", { origin: "later", upstream: "old", start: "later" }],
  ]) {
    test(`${skill} compares with where the branch started when ${name}`, () => {
      const { repo, later } = newFork(`${skill}-${setup.origin}`, setup);
      assertBase(skill, repo, [], later);
    });
  }
}

test("pr-visuals takes a PR's base from the remote the PR lives on, whatever its name", () => {
  const { repo, later, env: extraEnv } = newFork("named", { origin: "old", upstream: "later", start: "later", upstreamName: "acme" });
  assertBase("pr-visuals", repo, ["--pr", "1"], later, extraEnv);
});
