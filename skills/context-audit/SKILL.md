---
name: context-audit
description: Measure the opening context and tool results that fill agent context, from the local Claude Code and Codex session logs, and turn the biggest costs into concrete fixes. Use it for /context-audit, "what's eating my context", "why so many tokens", "any usage optimizations", "why do my sessions compact so fast", "which tools are the noisiest", "are my agents polling", or before trimming a skill or script for size. Not for logging one slow or blocked step (use hiccups).
---

# Context audit

Answer one question: which few changes would cut the most from the agents' context? The script sizes the opening context and tool results, but not messages or thinking. You trace each big number to the setting, script, skill step or habit behind it, and propose a fix. Change nothing until the user picks.

Never open the log files yourself, and don't quote anything from them. They hold whole conversations, tool output and sometimes keys. The script prints only sizes, tool and connector names, paths and the first two words of a shell command, with likely keys masked. Still check a line before you quote it.

## 1. Run the script

```sh
node <this skill's folder>/scripts/context-audit.mjs --since 7d [--project <path substring>] [--sessions 25]
```

- `--since` takes `24h` (the default), `7d` or a time like `2026-01-31T09:00Z`. Use the window the user named; otherwise 7d.
- `--project` keeps sessions whose working directory contains the substring. Use the repo's folder name when the user asks about "this project".
- `--sessions` sets how many sessions the per-session table lists.
- It reads `~/.claude/projects/` (with Agent subagents, shown as `<session>/<agent>`) and `~/.codex/sessions/`, read-only, in about 10 seconds for a heavy week.
- Exit 2 means bad arguments, neither folder exists, or no session matched. On no match, widen `--since` or fix the `--project` substring, and rerun. Don't report an empty audit.

## 2. Read the numbers

Every request resends the whole context, so the opening counts again on each one. Tokens sent aren't the bill, since most are cheap cache reads. The connector list covers only those Claude Code lists by name and loads on demand.

The other sizes are bytes of tool-result text, about 4 bytes per token. Images count apart, since their cost follows their pixels. Claude Code cuts long shell output, so shell rarely shows in Largest even when it's most of the total: its cost is many medium results, and "Shell commands by total text" is where to look. `unknown` is a result whose call came before `--since`.

| Pattern in the output | Likely cause | Fix to propose |
| --- | --- | --- |
| A large median first request | unused connectors, long instruction files, many or wordy skill listings | turn off connectors listed as hardly called, move instructions few tasks need into a skill, shorten skill descriptions or uninstall skills |
| More subagents than main threads, each with a large first request | many small briefs, each paying for its own opening | do small jobs inline, give one subagent several related jobs |
| One command leads the shell totals or Largest (`Bash: npm test`) | a script or tool that prints everything | a quiet flag, a summary line, failures only |
| `cat`, `sed -n`, `git diff` lead the shell totals | whole files and diffs printed to read a part | `grep -n` first, then a line range; `git diff --stat` before the full diff |
| One file read many times, in one session or across them | a skill step that reads it whole, or a step order that rereads it | read a slice (a heading, a line range, `grep -n`) once at the right step, or split the file |
| The same command 5+ times in a row | polling a check, a job or another thread | wait instead: a background job's completion notice, a watch flag (`gh pr checks --watch`), the host's wait tool |
| An MCP tool with big results | verbose JSON for a small question | a narrower query, a field list, a limit |
| Subagent ids near the top | briefs that tell subagents to dump whole files | brief them to return conclusions, not file contents |
| Many images from one tool | full-size screenshots | smaller or fewer screenshots |

## 3. Trace each top item to its source

For the five or so biggest items, find what issued them: grep the repo, its skills and its scripts for the command or path, and check which project the session ran in. A finding names the exact file to change. The opening context is one number here, so ask the user to run `/context` in a new Claude Code session, which splits it by part. A number you can't trace to a file is a guess. Say so and leave it out of the fixes.

## 4. Report the proposals

The first line gives the window, the project and the totals. Then one entry per fix, biggest saving first: the file, the change, the estimated saving (result size × how often it happens in the window; for the opening, tokens cut × requests) and the fix size (XS, S, M, L). Recommend the fix that removes the cause over one that trims the symptom.

```
Context audit, last 7 days, acme-api: 12 sessions, 900 requests, 60 million tokens sent, 18 MB of tool results, 40 images.

1. scripts/test.sh prints every passing test: 90 results of 12-16 KB (Bash: npm test), about 1.2 MB.
   Fix: failures and the summary only (`--reporter dot`). Saves about 1 MB a week. S.
2. The release skill reads CHANGELOG.md whole, 3-5 times a session in 9 sessions.
   Fix: step 2 reads the newest section only. About 600 KB. XS.
3. `gh pr checks` 8-14 times in a row in 4 sessions (polling).
   Fix: run `gh pr checks --watch` in the background and act on its exit. XS.

Which should I build?
```

Quote only what the script printed. Paths can carry private names, so trim them to repo-relative before quoting in anything public.

## 5. Ask, then build

Ask the user which to build, in one batch (AskUserQuestion in Claude Code, multiSelect; otherwise one message with numbered options). Don't change anything before they answer. In an unattended run, don't ask: stop at the report.

Build the picked ones following the project's own rules for commits and branches. If the `hiccups` skill is installed, log the ones not picked as hiccups so they aren't lost.

Don't rerun the audit to check a fix in the same thread. It shows only after a few new sessions, so say when to rerun.
