# Full run

For a family of screens or images, shared components, or an unattended session. For a long one, fill in `run-template.md` as the prompt first.

- **Attended:** ask about the shortlist at the start, then options in batches of up to four, with pictures. Decide what a gate or a measurement settles, and report it.
- **Unattended:** ask nothing. Commit clear wins on the local branch, save taste calls as options, write the morning sheet (`morning-sheet.md`), and end with "Decided for you" and "Needs you".

## Set up

1. Work on a new local branch, in a new worktree when the work is headed for a PR.
2. Make the run folder `.agents/design-hillclimb/<date>-<family>/` in the main checkout, with a `.gitignore` of `*`. Read the ledgers of earlier runs on this family first. It holds:
   - `progress.md`: mode, branch, base and tip commits, budget, candidates and their states, processes you started, and the exact next action. Update it before every long job, since a restart picks up from it.
   - `ledger.md`: what's frozen, the baseline's existing violations, the targets, and one row per candidate (target, hypothesis, paths, scope captured, numbers before and after, judge, state).
   - `baseline/`, `captures/`, `options/`, `judge/` and `keys/`.
3. Measure with what the project has: its render or screenshot command, a visual test harness, layout metrics, a pixel diff. If no capture is deterministic (bundled fonts, animations off, fixed clock and seed), building one is the first candidate.
4. Freeze the revision, fixtures, fonts, seed, clock, viewports and capture settings, along with the rubric's role map and recognition tasks. Capture and score the baseline. `NaN` or blanks the real app never shows mean the fixture is wrong: fix the capture before scoring.
5. Shortlist the 6 to 10 worst defects, each with the criterion it fails. Shared-component fixes go first when they help several screens.

## Per candidate

1. **One defect, one hypothesis** that could turn out wrong. Capture the target case first and confirm the change alters it: a shared rule can pass a whole matrix without ever firing.
2. **Capture the whole scope** into `captures/<candidate>/` with the parent's exact command line. A renderer seeded once per run draws a different background for a case rendered alone. A shared change needs every screen that uses it, plus the controls. Then:
   ```sh
   node <this skill's folder>/scripts/blind-pairs.mjs <parent captures> <candidate captures>
   ```
   Only the targeted cases may show `changed`. Exit 1 means a case is missing on one side: capture it again before comparing.
3. **Measure and look** at the 4 to 6 worst cases the numbers name, at full size and at display size. Write down any gate you have no evidence for.
4. **Decide** by the rubric's "Keep, option or drop":
   - **Keep:** one commit, scoped to one screen or one shared component. It's provisional until judged, so judge it before building on it.
   - **Option or drop:** save the change with `git add -- <paths>`, then `git diff --cached --output=<run folder>/options/<id>/change.patch`, with a README holding the one-line question and the crops. Undo only that change with `git apply -R --index <that patch>`. Never use the stash (every worktree shares it), `reset`, `clean`, `--amend` or a rebase.
5. **Record** the ledger row and update `progress.md`.

## Judge

Send 3 to 5 independent keeps per batch, sooner when the next edit depends on one.

```sh
node <this skill's folder>/scripts/blind-pairs.mjs <parent> <candidate> --out judge/<batch> --key keys/<batch>.json --seed <n>
```

`<parent>` is the captures the batch started from, `<candidate>` those after its last keep. Fill in `judge-brief.md` as `judge/<batch>/BRIEF.md` and copy `rubric.md` beside it, so the folder is all the judge needs. Tell the judge how many pairs are identical, but never which ones, who made the change, the hypothesis, your scores or which side is new. A judge that prefers one side of an identical pair has a side bias.

Use a fresh agent that hasn't seen this thread, never a fork, and a second one on another model when one is available. Record which judge saw each batch.

Decode the verdict with the key and save it as `judge/<batch>/VERDICT.md`. Look at each region the judge cites before acting on it. A rejected keep gets `git revert` and becomes an option or a drop, and an unresolved taste call becomes an option. Don't rerun a judge until it agrees.

## Stop

Stop when the targets are fixed with no relevant score at 0, at the budget, after three different hypotheses fail in a row, or near a usage limit. Then commit the judged keeps, stop the processes you started, run the project's checks, and report.

Run one build or capture at a time. Note free disk before each batch, and delete a judged batch's full-matrix captures, but keep the baselines, ledgers and options.

## Report

```
Hillclimb on the invoice cards: 1 kept, 1 option, 1 dropped. Not pushed.

Kept (blind: fresh agent, then Codex)
- a1b2c3d fix(cards): stack the totals under the line items. Card 1,240 → 860 px wide; labels 4.1 → 6.0 px at display size; R7 1 → 2 on 9 of 9 cases.
Option (needs you)
- O1 receipt card with line items in two columns: 30% taller, labels 5.2 → 6.4 px. options/O1/
Dropped
- Centered badges: the judge found staggered text starts (R4) on 3 cases, confirmed on the crops.
Scores: mean 12.1 → 13.4, worst case 9 → 11. Judge calls: fresh agent 1, Codex 1.
Next: push fix/cards-layout and open a draft PR?
```
