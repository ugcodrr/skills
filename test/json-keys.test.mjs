import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../skills/split-threads/scripts/check-json-keys.mjs", import.meta.url));
const FILE = "en.json";

const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

const print = (value) => `${JSON.stringify(value, null, 2)}\n`;

const CASES = [
  {
    name: "drops a key one side renamed while the other added one beside it",
    base: print({ cancel: "Cancel", save: "Save", title: "Title", form: { save: "Save" } }),
    ours: print({ cancel: "Cancel", save: "Save", share: "Share", title: "Title", form: { save: "Save" } }),
    theirs: print({ cancel: "Cancel", saveChanges: "Save changes", title: "Title", form: { save: "Save" } }),
    expected: print({ cancel: "Cancel", share: "Share", saveChanges: "Save changes", title: "Title", form: { save: "Save" } }),
  },
  {
    name: "drops a whole section one side removed",
    base: print({ cancel: "Cancel", old: { a: "A", b: "B" }, title: "Title" }),
    ours: print({ cancel: "Cancel", title: "Title" }),
    theirs: print({ cancel: "Cancel", old: { a: "A", b: "B" }, share: "Share", title: "Title" }),
    expected: print({ cancel: "Cancel", title: "Title", share: "Share" }),
  },
  {
    name: "leaves the conflict when one side removed a key the other changed",
    base: print({ form: { save: "Save" }, title: "Title" }),
    ours: print({ form: { saveChanges: "Save changes" }, title: "Title" }),
    theirs: print({ form: { save: "Save it" }, title: "Title" }),
    finding: /one side removed "form\.save" and the other changed it/,
  },
  {
    name: "keeps every key of a file both sides added",
    ours: print({ cancel: "Cancel", save: "Save" }),
    theirs: print({ cancel: "Cancel", share: "Share" }),
    expected: print({ cancel: "Cancel", save: "Save", share: "Share" }),
  },
];

for (const { name, base, ours, theirs, expected, finding } of CASES) {
  test(`check-json-keys --resolve ${name}`, (t) => {
    const repo = mkdtempSync(join(tmpdir(), "json-keys-test-"));
    t.after(() => rmSync(repo, { recursive: true, force: true }));
    const path = join(repo, FILE);
    const run = (command, ...args) => spawnSync(command, args, { cwd: repo, encoding: "utf8", env });
    const commit = (text) => {
      if (text) writeFileSync(path, text);
      run("git", "add", ".");
      run("git", "commit", "-q", "--allow-empty", "-m", "change");
    };

    run("git", "init", "-q", "-b", "ours");
    commit(base);
    run("git", "branch", "theirs");
    commit(ours);
    run("git", "switch", "-q", "theirs");
    commit(theirs);
    run("git", "switch", "-q", "ours");
    run("git", "merge", "theirs");
    const conflicted = readFileSync(path, "utf8");
    assert.match(conflicted, /^<<<<<<< /m);

    const { status, stdout, stderr } = run(process.execPath, SCRIPT, "--resolve", FILE);
    assert.equal(readFileSync(path, "utf8"), expected ?? conflicted, stderr);
    assert.equal(status, finding ? 1 : 0, stdout);
    if (finding) assert.match(stdout, finding);
  });
}
