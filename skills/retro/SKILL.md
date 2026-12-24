---
name: retro
description: Turn what the user had to correct in a thread into proposed instruction lines, so the next agent doesn't need the same correction. It asks once which to keep, or writes them right away if the user said to. Use it for /retro, "so this doesn't happen again", "update AGENTS.md with the takeaway", "what should go in AGENTS.md", "remember this for next time", "learn from this thread". Not for logging tool friction (use hiccups) or turning a procedure into a skill (use skill-from-thread).
---

# Retro

Produce the few instruction lines that would have made this thread's corrections unnecessary. Every line loads in every later session, so propose only what earns that. If the user already said to write them ("add this to AGENTS.md", "turn it into rules"), skip the question in step 4. Either way, don't commit.

## 1. Find the corrections

Read the thread from the start and quote each candidate in a few words: the user said "no" or "I said", repeated an instruction, rewrote your output (the difference is the rule), or you assumed something wrong, repeated a mistake, or asked what the code or docs could have answered.

Then compare each correction with the files as they are now. If the thread's own work still gets one wrong, say so first, since that matters more than a rule for next time.

## 2. Drop most of them

- **The instructions already say it.** Grep the project's AGENTS.md or CLAUDE.md, the user's global instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`), the skill that was running and the host's memory. If the rule is there and you broke it, a second copy won't help. Propose a clearer wording only if the line was ambiguous.
- **It's a one-off.** "Use blue here" is about this task. A line earns its place when the correction came up twice, the user stated it as standing ("always", "I prefer"), or any thread in this repo would make the same wrong assumption.
- **It goes stale fast**, like a branch name or today's state of a service.
- **A tool should enforce it.** If a lint rule, hook or test would catch it every time, propose that instead.

## 3. Pick the home

The most specific place that's loaded when the rule matters:

- **Project AGENTS.md or CLAUDE.md**: this repo's commands, conventions and limits, if the team would accept it. Use the file the project treats as the main one.
- **Global instructions**: how this user works everywhere.
- **A skill**: a step inside a procedure. A plugin update overwrites its folder, so for an installed plugin use its settings file (`.agents/<skill>.md`) or suggest it upstream.
- **Memory**, if the host has it: a fact about the user or their setup.

## 4. Propose and ask once

Write each proposal as the line itself, in the voice of the file it goes into, with why and where under it. Seven at most, best first. If nothing survives, say "Nothing new: the instructions already cover what came up," and stop.

```
Retro: 4 proposals from 6 corrections (1 already in AGENTS.md, 1 one-off).

1. AGENTS.md, "Testing": "Run `pnpm test --filter <package>`, never bare `pnpm test`: the full suite needs a local database."
   Why: corrected twice ("it'll hang, filter it").
2. Global instructions, "Commits": "Never amend a pushed commit. Add a new commit instead."
   Why: "don't amend, I already pulled that", said as a standing rule.
3. Skill `release`, step 3: "Read the version from package.json, not the latest tag. Tags lag on hotfix branches."
   Why: wrong assumption, the release notes had to be redone.
4. Memory: "Postgres runs on port 5433 on this machine, since another project uses 5432."
   Why: the connection failed twice before the user explained it.

Dropped: "use a bar chart" (one-off); "don't push without asking" (AGENTS.md, "Git" already says it).
```

Ask which to keep in one call, one question per home (AskUserQuestion with multiSelect in Claude Code, otherwise one message with numbered proposals). In an unattended run, write nothing and list them under "Needs you".

## 5. Write the approved lines

Read the target file fresh. Put each line in the section it belongs to, matching the wording around it, or edit the line it replaces. Touch nothing else, and report each one with its `file:line`.
