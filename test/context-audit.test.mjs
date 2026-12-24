import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "context-audit-"));
after(() => rmSync(root, { recursive: true, force: true }));

const SCRIPT = fileURLToPath(new URL("../skills/context-audit/scripts/context-audit.mjs", import.meta.url));

/** The script's output for a home folder with these logs, each a path and its records. */
function audit(logs) {
  const home = mkdtempSync(join(root, "home-"));
  for (const [path, records] of Object.entries(logs)) {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    // No newline at the end, as in a log that's still being written
    writeFileSync(join(home, path), records.map((record) => JSON.stringify(record)).join("\n"));
  }
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  return stdout;
}

test("context-audit counts a tool result that holds U+2028, and skips API request lines", () => {
  const call = { type: "assistant", cwd: "/x", message: { id: "m", content: [{ type: "tool_use", id: "t", name: "Read", input: { file_path: "/x/a" } }] } };
  // Longer than a read chunk, so the line spans several
  const text = `before\u2028after\u2029${"é".repeat(100 * 1024)}`;
  const result = { type: "user", cwd: "/x", message: { content: [{ type: "tool_result", tool_use_id: "t", content: text }] } };
  const request = { type: "api-request", message: result.message };
  const stdout = audit({ ".claude/projects/-x/session.jsonl": [call, request, result] });
  assert.match(stdout, /^1 sessions .*: 200 KB of tool-result text/m);
});

const DAY_MS = 86_400_000;

function reply(id, [input, written, read], { content = [], daysAgo = 0 } = {}) {
  const usage = { input_tokens: input, cache_creation_input_tokens: written, cache_read_input_tokens: read };
  return { type: "assistant", cwd: "/x", timestamp: new Date(Date.now() - daysAgo * DAY_MS).toISOString(), message: { id, usage, content } };
}

test("context-audit counts each request once, and first requests by kind of thread", () => {
  const first = reply("m1", [10, 90, 0]);
  const codexUsage = (total, last) => ({
    type: "event_msg",
    payload: { type: "token_count", info: { total_token_usage: { input_tokens: total }, last_token_usage: { input_tokens: last, cached_input_tokens: 0 } } },
  });
  const stdout = audit({
    ".claude/projects/-x/main.jsonl": [first, first, reply("m2", [0, 100, 100])],
    // A resumed session starts with a copy of the first one's lines
    ".claude/projects/-x/resumed.jsonl": [first, reply("m3", [0, 200, 100])],
    // Its first request came before --since
    ".claude/projects/-x/older.jsonl": [reply("m4", [5000, 0, 0], { daysAgo: 30 }), reply("m5", [0, 0, 600])],
    ".claude/projects/-x/main/subagents/agent-a.jsonl": [reply("s1", [0, 50, 0]), reply("s2", [0, 0, 50])],
    ".codex/sessions/rollout-c.jsonl": [codexUsage(70, 70), codexUsage(70, 70), codexUsage(150, 80)],
  });
  // 100 + 200 + 300 + 600 for main threads, 50 + 50 for the subagent, 70 + 80 for Codex
  assert.match(stdout, /^Tokens sent.*: 8 requests, 1,450 tokens, 59% /m);
  assert.match(stdout, /^ +main threads +100 tokens +1$/m);
  assert.match(stdout, /^ +subagents +50 tokens +1$/m);
  assert.match(stdout, /^ +Codex threads +70 tokens +1$/m);
});

test("context-audit names the connectors that are listed and hardly called", () => {
  const listing = { type: "attachment", cwd: "/x", attachment: { type: "deferred_tools_delta", addedNames: ["mcp__idle__find", "mcp__idle__get", "mcp__busy__find", "WebFetch"] } };
  const call = reply("m1", [1, 0, 0], { content: [{ type: "tool_use", id: "t", name: "mcp__busy__find", input: {} }] });
  const result = { type: "user", cwd: "/x", message: { content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }] } };
  const stdout = audit({ ".claude/projects/-x/a.jsonl": [listing, call, result], ".claude/projects/-x/b.jsonl": [listing] });
  const section = stdout.split("\n\n").find((part) => part.startsWith("Connectors"));
  assert.match(section, /^ +idle +2 +0$/m);
  assert.doesNotMatch(section, /busy|WebFetch/);
});
