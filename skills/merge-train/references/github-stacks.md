# GitHub stacks

Read this to link PRs as a GitHub stack (the `gh stack` extension, github/gh-stack), to fold one PR into its parent, or when GitHub refuses to change a PR's base. Each step that touches GitHub needs the user's OK.

## Link a stack

Add `--link` to `stack-up.mjs --push`, or run `gh stack link <bottom pr> ... <top pr>`.

- Pass PR numbers. Given branch names, it pushes them and opens PRs for any without one.
- A GitHub stack is one straight chain. Where a PR has two PRs on top, stack-up links the chain through the child already in the parent's stack, else the longest one, and lists the side branches. Don't link a side chain on its own, since that retargets its bottom PR to the default branch.
- Never pass `--open`, which marks every PR ready for review, drafts too.
- Don't use `gh stack submit` (it pushes every branch and opens PRs) or `gh stack rebase` (it rewrites the stack, which then needs a force-push).

Without `gh stack`, a stack is just PRs based on each other's branches. Suggest a line for each description ("Stacked on #12, merge that first").

## Fold a PR into its parent

To review two stacked PRs as one, push the child's tip to the parent's branch. That's a fast-forward once the child has its parent merged in, and GitHub then marks the child merged.

1. If either PR is in a GitHub stack, run `gh stack unstack <stack>` first.
2. Push the surviving branch.
3. Only then retarget the PRs that sat on the folded one: `gh pr edit <n> --base <surviving branch>`. A PR retargeted before the push keeps the old base commit, so its diff still shows the folded PR's files. Check with `gh api repos/<owner>/<repo>/pulls/<n> --jq .changed_files`.
4. Relink the rest of the chain by PR number.

## A stuck base

GitHub won't change the base of a PR in a stack (`422 ... part of a stack`). Unstack it, set the base to the default branch and back, then relink.
