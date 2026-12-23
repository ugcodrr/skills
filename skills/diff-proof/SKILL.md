---
name: diff-proof
description: Prove what a branch changes in a program's output. It runs the same commands on base and head and reports what's identical, what differs and by how much, plus timings a PR can quote. Use it for refactors and dependency bumps that should change nothing, and for "compare this PR vs main", "ensure no regressions", "prove it's identical", "did this change the output", "benchmark this PR", "is it faster". Not for UI screenshots (use pr-visuals) or finding slow code (use perf-review).
---

# Diff proof

Answer one question with evidence: what does this branch change in what the program produces? One script builds both sides, runs the same probes through each, and writes a report you can quote. An intended difference is fine. The run is there to catch the ones nobody meant.

Leave the user's checkout alone: no switching branches, stashing or staging. The script gives the base its own worktree. Don't push, post or edit a PR from here.

## 1. Check the probes

Probes are commands both sides run, each `text`, `json`, `files` or `timing`. They live in `.agents/diff-proof.json`, shaped like `references/diff-proof.json`. Read `references/probes.md` before you write or change one, including when the file doesn't exist yet.

At least one probe has to run the code the branch touches (`git diff --stat <base>`), or "identical" shows nothing. A perf claim needs a `timing` probe.

## 2. Run it

From the branch's checkout:

```sh
node <this skill's folder>/scripts/diff-proof.mjs [--base <ref|dir>] [--head <ref|dir>] [--probes a,b] [--no-build] [--out <dir>]
```

The head is this checkout, uncommitted changes included. The base is where it left the default branch, so for a stacked branch pass its parent (`--base origin/<parent branch>`). The first run installs dependencies in the base's worktree, so run it in the background.

It prints the report and where the outputs are. Exit 0 means every compared probe is identical, 1 that something differs, 2 that it couldn't check. Timing never changes the exit code.

## 3. Read and report

```
# diff-proof: head 9b9b73526 vs base f61cf3e19

- base: f61cf3e19 (merge-base with origin/main), ~/.cache/diff-proof/api-a5949914/base
- head: 9b9b73526 plus uncommitted changes, ~/src/api
- frozen: DIFF_PROOF_NOW 2026-01-15T09:30:00.000Z, DIFF_PROOF_SEED 1, TZ UTC, inputs ~/src/api/fixtures

## help: identical
## report: differs
1 of 3 items differ (3 paths).
- `users`: `alice.average` (none) → 8.5; `bob.average` (none) → 5; `carol.average` (none) → 12
## charts: differs
- changed `blue.png`: 585 of 2048 pixels differ (28.56%), max delta 4/255, 0 visible (delta > 16), within x 11-49, y 9-23
## bench: timed
| wall ms | 67.1 | 46.8 | -30.2% | 67.1, 68.8 / 47.1, 46.8 |
```

- Only call something identical when the probe does. A few pixels off by 4/255 is a difference, and the user decides whether it matters.
- For each difference, say whether the PR or the user meant it. If nothing says, mark it unknown and ask. Change the code only when they want that, then rebuild the head and rerun with `--no-build`.
- Quote timings only from the report, with the machine they ran on. A change marked "within noise" isn't a win: raise `runs`, or leave it out.

Tell the user, one line per probe: its result, whether it covers the change, and each difference as intended, unintended or unknown. Then say what you couldn't freeze or cover, and what the run left behind (a new config file, the base's worktree under `~/.cache/diff-proof/`). Remove that worktree only when they say they're done. In a PR, quote only the lines that add something to the description.
