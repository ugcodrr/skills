---
name: split-threads
description: Split a feature into parallel agent threads, each on its own branch and worktree, then merge them back and verify the result. Use it for "split this up", "parallelize this", "fan this out", "start new threads for everything", "you orchestrate them", "launch a thread for each part", or a big change across several packages or several similar pages, endpoints or modes. Not for one independent look at your work (use second-opinion) or continuing one job in a new chat (use handoff).
---

# Split threads

Split one feature into slices that parallel agents can build without touching each other's files, then land them as one integration branch that passes the project's full verify. You're the lead: you plan, commit the shared base, launch, merge and verify.

The project's instructions come first, for the verify command, branch and commit style, and paths only one agent may edit at a time. Then `.agents/split-threads.md`, or `~/.agents/split-threads.md`, if either exists (see `references/settings-example.md`).

- Don't push the integration branch or open a PR without the user's OK.
- Threads don't merge, rebase or push. You merge, in order.
- Every file has one owner. Translation JSON and lockfiles are the only shared ones.
- Clean up only the worktrees and branches this run created.

## 1. Find the seams

List the files the feature touches. A similar past feature is the best map (`git show --stat <commit>`).

- Split by folder, and give each thread exact globs (`apps/web/src/billing/**`). One thread per similar unit works well (page, endpoint, integration), and so does backend and frontend once their contract is on the base.
- If slice B needs something slice A creates, put that part on the base first or make them one thread. The same goes for two slices that edit one file.
- If the user named a number of threads, find that many seams, and use fewer only when two would have to edit the same file. Say so if you do.
- Otherwise, a slice of one or two files isn't worth a thread. Do it on the base, along with work a thread can't do (credentials, a device, a live service).

Show the split as a short table (slice, owned paths, depends on) and go on. Ask only about a decision that's the user's, such as changing a shared contract.

## 2. Commit the shared base

On `<type>/<feature>`, the integration branch, commit what several slices read: types, fields, shared translation keys and constants, dependencies you know a slice needs, and the one-agent-at-a-time paths. Get the project's build and typecheck passing first, and note the commit hash for the prompts.

Threads see only committed work. If one needs a shared change later, commit it on the integration branch and tell that thread to run `git merge <type>/<feature>`.

## 3. Launch

Name each branch `<type>/<feature>-<slice>`, and check that `git branch --list '<type>/<feature>-*'` prints nothing yet. Fill `references/thread-prompt.md` once per slice, naming real types, fields and keys. Then launch every thread in the same turn:

- **T3 Code**: one `t3_thread_launch` per slice with `workspaceStrategy: { type: "worktree", baseRef: "<type>/<feature>", branch: "<type>/<feature>-<slice>", startFromOrigin: false }`. With `startFromOrigin: true`, T3 can use origin's copy of the branch and silently drop unpushed base commits.
- **Claude Code**: one Agent call per slice with `isolation: "worktree"`. Its worktree starts from the remote's default branch, not the branch you're on, unless the `worktree.baseRef` setting is `"head"`. So the prompt's first step creates the thread's branch from the integration branch.
- **Otherwise**: `git worktree add -b <branch> ../<repo>-<slice> <type>/<feature>`, and give the user one prompt per worktree.

A new worktree has no dependencies or build output. Unless the host runs a setup script, the prompt's first step installs them.

## 4. Merge back

Wait for every report. Check that each branch committed everything and stayed in its own paths:

```sh
git diff --stat <type>/<feature>...<branch>
git -C <worktree> status --short             # must be empty: uncommitted work doesn't merge
```

Send a branch that fails back to its thread with the output. If the thread can't fix it, leave the branch out and say so.

Merge with `git merge --no-ff <branch>` in dependency order (shared packages, services, UI), biggest first within a layer.

- **Translation or key JSON**: `node <this skill's folder>/scripts/check-json-keys.mjs --resolve --base <base locale file or folder> <files or folders>` keeps both sides' keys, minus any key one side removed and the other left alone. It exits 1 on anything left for you: a key set to two values, a key the base locale lacks, invalid JSON, a merge base git can't read, or a conflict it left marked. Fix those by hand and rerun until it exits 0.
- **Lockfiles**: never merge one by hand or take one side, which re-resolves every dependency. npm, pnpm and yarn can read the conflict markers, so rerun the install (`npm install --package-lock-only`, `pnpm install --lockfile-only`, `yarn install`). For others, take the integration branch's copy and rerun the install. Then confirm with the locked mode (`npm ci`, `pnpm install --frozen-lockfile`, `cargo build --locked`).
- **Any other file**: the split overlapped. Resolve it from both threads' reports, and say so in yours.

Read `git diff`, stage the resolved files with `git add <files>`, then commit with `git commit --no-edit --cleanup=strip`, since plain `--no-edit` keeps git's `# Conflicts:` lines.

## 5. Verify

Run the project's full verify on the integration branch, after a fresh install if a lockfile changed. For UI work, look at every screen a thread changed. Fix a small failure yourself and send a large one back to its thread. If the same failure survives two rounds, stop and report it.

## 6. Clean up and report

Close each thread through its host (in T3, settling a thread removes its worktree). Otherwise use `git worktree remove <worktree>` and `git branch -d <branch>`. Both refuse to drop unfinished work, so look before forcing either.

```
feat/billing at 4f2c9e1: invoices, webhooks and settings merged; verify passes. Not pushed.

Merged: feat/billing-invoices a1b2c3d, feat/billing-webhooks e4f5a6b, feat/billing-settings c7d8e9f
Conflicts: locales/en/app.json, both added billing keys; kept both
Not checked: webhook retries (needs the payment provider's sandbox)
Needs you: OK to push feat/billing and open a PR
Cleanup: 3 worktrees removed, 3 thread branches deleted
```
