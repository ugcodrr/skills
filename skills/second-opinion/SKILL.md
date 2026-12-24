---
name: second-opinion
description: Get a second opinion that isn't anchored on yours. Hand a plan, diff, finding list or report to a fresh agent or another model without your conclusion, then check every disagreement against the evidence before acting. Use it for "get a second opinion", "have a sub-agent confirm this", "fresh eyes", "ask Codex", "am I missing something", "get general feedback", and before acting on a risky plan. Not for splitting up work (use split-threads) or reviewing your own branch (use self-review).
---

# Second opinion

Get one question answered by an agent that hasn't seen your answer, then decide item by item who's right. An agent handed your conclusion tends to hand it back confirmed, so most of the value is in what you leave out of the brief.

## 1. Ask one question

Ask for defects, gaps or evidence rather than a verdict, since "is this good?" gets a polite yes:

- "What correctness bugs does this diff have? Give each one's file:line."
- "What does this migration plan miss before it runs on production data?"
- "Is each of these five findings real?"

For code, name the edges you want tried (zero, negative, fractional, missing and huge inputs, and values the spec never gave), since a reviewer left alone checks the ordinary path.

Two questions are two opinions, and they can run side by side.

## 2. Pick the reviewer

Prefer another model, since it has different blind spots. A fresh agent of the same model still helps.

- **T3 Code**: `delegate_task` with role `review` and another provider if `orchestrator_capabilities` lists one.
- **Claude Code**: a fresh Agent, never a fork, which would inherit your conclusion. If the Codex CLI is installed, `codex exec --sandbox read-only --output-last-message <tmp>/answer.md - < <tmp>/brief.md` is another model.
- **Codex, Cursor or another host with subagents**: a fresh subagent that gets only the brief. If the Claude Code CLI is installed, `claude -p --permission-mode plan < <tmp>/brief.md` is another model.
- **Otherwise**: give the user the brief to paste into another model.

## 3. Write the brief

```
<The question, one sentence.>

Material: <paths, or the diff command and its base>. Read the code itself; don't trust names, comments or commit messages.
Task as stated: <the user's words or the spec>.
Established facts: <fact (source)>; <fact (source)>.
Claims to check: <file:line: claim>, one per line. (Only for a finding list or report.)

Read-only: change no files, run nothing that writes, push or post nothing.
Reply with one line per item: <defect or claim> | <evidence: file:line, or a command and its output> | confirmed, refuted or unsure.
If you find nothing, say so. Under 400 words.
```

Point at the source rather than summarizing it, since a summary carries your reading. State what's been ruled out as a fact with its source ("the flaky test also fails on main, run on `a1b2c3d`"), never "I checked X and it's fine". Leave out your conclusion, your suspected cause, the option you favor, how sure you are, and secrets.

If the reviewer fails or returns nothing useful, say so in the report. Your own answer is then still unchecked.

## 4. Settle each item

- **Agree**: you both found it. Act on it.
- **Disagree** or **new**: open the cited lines or run the code, and go with the evidence. A mistake comes back in the same confident tone as a finding.
- **Only mine**: recheck it too. Don't drop it because the reviewer missed it, or keep it because you found it first.

What the evidence can't settle goes to the user with both positions. Don't reword the brief and ask again until the answers match. Ask again only when the material changed.

## 5. Report

Lead with what changes because of the opinion, then one row per item, then anything the user has to decide.

```
Second opinion on fix/session-expiry (Codex, read-only): 2 to fix, 2 dropped.
Question: what correctness bugs does this diff have?

| # | Item                                             | Me  | It  | Checked                                   | Result              |
| 1 | refresh() retries forever on 401 (session.ts:88) | yes | yes | -                                         | Agree: fix          |
| 2 | expiresAt is seconds, Date.now() is ms (:41)     | no  | yes | token exp is seconds per jwt.ts:12        | New, confirmed: fix |
| 3 | missing await on clearCookie (logout.ts:19)      | no  | yes | clearCookie is synchronous (cookies.ts:7) | New, refuted: drop  |
| 4 | two tabs can refresh at once                     | yes | no  | both take the same lock (session.ts:60)   | Only mine, refuted  |

Fixing 1 and 2 now. Nothing left for you.
```
