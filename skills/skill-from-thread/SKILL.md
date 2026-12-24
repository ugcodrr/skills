---
name: skill-from-thread
description: Turn a thread where something finally worked into a draft skill. It pulls out the procedure, the user's corrections and the checks that mattered, writes the SKILL.md, strips private names, and shows the draft before it's listed anywhere. Use it for "make this a skill", "make that a repeatable skill", "document this process", "save how we did this", "write a skill from thread <id>". Not for checking an existing skill (use skill-lint) or a few lines for AGENTS.md (use retro).
---

# Skill from thread

Produce a draft skill that lets the next agent do what this thread worked out, without the detours. Show it before you add it to a README, a marketplace or a commit.

## 1. Get the thread

For the current conversation, reread it from the first message. For another one, in T3 Code use `t3_thread_read` with `view: "activity"` and `afterPosition: -1`, paging forward. Otherwise run:

```sh
node <this skill's folder>/scripts/thread-digest.mjs <session id, its first 8+ characters, or a .jsonl path>
```

It prints a timeline of one Claude Code or Codex session with tool output left out and likely keys masked. A password can still show (typed in a message, piped from `echo`, or in a flag or header it doesn't know), so check anything you copy. Long messages are cut, so if a correction ends in "…", read that message in the log. Claude Code session ids are the file names in `~/.claude/projects/<project folder>/`, and Codex ids end the `rollout-*.jsonl` names under `~/.codex/`.

## 2. Find what worked

- **Goal**: the question the thread answered or the thing it produced, in one sentence.
- **Procedure**: the steps of the run that succeeded, not the first attempt.
- **Corrections**: every "no", "use X instead" and interrupt from the user. Each becomes a rule with its reason. These are worth the most, because the next agent would make the same mistake.
- **Checks**: the exact commands that produced the result, and what proved it worked.
- **Dead ends**: only those a future run would be tempted to retry, as one "don't, because" line.

If the thread never reached a working result, stop and say so.

## 3. Shape the skill

- **Neighbors first.** If an existing skill covers most of it, propose an edit to that one instead.
- **Name**: kebab-case, short and easy to say as a command (`release-notes`).
- **Triggers**: the phrases the user typed, plus indirect ones ("can I ship this").
- **Script or judgment**: put what the thread did the same way every time in a script, read-only by default, with usage in its header and exit codes of 0 clean, 1 findings, 2 couldn't check. Choices that depend on the case stay in the SKILL.md.
- **Settings**: read values that vary (a verify command, a folder) from the project's instructions or `.agents/<name>.md|json`, with an example in `references/`.

## 4. Write the draft

Follow the repo's style guide if it has one (`docs/STYLE.md`, `CONTRIBUTING.md`), and write where agents will load it: `.claude/skills/<name>/` or `.agents/skills/<name>/` in a project, whichever it already uses, or `skills/<name>/` in a repo that collects skills. Without a guide, use the open format ([agentskills.io](https://agentskills.io)):

- a `description` of about 500 characters: what it does, "Use it for" with the quoted phrases, then when not to use it
- a body under about 150 lines: the goal first, then the few rules that matter with their reasons, and one example of good output
- long checklists and templates in `references/`

Write for an agent in a stranger's repo. State the outcome and leave the route open where it doesn't matter. Name an action before any one host's tool for it. Anything that pushes, posts, deletes or sends waits for the user's OK.

## 5. Strip, lint and test

1. Replace every name, path, email, account and repo name from the thread with a neutral one (`<repo>`, `acme/api`, `#123`). Then grep the draft for the user's name, home path and project name.
2. Run the `skill-lint` skill if it's installed, and fix its errors. Otherwise check the frontmatter and links yourself.
3. Run each script on the thread's own case and on a messy one (missing input, a dirty tree, no matches), and check the exit code.

## 6. Show the draft

Link the SKILL.md and give this summary instead of pasting the file. Wait for the user's word before listing or committing it.

```
Draft: skills/release-notes/SKILL.md (84 lines) and scripts/collect-prs.mjs

From the thread
- Procedure: steps 1-4 follow the second attempt (merged PRs by milestone), not the first (parsing git log, dropped because it missed squash merges).
- Your corrections, now rules: "group by label, not by author" (step 3); "leave out dependency bumps" (rule 2).
- Script: collect-prs.mjs prints merged PRs for a milestone as JSON. Tested on #123 and on an empty milestone (exit 1).

Stripped: the repo name, two logins, a release date, home paths.
skill-lint: 0 errors.

Add it to the README and a plugin?
```
