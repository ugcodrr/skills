import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const REVIEW_THREADS = fileURLToPath(new URL("../skills/review-replies/scripts/review-threads.mjs", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "review-threads-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

const bin = join(scratch, "bin");
const repo = join(scratch, "repo");
const remote = join(scratch, "acme/api.git");
const env = { ...process.env, HOME: scratch, PATH: `${bin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

test("review-threads goes by the last person in a thread, whatever a bot adds after", () => {
  mkdirSync(repo);
  mkdirSync(bin);
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "main");
  git("init", "-q", "--bare", remote);
  git("remote", "add", "origin", remote);
  git("push", "-q", "origin", "main", "main:refs/pull/1/head");

  const thread = (...speakers) => ({
    isResolved: false,
    isOutdated: false,
    path: `${speakers.join("-")}.js`,
    line: 1,
    comments: {
      nodes: speakers.map((login, i) => ({ author: { login, __typename: login === "helper" ? "Bot" : "User" }, body: "text", createdAt: `2026-01-0${i + 1}T00:00:00Z`, url: "https://example.com", diffHunk: "" })),
    },
  });
  const pr = {
    number: 1,
    title: "t",
    url: "https://example.com/1",
    headRefName: "feat",
    headRefOid: git("rev-parse", "HEAD"),
    isCrossRepository: false,
    author: { login: "me" },
    reviews: { nodes: [] },
    comments: { nodes: [] },
    timelineItems: { nodes: [] },
    reviewThreads: { nodes: [thread("helper", "ann", "helper"), thread("ann"), thread("ann", "me", "helper"), thread("ann", "me"), thread("helper")] },
  };
  const answers = { repo: "acme/api", api: JSON.stringify({ data: { repository: { pullRequest: pr } } }) };
  writeFileSync(join(bin, "gh"), `#!/usr/bin/env node\nconsole.log(${JSON.stringify(answers)}[process.argv[2]]);\n`, { mode: 0o755 });

  const { stderr } = spawnSync(process.execPath, [REVIEW_THREADS, "1"], { cwd: repo, env, encoding: "utf8" });
  assert.equal(stderr, "");
  const listed = readFileSync(join(repo, ".agents/review-replies/1.threads.md"), "utf8");
  assert.deepEqual(listed.match(/(?<=^## T\d `)[^:]+/gm), ["helper-ann-helper.js", "ann.js"]);
  assert.match(listed, /2 thread\(s\) waiting on the reviewer/);
});
