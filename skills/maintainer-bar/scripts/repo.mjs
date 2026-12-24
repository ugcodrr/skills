// Shared by the other scripts here, not run directly: running git and gh, which GitHub repo this checkout
// belongs to, the remote that points at a repo, and where the ledger and drafts live.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";

const PARALLEL_READS = 6;
const run = promisify(execFile);

// Exit 1 means findings, so a bad flag or settings file must not end that way
process.on("uncaughtException", (error) => fail(error.message));

export function fail(message, code = 2) {
  console.error(`${basename(process.argv[1], ".mjs")}: ${message}`);
  process.exit(code);
}

export function sh(command, args, { allowFail = false, input } = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 256 << 20, input });
  if (result.error) fail(`can't run ${command}: ${result.error.message}`);
  if (result.status !== 0 && !allowFail) fail(`${command} ${args.slice(0, 3).join(" ")} failed: ${result.stderr.trim()}`);
  return result;
}

export const git = (...args) => sh("git", args).stdout.trim();
export const gh = (...args) => JSON.parse(sh("gh", args).stdout || "null");

/** What each gh call printed, in the order given. Like sh, one failure ends the script */
export async function ghAll(calls) {
  const outputs = [];
  const queue = calls.entries();
  const readNext = async () => {
    for (const [index, args] of queue) {
      const { stdout } = await run("gh", args, { maxBuffer: 256 << 20 }).catch((error) =>
        fail(`gh ${args.slice(0, 3).join(" ")} failed: ${(error.stderr || error.message).trim()}`));
      outputs[index] = stdout;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_READS }, readNext));
  return outputs;
}

/** Every item of each REST list */
export async function ghPages(paths) {
  // gh api --paginate prints one page after another; --jq '.[]' turns them into one object per line
  const outputs = await ghAll(paths.map((path) => ["api", "--paginate", path, "--jq", ".[]"]));
  return outputs.map((output) => output.split("\n").filter(Boolean).map((line) => JSON.parse(line)));
}

export function repoName(override) {
  if (override) return override;
  const viewed = sh("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], { allowFail: true });
  if (viewed.status === 0 && viewed.stdout.trim()) return viewed.stdout.trim();
  const origin = sh("git", ["remote", "get-url", "origin"], { allowFail: true }).stdout.trim();
  return slug(origin) ?? fail("can't tell which GitHub repo this is; pass --repo <owner/name>");
}

export const login = () => sh("gh", ["api", "user", "-q", ".login"]).stdout.trim();

export function remoteFor(nameWithOwner) {
  // A partial clone adds " [blob:none]" after "(fetch)"
  const lines = sh("git", ["remote", "-v"]).stdout.split("\n").filter((line) => line.includes(" (fetch)"));
  const match = lines.map((line) => line.split(/\s+/)).find(([, url]) => slug(url)?.toLowerCase() === nameWithOwner.toLowerCase());
  return match?.[0];
}

// The main checkout's .agents/maintainer-bar, so linked worktrees share one ledger
export function stateDir() {
  const common = git("rev-parse", "--path-format=absolute", "--git-common-dir");
  const root = basename(common) === ".git" ? dirname(common) : git("rev-parse", "--show-toplevel");
  return join(root, ".agents", "maintainer-bar");
}

/** A folder in the state folder, created on first use with a .gitignore so none of it lands in a commit */
export function stateFolder(...parts) {
  const state = stateDir();
  const folder = join(state, ...parts);
  mkdirSync(folder, { recursive: true });
  const ignore = join(state, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
  return folder;
}

// A single-branch clone has no refs/remotes/<remote>/<branch> unless the fetch names where to put it
export const baseRefspecs = (remote, branches) => [...new Set(branches)].map((branch) => `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`);

export const isBot = (user) => user?.type === "Bot" || /\[bot\]$/.test(user?.login ?? "");

function slug(url) {
  return url.match(/[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/)?.[1];
}
