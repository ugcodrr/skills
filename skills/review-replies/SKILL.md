---
name: review-replies
description: Work through review comments on your own open PRs in this GitHub repo. Each one gets a fix committed on the PR branch when it asks for a change, and a reply drafted in chat for the user to post. It never posts. Use it for "address the review comments", "apply these comments", "<reviewer> says…", "they requested changes", "reply to the review", or which PRs are waiting on the user. Not for reviewing someone else's PR, or polishing one before review (use maintainer-bar).
hooks:
  PreToolUse:
    - matcher: Bash
      hooks:
        - type: command
          command: |
            node -e '
            const fs = require("fs");
            const quote = "\x27";
            let command;
            try {
              command = JSON.parse(fs.readFileSync(0, "utf8")).tool_input.command;
            } catch {
              process.exit(0);
            }
            const TARGET = /\/(comments|reviews|replies|reactions|requested_reviewers)\b/;
            const MUTATION = /\b(add|update|delete|submit|dismiss|minimize|resolve|unresolve|remove)\w*(Comment|Review|Reaction|Thread)|\brequestReviews\b/;

            // Each simple command as its words with quotes removed, so text inside a quoted argument is never a command
            function parse(text) {
              const commands = [[]];
              let word;
              const end = () => { if (word !== undefined) commands.at(-1).push(word); word = undefined; };
              const script = text.replace(/<<-?\s*(["\x27]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3");
              for (let i = 0; i < script.length; i++) {
                const char = script[i];
                if (char === "\\") { i++; if (script[i] !== "\n") word = (word ?? "") + (script[i] ?? ""); }
                else if (char === quote) { const close = script.indexOf(quote, i + 1); const stop = close < 0 ? script.length : close; word = (word ?? "") + script.slice(i + 1, stop); i = stop; }
                else if (char === "\"") {
                  let inner = "";
                  for (i++; i < script.length && script[i] !== "\""; i++) inner += script[i] === "\\" ? script[++i] ?? "" : script[i];
                  word = (word ?? "") + inner;
                  for (const [, a, b] of inner.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) commands.unshift(...parse(a ?? b));
                }
                else if (/[;&|()`\n]/.test(char)) { end(); commands.push([]); }
                else if (/\s/.test(char)) end();
                else word = (word ?? "") + char;
              }
              end();
              return commands;
            }

            const fileText = (path) => { try { return fs.readFileSync(path, "utf8"); } catch { return ""; } };
            const isMutation = (text) => /\bmutation\b/.test(text) && MUTATION.test(text) && "a GraphQL mutation on comments, reviews, reactions or threads";

            function reason(words) {
              const shell = words.findIndex((word) => /(^|\/)(ba|z|da)?sh$/.test(word));
              const script = shell >= 0 && words.findIndex((word, i) => i > shell && /^-\w*c$/.test(word));
              if (script > 0) return check(words[script + 1] ?? "");
              if (words[0] === "eval") return check(words.slice(1).join(" "));
              const at = words.findIndex((word) => /(^|\/)(gh|curl)$/.test(word));
              if (at < 0) return;
              const args = words.slice(at + 1);
              if (args.includes("--help")) return;
              const values = (long, short) => args.flatMap((arg, i) =>
                long.includes(arg) || short.includes(arg) ? [args[i + 1] ?? ""]
                : long.some((name) => arg.startsWith(name + "=")) ? [arg.slice(arg.indexOf("=") + 1)]
                : short.some((name) => arg.startsWith(name)) ? [arg.slice(2).replace(/^=/, "")] : []);

              if (words[at].endsWith("curl")) {
                const line = " " + args.join(" ");
                const method = args.some((arg) => /^(-G|--get)$/.test(arg)) ? "GET" : line.match(/\s(?:-[a-zA-Z]*X|--request)[\s=]*(\w+)/)?.[1];
                const data = args.some((arg) => /^(-(?!-)\w{0,3}[dF]|--(data|json|form))/.test(arg));
                if (/graphql/.test(line)) return isMutation(line + [...line.matchAll(/@([^\s"]+)/g)].map((match) => fileText(match[1])).join(" "));
                const writes = method ? method.toUpperCase() !== "GET" : data;
                return writes && args.some((arg) => /\/repos\//.test(arg) && TARGET.test(arg)) && "a write to comments, reviews, reactions or review requests";
              }

              const positional = args.filter((arg, i) => !arg.startsWith("-") && !/^(-[XfFHqtpR]|--(method|field|raw-field|header|input|jq|template|preview|hostname|cache|repo))$/.test(args[i - 1] ?? ""));
              const [group, verb] = positional;
              if (group === "api") {
                const fields = values(["--field", "--raw-field"], ["-f", "-F"]);
                const inputs = values(["--input"], []);
                if (verb === "graphql") return isMutation([...fields, ...[...fields.map((field) => field.split("=@")[1]), ...inputs].filter(Boolean).map(fileText)].join(" "));
                const method = values(["--method"], ["-X"]).at(-1);
                const writes = method ? method.toUpperCase() !== "GET" : fields.length + inputs.length > 0;
                return writes && TARGET.test("/" + verb) && "a write to comments, reviews, reactions or review requests";
              }
              if (group !== "pr" && group !== "issue") return;
              if (verb === "comment") return "gh pr/issue comment posts a comment";
              if (group === "pr" && verb === "review") return "gh pr review posts a review";
              if (/^(close|reopen)$/.test(verb) && args.some((arg) => /^(-d?c|--comment)/.test(arg))) return "--comment posts a comment";
              if (group === "pr" && /^(edit|create)$/.test(verb) && values(["--add-reviewer", "--reviewer"], verb === "create" ? ["-r"] : []).length > 0) return "it requests a review";
            }
            const check = (text) => parse(text).map(reason).find(Boolean);

            const why = check(command);
            if (why) {
              console.error("Blocked (review-replies): " + why + ". Never post, resolve, react or request a review. Draft the reply in chat for the user to post.");
              process.exit(2);
            }
            '
    - matcher: "mcp__.*__(pull_request_(respond|review)|comment_on_issue)"
      hooks:
        - type: command
          command: 'echo "Blocked (review-replies): never post on a PR or issue. Draft the reply in chat for the user to post." >&2; exit 2'
    - matcher: "mcp__.*__pull_request_update"
      hooks:
        - type: command
          command: 'if grep -q "\"requestReviewers\""; then echo "Blocked (review-replies): it requests a review, which is the user''s to do after posting." >&2; exit 2; fi'
---

# Review replies

Answer every review item that's waiting on the user: a fix committed on the PR branch when it asks for a change, and a reply drafted in chat. You draft, the user posts.

- Never post a reply, review or comment, react, resolve a thread or request a review, through any tool, even when asked to "reply". Draft it in chat. In Claude Code a hook blocks the common ways for the rest of the session, but it can't see inside scripts.
- Commit fixes only on the user's own PRs. Push only after their OK, and never force.

## 1. Collect

```sh
node <this skill's folder>/scripts/review-threads.mjs [<pr>...]
```

Without numbers it checks every open PR of the user's. It only reads from GitHub, and fetches each waiting PR's head into `refs/pr/<n>`. For each PR with something waiting it writes `.agents/review-replies/<n>.threads.md` in the main checkout: each item with its link, diff hunk, comments and the PR's commits since. Read only the files this run printed. Exit 0 means nothing is waiting, 1 that something is, 2 that gh or git failed.

An item is waiting when the last word isn't the user's. Bots are skipped. To answer an AI reviewer too, list its login under `reviewBots` in `.agents/review-replies.json` (see `references/review-replies.json`).

If the user pasted the comments instead, work from those.

## 2. Sort each item

- **Already done**: a commit since the comment covers it. Read that commit to be sure, then name it in the reply.
- **Change asked**, including a GitHub `suggestion` block: make it.
- **Question**: answer from the code, the PR and its history (`git log -S`, `git blame`). If the honest answer is "no reason", treat it as a change.
- **Disagree, out of scope or bigger than the PR**: write no code. Put it under Needs you with the options, the most correct one first even when it's the bigger change, and a draft reply for each.

## 3. Fix

1. Check the PR is the user's. On anyone else's, report only.
2. Work on the PR branch if it's checked out here, clean and at `refs/pr/<n>`. Otherwise add a worktree: `git worktree add ../<repo>-reply-<n> -b reply/<n> refs/pr/<n>`.
3. Make one new commit per change, in the project's style. Don't amend or rebase, since "changes since your last review" depends on new commits.
4. Run the project's verify before calling a fix done. After two failed tries, put it under Needs you and hold its reply. If a reply will say the output didn't change, show that first.
5. After the user's OK, push with `git push <remote> HEAD:<branch>`. If it's rejected, fetch and report.

## 4. Draft the replies

One or two plain sentences in the user's voice, answer first: "No reason, switched it to `formatDuration` in `9b0e3d2`." Leave out thanks, apologies and restating the comment. Use backticks for code and hashes. A review summary needs no reply unless it asks something, but if it requested changes, tell the user to re-request review after posting.

## 5. Report

Give it in chat, since the user copies the replies from it. Then Needs you, asked in one batch if they're around (AskUserQuestion in Claude Code, otherwise one message with numbered options).

```
#123 fix(api): retry on 502

T1 src/retry.ts:42  https://github.com/acme/api/pull/123#discussion_r101
> Done in `4f2a9c1`, the delay comes from `RETRY_DELAYS` now.

Review by alice, changes requested: no reply needed. Re-request review from alice after posting.

Commits on reply/123, not pushed: 4f2a9c1 fix(api): read retry delays from config. Say push and I'll fast-forward fix/retry-502.

Needs you
- T2 src/client.ts:10 asks to split the client per service. Recommended: a follow-up PR, since the split is its own change and would bury the retry fix. Reply: "Agreed, that's its own change, I'll split it in a follow-up." Or do it here (about 12 files): "Split it in `<hash>`."

Nothing was posted. Post the replies after the push, since they name its commits.
```
