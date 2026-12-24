---
name: pr-describe
description: Write or shorten a PR description from the branch's diff, commits and linked issues, ready to paste as one block. The project's PR template wins, and it never creates or edits the PR unless asked. Use it for "write the PR description", "PR body", "describe this PR", "shorten the PR description", "update all the PR descriptions", "the description is stale", or before opening a PR. Not for answering review comments (use review-replies).
---

# PR describe

Produce one block of Markdown the user can paste as the PR body, written from what the branch actually changes. Say the least a reviewer needs. Don't create or edit the PR unless the user asks.

## 1. Find the rules

The project wins: a PR template (`.github/`, `docs/` or the root, any case), then PR guidance in AGENTS.md, CLAUDE.md or CONTRIBUTING.md. After that come the user's own global instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`). Keep a template's sections and checkboxes, and write "n/a" rather than deleting one.

## 2. Gather

- **The PR, if there is one**: `gh pr view --json number,title,body,baseRefName,url,closingIssuesReferences`. Diff against its base, which may be another PR's branch. Then the description names the parent.
- **The change**: `git log <base>..HEAD` and the full `git diff <base>...HEAD`. Uncommitted changes aren't in it, so leave them out and say so.
- **Linked issues** from the PR, the commits or the branch name. Read them for what was wrong.
- **Evidence**: test runs, screenshots and numbers from this thread or the PR. Use only what exists.
- **The current body**: keep what's still true and anything the user added by hand.

For several PRs, do each from its own diff and return one block per PR.

## 3. Write

Where the rules above don't say otherwise:

- Open with one or two short sentences on what was wrong or missing and what changes for the user.
- Keep screenshots, known conflicts and numbers that matter visible.
- Write one `Testing:` line: what to run and what you see, or what wasn't checked.
- Put useful implementation notes in a collapsed `<details><summary>Agent notes</summary>` block with blank lines around the Markdown, or leave it out.
- Use plain words in the user's voice, with no headings, bold or tables. Backticks are for commands and paths someone would copy.
- End with `Closes #N`, `Supersedes #N` and `Depends on #N` lines where they apply.
- If there's no PR yet, add a title in the project's commit style.

Describe what the diff does. Don't list every file, claim a check that didn't run or sell the change.

````markdown
Retries kept going after the user canceled a request, so a canceled upload could still finish minutes later. A cancel now stops the retry loop right away.

Testing: `npm test -- retry` passes, and canceling an upload in the dev server stops the network calls at once.

<details><summary>Agent notes</summary>

The loop checks the request's abort signal before each attempt and during the backoff wait, so a cancel in the middle of a 30 s wait returns at once. `retry()` keeps its signature, so callers don't change.

</details>

Closes #123
````

## 4. Hand it back

Give the body in one fenced block, with four backticks if it holds code blocks. After it, a line or two at most: what you changed from the current body, and anything the user still has to fill in. When they ask you to post it, pass a file with `--body-file` so the shell doesn't mangle backticks.
