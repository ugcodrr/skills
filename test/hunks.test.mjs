import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../skills/commit-split/scripts/hunks.mjs", import.meta.url));

const CASES = [
  { name: "drops repeated lines from a file with no final newline", before: "x\nx\nx\nx", after: "x\n", stage: [0], expected: "x\n" },
  { name: "adds a final newline and leaves an earlier hunk out", before: "a\nx\nx\nz", after: "b\nx\nx\nz\n", stage: [1], expected: "a\nx\nx\nz\n" },
  { name: "stages an earlier hunk and leaves the final newline alone", before: "a\nx\nx\nz", after: "b\nx\nx\nz\n", stage: [0], expected: "b\nx\nx\nz" },
  { name: "stages the second of two equal insertions", before: "x\ny\nx\ny\n", after: "x\nn\ny\nx\nn\ny\n", stage: [1], expected: "x\ny\nx\nn\ny\n" },
];

for (const { name, before, after, stage, expected } of CASES) {
  test(name, (t) => {
    const repo = mkdtempSync(join(tmpdir(), "hunks-test-"));
    t.after(() => rmSync(repo, { recursive: true, force: true }));
    const run = (command, ...args) =>
      spawnSync(command, args, { cwd: repo, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });

    run("git", "init", "-q");
    writeFileSync(join(repo, "file"), before);
    run("git", "add", "file");
    writeFileSync(join(repo, "file"), after);

    const ids = [...run(process.execPath, SCRIPT, "list").stdout.matchAll(/^ {2}([0-9a-f]{7}) /gm)].map(([, id]) => id);
    const result = run(process.execPath, SCRIPT, "stage", ...stage.map((index) => ids[index]));

    assert.equal(result.status, 0, result.stderr);
    assert.equal(run("git", "show", ":file").stdout, expected);
  });
}
